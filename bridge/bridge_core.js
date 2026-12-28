// Runs inside the simulator's scope. Exposes the simulator API and a mobile-first web controller.
$('dm').value='manual'; $('il').checked=true;
const PORT=+process.env.PORT||8787, PX=0.02;
// Which phones may control the desk: a random key, handed out only to a phone that types the current pairing code
// (bridge/pairing.js). SUMMON_TOKEN overrides the key (tests, development).
const PAIR=require(typeof PAIRING_JS!=='undefined'?PAIRING_JS:'./pairing').createPairing({dataDir:process.env.MAXDESK_DATA_DIR||require('path').join(require('os').homedir(),'.maxdesk'),envToken:process.env.SUMMON_TOKEN||''});
let lastT=Date.now();
// When the visual browser simulator is open, it is the authoritative simulation state.
let browserState=null,browserStateAt=0,browserMap=null,browserMapAt=0;
let pendingCommands=[],nextCommandId=1,browserLidar=null,browserLidarAt=0,lidarView=null,lidarViewAt=0;   // lidarView: the LiDARs' own points (RPLIDAR C1s), for the app's LiDAR view
// Server-side duplicate suppression: the UI guard alone is not sufficient when stale tabs or repeated events exist.
let lastNavSignature='',lastNavAt=0,lastStopAt=0;
// Joystick packets carry {sid (one per phone page), seq}; an older packet than the last one seen from that page is
// refused, so a delayed "go" can never overtake the "let go" that followed it.
const driveSeqs=new Map();
// Command epoch: bumped when the simulator was stale and has just come back.
// Commands may carry the client's last-seen epoch; a mismatch is rejected.
let epoch=1,lastBrowserStateAt=0,realBattery=null,realWheels=null,jamReset=null;
// The bridge's own simulation is the stand-in desk until a real simulator / desk program connects. After that its
// output is never used (see drainHeadless), so it stops running (2026-12-11: it took ~85 % of a Pi core, more than the
// desk software itself). If the desk program goes quiet, the app is told it isn't responding, as before.
setInterval(()=>{const n=Date.now();const dt=Math.min(.05,(n-lastT)/1000);lastT=n;if(browserState)return;drainHeadless();update(dt)},16);
function drainHeadless(){
  // Headless mode is allowed only before a browser simulator has connected.
  // Once a browser has connected, never replay its queued commands into the
  // internal simulation after the browser becomes stale.
  if(browserState)return;
  while(pendingCommands.length){
    const c=pendingCommands.shift();
    try{
      // Same path as the browser (user target, then Come to me): cord, low-battery redirect and E-stop checks apply.
      if(c.type==='summon'){manualDrive.enabled=false;manualDrive.x=manualDrive.y=manualDrive.turn=0;user.x=c.x/PX;user.y=c.y/PX;$('go').onclick();}
      else if(c.type==='return'){manualDrive.enabled=false;manualDrive.x=manualDrive.y=manualDrive.turn=0;startReturn();}
      else if(c.type==='stop'){manualDrive.enabled=false;manualDrive.x=manualDrive.y=manualDrive.turn=0;active=false;path=[];recovery=null;stuckTime=0;parkTh=null;setSt('Stopped','warn');}
      else if(c.type==='learn'){startTour();}
      else if(c.type==='cord'){cordIn=!!c.plugged;setSt(cordIn?'Cord plugged in':'Cord unplugged','');}
      else if(c.type==='zones'){setZonesM(c.zones);}
      else if(c.type==='drive'){active=false;path=[];parkTh=null;mode='manual';manualDrive.enabled=true;manualDrive.lastCommandAt=Date.now();manualDrive.x=c.x;manualDrive.y=c.y;manualDrive.turn=c.turn;manualDrive.speed=c.speed;manualDrive.car=!!c.car;}
    }catch(e){console.error('drainHeadless failed for',c.type,e.message)}
  }
}
function stateJSON(){
  let ns=0,no=0;for(let i=0;i<GW*GH;i++){if(seen[i])ns++;if(smap[i]>0)no++}
  return {time:+time.toFixed(1),mode,status:$('st').textContent,severity:($('st').className||'info')||'info',active,estop,
    pose:{x:+(T.x*PX).toFixed(3),y:+(T.y*PX).toFixed(3),theta:+T.th.toFixed(3)},user:{x:+(user.x*PX).toFixed(3),y:+(user.y*PX).toFixed(3)},
    battery:{robot_pct:+bat.r.toFixed(1),ups_pct:+bat.a.toFixed(1)},charging,cord:{plugged:cordIn,interlock_on:!!$('il').checked,breakaways},
    dock_type:$('dm').value,desk_height_cm:Math.round(deskH*100),alert:alertT>0,explored_pct:Math.round(100*ns/(GW*GH)),remembered_cells:no,
    people:people.map(p=>({x:+(p.x*PX).toFixed(2),y:+(p.y*PX).toFixed(2),settled:!!p.settled})),...extraStateJSON()};
}
function mapJSON(){const rows=[];for(let y=0;y<GH;y++){let r='';for(let x=0;x<GW;x++){const i=y*GW+x;r+=smap[i]>0?'#':traffic[i]>2?'+':seen[i]?'_':'.'}rows.push(r)}return {width_m:W*PX,height_m:H*PX,cell_m:CS*PX,gw:GW,gh:GH,rows}}
function send(res,code,obj){const b=JSON.stringify(obj);res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Content-Length':Buffer.byteLength(b),'Cache-Control':'no-store','Access-Control-Allow-Origin':'*'});res.end(b)}
// The bridge listens on 0.0.0.0: only a page loaded from THIS machine (loopback) gets the key injected; phones pair.
function isLoopback(a){return a==='127.0.0.1'||a==='::1'||a==='::ffff:127.0.0.1'}
function sendFile(res,file,type,req){try{let b=require('fs').readFileSync(require('path').join(__dirname,'..',file));if((file==='robot/simulator/summon_table_sim.html'||file==='mobile/index.html')&&req&&isLoopback(req.socket.remoteAddress)){let html=b.toString('utf8');html=html.replace('</head>','<script>window.SUMMON_BRIDGE_TOKEN='+JSON.stringify(PAIR.token)+'</script></head>');b=Buffer.from(html)}res.writeHead(200,{'Content-Type':type,'Content-Length':b.length,'Cache-Control':'no-store'});res.end(b)}catch(e){send(res,404,{error:'file not found'})}}
function readBody(req,cb){let s='';req.on('data',c=>{s+=c;if(s.length>262144)req.destroy()});req.on('end',()=>{try{cb(s?JSON.parse(s):{})}catch(e){cb(null)}})}
const server=require('http').createServer((req,res)=>{
  const url=req.url.split('?')[0];
  if(req.method==='OPTIONS'){res.writeHead(204,{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Authorization, Content-Type','Access-Control-Allow-Methods':'GET, POST, OPTIONS'});return res.end()}
  // The web app and simulator are served by this same local server, so the phone only needs one URL.
  if(req.method==='GET'&&(url==='/'||url==='/app'||url==='/app/'))return sendFile(res,'mobile/index.html','text/html; charset=utf-8',req);
  if(req.method==='GET'&&url==='/manifest.webmanifest')return sendFile(res,'mobile/manifest.webmanifest','application/manifest+json; charset=utf-8');
  if(req.method==='GET'&&url==='/simulator')return sendFile(res,'robot/simulator/summon_table_sim.html','text/html; charset=utf-8',req);
  if(req.method==='GET'&&url==='/v1/health')return send(res,200,{ok:true,name:'summon-desk-bridge (simulator)',version:1,epoch:epoch});
  // Pairing: the only call that needs no key. Body { code: "123456" } -> { paired, token } or a reason.
  if(req.method==='POST'&&url==='/v1/pair')return readBody(req,body=>{const r=PAIR.pair(body&&String(body.code||''),req.socket.remoteAddress);send(res,r.status,r.body)});
  if(!PAIR.checkAuth(req.headers.authorization))return send(res,401,{error:'unauthorized',status:'This device is not paired with the desk.',pair_required:true});
  // A paired phone (or the desk computer itself) makes a code for the next phone.
  if(req.method==='POST'&&url==='/v1/pair/new'){const c=PAIR.newCode();console.log('Pairing code for a new phone: '+c.code+' (valid 10 minutes)');return send(res,200,c)}
  // Real battery from the roboRIO (bench setup, 2026-12-10): the laptop mirror posts {volts, amps}; the Pi's dry run reads it.
  if(req.method==='POST'&&url==='/v1/real-battery')return readBody(req,body=>{const v=Number(body&&body.volts),a=Number(body&&body.amps);
    if(!Number.isFinite(v)||v<0||v>20)return send(res,400,{error:'volts 0..20 needed'});realBattery={volts:v,amps:Number.isFinite(a)?a:null,source:String(body.source||'roboRIO').slice(0,40),at:Date.now()};return send(res,200,{ok:true})});
  if(req.method==='POST'&&url==='/v1/real-wheels')return readBody(req,body=>{if(!body||!Array.isArray(body.wheels)||body.wheels.length>8)return send(res,400,{error:'wheels list needed'});
    realWheels={wheels:body.wheels.slice(0,8),at:Date.now()};return send(res,200,{ok:true,...(jamReset&&Date.now()-jamReset.at<10000?{reset:{id:jamReset.id,name:jamReset.name}}:{})})});
  if(req.method==='GET'&&url==='/v1/real-wheels')return send(res,200,realWheels?{wheels:realWheels.wheels,age_ms:Date.now()-realWheels.at}:{});
  if(req.method==='GET'&&url==='/v1/real-battery')return send(res,200,realBattery?{...realBattery,age_ms:Date.now()-realBattery.at}:{});
  if(req.method==='GET'&&url==='/v1/state'){const live=!!browserState&&(Date.now()-browserStateAt<3000);return send(res,200,{...(live?browserState:stateJSON()),simulator_connected:live,epoch:epoch})}
  if(req.method==='GET'&&url==='/v1/map')return send(res,200,{...(browserMap&&(Date.now()-browserMapAt<5000)?browserMap:mapJSON()),epoch:epoch});
  if(req.method==='GET'&&url==='/v1/lidar'&&lidarView&&Date.now()-lidarViewAt<3000){return send(res,200,{source:'lidar-view',sensor:'RPLIDAR C1',simulator_connected:true,max_range:12,frame:'robot',units:'meters',points:lidarView,age_ms:Date.now()-lidarViewAt,updated_at:lidarViewAt,epoch:epoch})}
  if(req.method==='GET'&&url==='/v1/lidar'){const live=!!browserLidar&&(Date.now()-browserLidarAt<3000);const points=live?browserLidar:(hits||[]).filter(h=>h&&h.hit&&Number.isFinite(h.d)&&h.d>0).map(h=>({angle:+(((h.a-T.th)*180/Math.PI+540)%360-180).toFixed(2),range:+(h.d*PX).toFixed(3),type:h.type||'obstacle'}));return send(res,200,{source:live?'simulator-live':'bridge-sim-core',simulator_connected:live,max_range:5.2,frame:'robot',units:'meters',points,updated_at:Date.now(),epoch:epoch})}
  if(req.method==='GET'&&url==='/v1/sim/poll'){
    // Defense in depth: never deliver commands from an older session.
    const commands=pendingCommands.splice(0).filter(c=>c.epoch===epoch);
    return send(res,200,{commands,server_time:Date.now(),epoch:epoch});
  }
  if(req.method==='POST'&&(url==='/v1/sim/state'||url==='/v1/sim/map'))return readBody(req,body=>{
    if(body===null)return send(res,400,{error:'bad json'});
    if(url==='/v1/sim/state'){
      const hadBrowserSession=lastBrowserStateAt>0;
      const wasStale=!lastBrowserStateAt||(Date.now()-lastBrowserStateAt>=3000);
      if(Array.isArray(body.lidar_view)){lidarView=body.lidar_view;lidarViewAt=Date.now()}delete body.lidar_view;   // kept apart so /v1/state stays small
      browserState=body;browserStateAt=Date.now();lastBrowserStateAt=browserStateAt;
      if(wasStale){
        epoch++;
        // Discard commands belonging to the previous browser session.
        pendingCommands=[];
        // On reconnection, require a known stopped state before resuming.
        // Do not inject a Stop on the simulator's initial connection.
        if(hadBrowserSession){
          pendingCommands.push({id:nextCommandId++,type:'stop',created_at:Date.now(),epoch:epoch});
        }
        console.log('simulator '+(hadBrowserSession?'reconnected':'connected')+', epoch='+epoch);
      }
      if(Array.isArray(body.lidar)){browserLidar=body.lidar;browserLidarAt=Date.now()}
    }else{browserMap=body;browserMapAt=Date.now()}
    return send(res,200,{ok:true,epoch:epoch})
  });
  if(req.method!=='POST')return send(res,404,{error:'not found'});
  readBody(req,body=>{
    if(body===null)return send(res,400,{error:'bad json'});
    // Reject commands explicitly tied to an earlier simulator session.
    if(body.epoch!=null&&body.epoch!==epoch){
      return send(res,409,{accepted:false,status:'Stale command from an earlier session. Refresh and try again.',severity:'warn',stale_epoch:true,current_epoch:epoch});
    }
    let command=null;
    if(url==='/v1/summon'){
      const x=+body.x,y=+body.y;
      if(!(Number.isFinite(x)&&Number.isFinite(y)&&x>=0.5&&x<=W*PX-0.5&&y>=0.5&&y<=H*PX-0.5))return send(res,422,{accepted:false,status:'Target outside the room'});
      command={type:'summon',x,y};
    }else if(url==='/v1/drive'){
      const x=Number(body.x),y=Number(body.y),turn=Number(body.turn),speed=Number(body.speed);
      if(![x,y,turn,speed].every(Number.isFinite))return send(res,422,{accepted:false,status:'Drive values must be numbers'});
      const sid=typeof body.sid==='string'?body.sid.slice(0,40):'',seq=Number(body.seq);
      if(sid&&Number.isFinite(seq)){const last=driveSeqs.get(sid);if(last!==undefined&&seq<=last)return send(res,409,{accepted:false,status:'Older joystick packet ignored',severity:'info',stale_drive:true});
        driveSeqs.delete(sid);driveSeqs.set(sid,seq);if(driveSeqs.size>50)driveSeqs.delete(driveSeqs.keys().next().value)}
      command={type:'drive',x:Math.max(-1,Math.min(1,x)),y:Math.max(-1,Math.min(1,y)),turn:Math.max(-1,Math.min(1,turn)),speed:Math.max(0.08,Math.min(1,speed)),car:body.car===true};
    }else if(url==='/v1/return')command={type:'return'};
    else if(url==='/v1/learn')command={type:'learn'};
    else if(url==='/v1/stop')command={type:'stop'};
    else if(url==='/v1/blackbox')command={type:'blackbox'};
    else if(url==='/v1/space'){   // which recorded map the desk is on now (robot/pi/spaces.js); it restarts to change over
      const sp=browserMap&&Date.now()-browserMapAt<5000&&browserMap.spaces,name=String(body.name||''),st=browserState||{};
      if(!sp||!Array.isArray(sp.list)||!sp.list.includes(name))return send(res,422,{accepted:false,status:'The desk has no map with that name'});
      if(st.active||(st.follow&&st.follow.on)||(Array.isArray(st.wheels)&&st.wheels.some(w=>Math.abs(Number(w&&w.speed_mps))>0.03)))return send(res,409,{accepted:false,status:'Stop the desk first, then change the space',severity:'warn'});
      command={type:'space',name}}
    // Saved places ("My desk", robot/pi/places.js): save where the desk stands now, drive back onto one, forget one.
    else if(url==='/v1/place/save'||url==='/v1/place/go'||url==='/v1/place/remove'){
      const act=url.slice(10),st=browserState||{},L=Array.isArray(st.places)?st.places:null,name=String(body.name||'').replace(/\s+/g,' ').trim(),known=L&&L.find(p=>p.name.toLowerCase()===name.toLowerCase());
      if(!L)return send(res,409,{accepted:false,status:'Places work with the desk software only, once its map is loaded'});
      if(!name||name.length>30||/[\u0000-\u001f\u007f]/.test(name))return send(res,422,{accepted:false,status:'Give the place a name of 1 to 30 letters'});
      if(act!=='save'&&!known)return send(res,422,{accepted:false,status:'There is no place with that name'});
      if(act!=='remove'&&st.localization&&st.localization.lost)return send(res,409,{accepted:false,status:'The desk does not know where it is yet. Try again in a moment.',severity:'warn'});
      if(act==='save'){
        if(st.active||(st.follow&&st.follow.on)||(Array.isArray(st.wheels)&&st.wheels.some(w=>Math.abs(Number(w&&w.speed_mps))>0.03)))return send(res,409,{accepted:false,status:'Stop the desk first, then save the place',severity:'warn'});
        if(known&&!body.replace)return send(res,409,{accepted:false,status:'There is already a place called '+known.name,severity:'warn',exists:true});
        if(!known&&L.length>=20)return send(res,422,{accepted:false,status:'20 places is the most. Remove one first.'})}
      command={type:'place_'+act,name:known?known.name:name}}
    // Wheel problems (2026-12-10): empty the history; reset a jammed wheel once it's fixed. The reset also waits here
    // for the bench setup's mirror (it gets it in its next /v1/real-wheels reply and passes it to the roboRIO).
    else if(url==='/v1/wheels/clear-history')command={type:'wheels_clear'};
    else if(url==='/v1/wheels/check')command={type:'wheel_check'};
    else if(url==='/v1/wheels/reset'){const name=String(body.name||'').slice(0,8);if(!/^[A-Za-z]{1,8}$/.test(name))return send(res,422,{accepted:false,status:'Which wheel?'});
      command={type:'wheel_reset',name};jamReset={id:(jamReset?jamReset.id:0)+1,name,at:Date.now()}}   // save the last minute of what the desk did (robot/pi/black_box.js)
    else if(url==='/v1/sim/cord')command={type:'cord',plugged:!!body.plugged};
    // Follow mode (2026-12-11, robot/pi/follow.js): on/off; "that's me" (a person ID from the app's map); the phone's own
    // motion (walking or standing, from its motion sensor) so the desk can tell you from others in a group.
    else if(url==='/v1/follow')command={type:'follow',on:!!body.on};
    else if(url==='/v1/follow/pick'){const id=Number(body.id);if(!Number.isInteger(id)||id<1)return send(res,422,{accepted:false,status:'Which person?'});command={type:'follow_pick',id}}
    else if(url==='/v1/phone/motion')command={type:'phone_motion',walking:body.walking===null?null:!!body.walking};
    // The dry run's pretend people: walk "you" somewhere, add strangers around you (tools/pi_dry_run.js).
    else if(url==='/v1/sim/me'){const x=+body.x,y=+body.y;if(!Number.isFinite(x)||!Number.isFinite(y))return send(res,422,{accepted:false,status:'Where?'});command={type:'sim_me',x,y}}
    else if(url==='/v1/sim/strangers')command={type:'sim_strangers',n:Math.max(0,Math.min(4,body.n|0))};
    else if(url==='/v1/unseen/clear')command={type:'unseen_clear'};   // forget the things it bumped into that the LiDAR can't see
    else if(url==='/v1/zones'){
      // Keep-out zones in metres: [{name,x,y,w,h}], replaces the whole list (empty list clears them).
      const zs=body.zones,roomW=W*PX,roomH=H*PX;
      if(!Array.isArray(zs)||zs.length>20)return send(res,422,{accepted:false,status:'zones must be a list of at most 20'});
      for(const z of zs){const v=[z&&z.x,z&&z.y,z&&z.w,z&&z.h].map(Number);
        if(!v.every(Number.isFinite)||v[2]<0.1||v[3]<0.1||v[0]<0||v[1]<0||v[0]+v[2]>roomW+0.01||v[1]+v[3]>roomH+0.01)return send(res,422,{accepted:false,status:'Each zone needs x, y, w, h in metres inside the room (w, h at least 0.1 m)'})}
      command={type:'zones',zones:zs.map(z=>({id:String(z.id||'').slice(0,40),name:String(z.name||'Keep out').slice(0,24),x:+z.x,y:+z.y,w:+z.w,h:+z.h}))};
    }
    else return send(res,404,{error:'not found'});
    const browserLive=!!browserState&&(Date.now()-browserStateAt<3000);
    const browserEverSeen=!!browserState;
    if(browserEverSeen&&!browserLive)return send(res,503,{accepted:false,status:browserState&&browserState.localization&&browserState.localization.source==='hardware'
      ?'The desk is not responding (no update for 3 s). Check it is switched on and on Wi-Fi.'
      :'Simulator page is not connected. Open /simulator and keep it running.'});
    // Enforce the cord interlock before acknowledging or queueing a movement request.
    // Stop and cord plug/unplug commands remain available so the user can stop or clear the interlock.
    const movementTypes=new Set(['summon','drive','return','learn','place_go']);
    const cordPlugged=browserState?!!browserState.cord?.plugged:!!cordIn;
    const cordInterlock=browserState?!!browserState.cord?.interlock_on:!!$('il').checked;
    if((movementTypes.has(command.type)||(command.type==='follow'&&command.on))&&cordPlugged&&cordInterlock){
      return send(res,409,{accepted:false,status:'Movement refused: desk cord is plugged in. Unplug the cord before moving.',severity:'bad'});
    }
    const now=Date.now();
    if(['summon','return','learn','place_go'].includes(command.type)){
      const signature=command.type==='summon'?JSON.stringify({type:command.type,x:command.x,y:command.y}):command.type==='place_go'?'place:'+command.name:command.type;
      // Reject rapid repeats from repeated taps, stale tabs, or duplicate browser handlers.
      if(signature===lastNavSignature&&now-lastNavAt<2000){
        return send(res,409,{accepted:false,status:'Duplicate navigation command ignored. Wait for the current command to finish.',severity:'warn'});
      }
      lastNavSignature=signature;lastNavAt=now;
    }
    if(command.type==='stop'){
      // Stop ALWAYS supersedes queued motion commands (even a coalesced repeat); do not let an old joystick packet run after it.
      pendingCommands=pendingCommands.filter(c=>!['drive','summon','return','learn','follow','place_go'].includes(c.type));
      lastNavSignature='';lastNavAt=0;
      // Coalesce repeated Stop clicks for 250 ms, but only while the earlier Stop is still queued.
      if(now-lastStopAt<250&&pendingCommands.some(c=>c.type==='stop'))return send(res,200,{accepted:true,status:'Stop already queued',severity:'info'});
      lastStopAt=now;
    }else if(['summon','return','place_go'].includes(command.type)){
      // Navigation commands replace stale manual-drive packets and older navigation requests.
      pendingCommands=pendingCommands.filter(c=>!['drive','summon','return','learn','place_go'].includes(c.type));
    }else if(command.type==='phone_motion'){
      pendingCommands=pendingCommands.filter(c=>c.type!=='phone_motion');   // only the newest matters
    }else if(command.type==='drive'){
      // Keep only the newest joystick state instead of accumulating stale input.
      pendingCommands=pendingCommands.filter(c=>c.type!=='drive');
    }
    const queued={id:nextCommandId++,...command,created_at:Date.now(),epoch:epoch};
    pendingCommands.push(queued);
    send(res,200,{accepted:true,status:browserState&&browserState.localization&&browserState.localization.source==='hardware'?'Sent to the desk':'Command sent to simulator',severity:'info',command_id:queued.id});
  });
});
server.listen(PORT,'0.0.0.0',()=>{
  console.log('Summon Desk local web app + simulator bridge on port '+PORT+' (epoch='+epoch+')');
  const ips=[];for(const list of Object.values(require('os').networkInterfaces()))for(const a of list||[])if(a.family==='IPv4'&&!a.internal)ips.push(a.address);
  const c=PAIR.newCode();
  console.log('\nPair a phone (same Wi-Fi): open '+(ips.length?ips.map(ip=>'http://'+ip+':'+PORT).join(' or '):'http://<this computer>:'+PORT)+' and enter the code  '+c.code+'  (valid 10 minutes).');
  console.log('This computer\'s own browser needs no code: http://127.0.0.1:'+PORT+'/');
  console.log(PAIR.fromEnv?'Key: SUMMON_TOKEN from the environment.':'Key kept in '+PAIR.tokenFile+(PAIR.created?' (new)':'')+'. Delete it and restart to unpair every phone.');
});
