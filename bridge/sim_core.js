
const cv=document.getElementById('c'),ctx=cv.getContext('2d');
// Room: 'home' (16 x 10 m, the original test room) or 'office' (32 x 20 m office floor). Chosen at load time:
// ?room=office in the browser, MAXDESK_ROOM=office for node (tests, bridge, Pi). Every grid is sized from it.
const ROOM=(()=>{let k='';try{k=globalThis.MAXDESK_ROOM||(typeof process!=='undefined'&&process.env&&process.env.MAXDESK_ROOM)||''}catch(e){}
  if(!k)try{k=new URLSearchParams(location.search).get('room')||''}catch(e){}
  if(!k)try{k=localStorage.getItem('maxdeskRoom')||''}catch(e){}return k==='office'?'office':'home'})();
const W=ROOM==='office'?1600:800,H=ROOM==='office'?1000:500,CS=10,GW=W/CS,GH=H/CS,TR=36,INF=58,HW=30.5,HH=19;
const VMAX=40, VSLOW=14, ABRAKE=60;            // VMAX was 60 px/s (~1.2 m/s); 40 px/s is ~0.8 m/s
const SAFE_DEC=45, STOP_GAP=5, SAFE_M=2, INF_T=TR+8, EMERG_DEC=120; // emergency brake 120 px/s^2 (2.4 m/s^2), just under SLIP_A // safety supervisor + relaxed re-plan inflation
const LIDAR_RAYS=90;
// The real desk (2026-11): 48 x 30 in top (HW, HH = half width / half depth in px, 1 px = 2 cm). The two low LiDARs sit
// on opposite corners of the frame, beside the modules: desk frame (forward, left) = (-0.254, +0.572) m and (+0.254, -0.572) m.
// Local px here: x = right, y = back (forward is -y).
const LIDARS=[[-28.6,12.7],[28.6,-12.7]];
const REC_ALIGN_T=1.2, REC_BACKOFF_T=1.2, REC_SPIN_T=2.0;
const STUCK_TRIGGER=1.0;
const YAW_RATE_MAX=1.8, YAW_GAIN=3.2;   // swerve: yaw is independent of translation (was 1.1 rad/s)
const HEADING_FILTER_TC=1.5, HEADING_COMMIT=0.35, HEADING_SETTLE=0.06, SPEED_DRIVE_MIN=5;
const MOVE_THRESH=3, STAND_WAIT=5.0;
const SLIP_A=2.5;
const ALPHA_UP=2.0, ALPHA_STOP=3.6;   // rad/s^2: yaw acceleration caps (see the swerve integration)
// ---------------------------------------------------------------------------
const OFFICE=ROOM==='office'?officeLayout():null;
const rects=OFFICE?OFFICE.rects:[{x:220,y:170,w:40,h:150},{x:450,y:60,w:150,h:40},{x:520,y:300,w:120,h:70}];
const RECTS0=rects.map(r=>({...r}));
let placeBlocks=false, selectedBlock=null, blockDrag=null, roomStyle='office';
let following=false;   // follow mode (robot/pi/follow.js): the desk keeps pace and only slows when it is really close to you
const HOME=OFFICE?OFFICE.home:{x:85,y:95};   // starting spot (centre of the grid cell the desk starts in); parks horizontal, monitor-back forward
const circs=OFFICE?OFFICE.circs:[{x:400,y:260,r:18}];
const USER0=OFFICE?OFFICE.user:{x:700,y:430},BASE_SCENE=OFFICE?'office':'default';
const CIRCS0=circs.map(c=>({...c}));
const offs=[];for(let a=-5;a<=5;a++)for(let b=-5;b<=5;b++)if(a*a+b*b<=INF*INF/CS/CS)offs.push([a,b]);
const offsT=[];for(let a=-5;a<=5;a++)for(let b=-5;b<=5;b++)if(a*a+b*b<=INF_T*INF_T/CS/CS)offsT.push([a,b]);
const last=new Float32Array(GW*GH).fill(-99);
const $=id=>document.getElementById(id);
const since=new Float32Array(GW*GH).fill(-99),ESX=-14,HMIN=.63,LIFT=.05;
// Static map. The old costmap forgot every lidar hit after 1.2 s, so walls beyond lidar range (260 px) vanished and
// the desk would drive off, rediscover them, and come back, forever. Now: a cell seen occupied for >=1 s (and not a
// moving person) is remembered for up to 90 s, and any lidar ray that passes through it clears it.
const smap=new Float32Array(GW*GH); let clrRays=[];
// Long-term memory. smap = static obstacles (kept until a lidar ray passes through the cell). seen = cells the lidar has
// ever covered. traffic = where people tend to be. All three persist between trips and, in this browser, between visits.
// Bench (2026-12-11, tools/pi_dry_run.js --real-lidar): upToMap lets the obstacle-only (upper) layer store walls; the
// cells it made are benchCell: the pretend room's LiDAR can't see them, so it doesn't erase them, and position matching skips them.
let upToMap=false; const benchCell=new Uint8Array(GW*GH);
// A bench wall the real LiDAR then sees THROUGH for 1 s (the box was moved) is wiped (2026-12-14). benchClr: when it was
// last hit (or first seen through after a break), benchClrLast: when it was last seen through. upClrRays: this scan's.
const benchClr=new Float32Array(GW*GH),benchClrLast=new Float32Array(GW*GH);let upClrRays=[];
const seen=new Uint8Array(GW*GH), traffic=new Float32Array(GW*GH), mapBorn=new Float32Array(GW*GH).fill(-1e9),seenAt=new Float32Array(GW*GH).fill(-1e9);   // when a cell became an obstacle / was first seen
let sceneKey=BASE_SCENE,mapChanged=false,lastSaveT=0,mapCalls=0,stuckCalls=0,tourI=0,tourT=0,readyPending=false,wasCharging=false,cordIn=false,breakaways=0,alertT=0;
const RISK=new Float32Array(GW*GH), UNK_PEN=.15, TRAF_K=.015, TRAF_MAX=.4;
// Cells where the desk has recently been stuck get a growing planning cost, so A* prefers
// a wider route next time. Fades slowly so a temporary obstacle does not poison a cell forever.
const stuckP=new Float32Array(GW*GH), stuckPAt=new Float32Array(GW*GH).fill(-99);
const STUCK_ADD=0.8, STUCK_MAX=4.0, STUCK_DECAY=0.98;
const TOURS={default:[[160,430],[420,430],[700,420],[730,240],[540,200],[330,140],[330,340],[150,260]],
             slot:[[160,120],[620,120],[400,200],[400,330],[180,430],[650,430]]};
function tourPts(){return TOURS[sceneKey]||TOURS.default}
// Frontier exploration ("Learn the room" on the office floor, where no tour is typed in). A frontier is a cell the desk can
// reach over floor it has already seen, next to a cell nobody has seen. Drive to the nearest; when none are left the
// walls close the room in on every side, so the map is complete. EXPLORE_R caps how far from the dock it may go.
const EXPLORE_R=2000;   // px: 40 m from the dock
let fGoal=null,fBlack=[],fN=0,fCheckT=0,fNoneT=0,resumeExplore=false,exploreDone=false;   // resumeExplore: battery cut a exploration short; carry on once charged
function frontierMode(){return sceneKey==='office'}
function underDesk(x,y){return Math.abs(x*CS+CS/2-T.x)<=HW+CS&&Math.abs(y*CS+CS/2-T.y)<=HW+CS}   // floor the desk stands on: known, though the LiDAR can't see it
function isFrontier(k){const x=k%GW,y=k/GW|0;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const nx=x+dx,ny=y+dy;
  if(nx>=0&&ny>=0&&nx<GW&&ny<GH&&!seen[ny*GW+nx]&&!underDesk(nx,ny))return true}return false}
function frontierAt(p){if(!p)return false;const gx=p.x/CS|0,gy=p.y/CS|0;
  for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const x=gx+dx,y=gy+dy;if(x>=0&&y>=0&&x<GW&&y<GH&&isFrontier(y*GW+x))return true}return false}
function nextFrontier(){
  // Where the desk's centre can be in at least one orientation: the route planner's own (tight) map, so goals are reachable.
  const B=buildBlocked(buildOccupancy(),KERN_TIGHT,MG_TIGHT),blk=new Uint8Array(GW*GH).fill(1);
  for(let i=0;i<GW*GH;i++)for(let k=0;k<B.length;k++)if(!B[k][i]){blk[i]=0;break}
  const s0=Math.max(0,Math.min(GH-1,T.y/CS|0))*GW+Math.max(0,Math.min(GW-1,T.x/CS|0)),D=new Int32Array(GW*GH).fill(-1),Q=[s0];D[s0]=0;
  for(let h=0;h<Q.length;h++){const k=Q[h],x=k%GW,y=k/GW|0;
    if(D[k]>=3&&isFrontier(k)){const p={x:x*CS+CS/2,y:y*CS+CS/2};
      if(Math.hypot(p.x-HOME.x,p.y-HOME.y)<=EXPLORE_R&&!fBlack.some(b=>Math.hypot(b.x-p.x,b.y-p.y)<60))return p}
    for(const[dx,dy]of[[1,0],[-1,0],[0,1],[0,-1]]){const nx=x+dx,ny=y+dy;if(nx<0||ny<0||nx>=GW||ny>=GH)continue;const j=ny*GW+nx;
      if(D[j]<0&&!blk[j]&&(seen[j]||underDesk(nx,ny))&&!smap[j]){D[j]=D[k]+1;Q.push(j)}}}
  return null}
function frontierStep(dt,du){   // called every frame while exploring
  fCheckT-=dt;if(fCheckT>0)return;fCheckT=.5;
  if(fGoal&&du>40&&frontierAt(fGoal))return;   // still worth going to
  if(fGoal&&du<=40)fBlack.push(fGoal);           // been there: some spots (behind furniture) can never be seen, don't come back
  const p=nextFrontier();
  if(p){if(fGoal)fN++;fGoal=p;fNoneT=0;rp=0;path=[];progReset();setSt('Learning the room: exploring ('+fN+' spots so far)','');return}
  fNoneT+=.5;if(fNoneT<1.5)return;   // the first scans may not have landed yet
  fGoal=null;exploreDone=true;startReturn();setSt(fBlack.length?'Room mapped (some spots were unreachable) - returning to the dock':'Room mapped - returning to the dock','ok')}
function dest(){
  if(mode==='home')return HOME;
  if(mode==='place')return placeT;
  if(mode==='tour'){if(frontierMode())return fGoal||{x:T.x,y:T.y};const p=tourPts()[Math.min(tourI,tourPts().length-1)];return{x:p[0],y:p[1]}}
  return user;
}
// A saved place ("My desk"): the desk itself drives onto that exact spot and turns the way it stood there. x, y in px; th null = any way round.
let placeT={x:0,y:0,th:null,name:''},placeOkT=0;
function mapKey(){return 'summonMap:'+sceneKey}
function clearMapArrays(){smap.fill(0);seen.fill(0);traffic.fill(0);mapBorn.fill(-1e9);seenAt.fill(-1e9);lfAt=-99;mapChanged=false}   // lfAt: rebuild the matching field from the new map
function forgetMap(){clearMapArrays();try{localStorage.removeItem(mapKey())}catch(e){}}
function saveMap(){
  if(extMap)return;
  try{
    const n=GW*GH,a=new Uint8Array(3*n);
    for(let i=0;i<n;i++){a[i]=smap[i]>0?1:0;a[n+i]=seen[i];a[2*n+i]=Math.min(255,Math.round(traffic[i]*6))}
    let s='';for(let i=0;i<a.length;i+=4096)s+=String.fromCharCode.apply(null,a.subarray(i,i+4096));
    localStorage.setItem(mapKey(),btoa(s));
  }catch(e){}
}
function loadMap(){
  try{
    const raw=localStorage.getItem(mapKey());if(!raw)return false;
    const s=atob(raw),n=GW*GH;if(s.length!==3*n)return false;
    for(let i=0;i<n;i++){smap[i]=s.charCodeAt(i)?.001:0;seen[i]=s.charCodeAt(n+i);traffic[i]=s.charCodeAt(2*n+i)/6}
    lfAt=-99;return true;
  }catch(e){return false}
}
let warp=1,peakA=0,deskH=1.05,userH=1.05,estop=false,T,people,path=[],goal=null,hits=[],time=0,active=false,contacts=0,inC=false,minGap=1e9,rp=0,drag=false,parkTh=null,parkT=0,mode='user',didArrive=false,arT=0,bat={r:80,a:70},charging=false,lowT=0,prevDeskH=1.05,trail=[],retreats=0,waitT=0,retreatD=0,noPathT=0,lowSpeedT=0,patientUntil=0,lastRecEnd=-99;
let stuckTime=0,recovery=null,recoveryT=0;
// Progress along the current path. It only moves forward: picking the nearest waypoint every frame let a waypoint from
// BEFORE an in-place turn win right after the turn, so the yaw target flipped back and forth and the wheels twitched.
let pathI=0,planDest=null,pathStrict=true,heldT=0,closeFollowUntil=-99;
// Boxed-in watchdog: a trip that makes no progress (hasn't moved 30 cm or got 30 cm closer) for BOXED_T seconds gives up and says so,
// instead of waiting forever. Blocked all round, something on/under the desk, a wheel the LiDAR can't explain.
const BOXED_T=15;let progT=0,progX=0,progY=0,progDu=1e9;
function progReset(){progT=0;progX=T.x;progY=T.y;progDu=1e9}   // heldT: how long the supervisor has been refusing the current command
const PATH_SEARCH=15;   // waypoints (10 px each) ahead of pathI that may be the closest one
function nearestAhead(){let bi=Math.min(pathI,path.length-1),bd=1e9;
  for(let i=bi;i<Math.min(path.length,pathI+PATH_SEARCH);i++){const d=Math.hypot(path[i].x-T.x,path[i].y-T.y);if(d<bd){bd=d;bi=i}}
  return bi}
// Measure progress over a short window so in-place turns are not mistaken for failed translation.
let stuckWindowT=0,stuckWindowX=0,stuckWindowY=0,stuckWindowTh=0,stuckCmdTransT=0,stuckCmdRotT=0;
let headTarget=0.3, headState='SETTLED';
// Phone joystick commands are simulation-only; values are normalized to [-1, 1].
let manualDrive={enabled:false,x:0,y:0,turn:0,speed:0.35,lastCommandAt:0},manualRef=null,manualTh=0,manualTurnT=-9;
let peopleInPathCount=0, safetyHolds=0, holdLatch=false, squeeze=false, squeezeUntil=0, safetyHoldUntil=0, rotStallT=0, rotStallErr0=0, forceStrictUntil=-99;
const user={x:USER0.x,y:USER0.y,r:13};
const modAng=[0,0,0,0];

// A straight walk from a to b that touches no furniture or wall (people use it to pick where to walk next).
function lineClear(ax,ay,bx,by){const n=Math.ceil(Math.hypot(bx-ax,by-ay)/8);
  for(let k=0;k<=n;k++){const x=ax+(bx-ax)*k/n,y=ay+(by-ay)*k/n;
    for(const r of rects)if(x>r.x-14&&x<r.x+r.w+14&&y>r.y-14&&y<r.y+r.h+14)return false;
    for(const c of circs)if(Math.hypot(x-c.x,y-c.y)<c.r+14)return false}return true}
// Office floor, 32 x 20 m (2 cm per px). Top: four offices and a meeting room off a 3 m corridor (doorways 2 m).
// Middle: open-plan desk pods and two pillars. Bottom: kitchen (counters, island, fridge), a break area (tables,
// printer, vending machine) and a lounge (sofa, coffee table, armchairs). The dock is at the west end of the corridor.
function officeLayout(){
  const WALL=2.2,rects=[],circs=[],wall=(x,y,w,h)=>rects.push({x,y,w,h,z1:WALL,wall:true});
  const rooms=[[0,320,'Office 1'],[320,640,'Office 2'],[640,960,'Office 3'],[960,1240,'Office 4'],[1240,1600,'Meeting room']];
  for(const [a] of rooms.slice(1))wall(a,0,12,260);             // partitions between the rooms
  let x0=0;for(const [a,b] of rooms){const c=(a+b)/2;wall(x0,260,c-50-x0,12);x0=c+50}wall(x0,260,1600-x0,12);   // front wall, 2 m doorways
  for(const [a,b] of rooms.slice(0,4)){rects.push({x:a+50,y:40,w:140,h:60,z1:.75});rects.push({x:b-(b===1240?40:52),y:20,w:36,h:140,z1:1.8})}   // desk + bookshelf
  rects.push({x:1330,y:80,w:200,h:90,z1:.75});                   // meeting table
  for(const cx of [1370,1430,1490]){circs.push({x:cx,y:62,r:11,z1:.9})}
  // Kitchen: open to the corridor at the top right and to the break area on the right.
  wall(0,700,300,12);wall(460,700,12,80);wall(460,880,12,120);
  rects.push({x:0,y:950,w:460,h:50,z1:.9},{x:0,y:712,w:50,h:238,z1:.9},{x:150,y:810,w:170,h:60,z1:.9},{x:400,y:890,w:56,h:60,z1:1.8});
  // Open plan: desk pods and pillars.
  rects.push({x:560,y:450,w:180,h:120,z1:.75},{x:880,y:450,w:180,h:120,z1:.75},{x:1200,y:450,w:180,h:120,z1:.75});
  circs.push({x:470,y:520,r:16,z1:3},{x:1480,y:520,r:16,z1:3});
  // Break area.
  for(const cx of [620,800,980])circs.push({x:cx,y:830,r:30,z1:.75});
  rects.push({x:700,y:950,w:80,h:50,z1:1.1},{x:1000,y:940,w:70,h:60,z1:1.8});
  // Lounge, behind a low planter.
  rects.push({x:1150,y:700,w:200,h:16,z1:1},{x:1250,y:940,w:220,h:60,z1:.8},{x:1300,y:850,w:120,h:50,z1:.45});
  circs.push({x:1190,y:880,r:26,z1:.9},{x:1540,y:870,r:26,z1:.9});
  const walk=[[150,340],[480,340],[800,340],[1120,340],[1450,340],[480,660],[800,660],[1120,660],[380,780],[700,760],[1450,780],[1100,800],[620,920],[250,760],
              [160,200],[480,190],[800,190],[1100,190]];
  return {rects,circs,home:{x:85,y:345},user:{x:480,y:170},walk,rooms,
    people:()=>[mkSitter(120,125),mkSitter(760,125),mkSitter(1430,195),mkSitter(650,435),mkSitter(970,588),mkSitter(1360,925),
                mkTalker(240,780),mkTalker(270,790),mkTalker(800,880),mkWalker(300,350),mkWalker(1000,350),mkWalker(800,670)]};
}
// --- Person factory functions ---
function mkWalker(x,y){return{x,y,r:13,tx:x,ty:y,t:0,sp:22+Math.random()*10,type:'walker',
  lastX:x,lastY:y,stillTime:0,settled:false,convertOnArrival:false};}
function mkSitter(x,y){return{x,y,r:13,tx:x,ty:y,t:1e9,sp:0,type:'sitter',
  lastX:x,lastY:y,stillTime:999,settled:true};}
function mkTalker(x,y){return{x,y,r:13,tx:x,ty:y,t:1e9,sp:2.5,type:'talker',
  anchorX:x,anchorY:y,jitterPhase:Math.random()*6.28,lastX:x,lastY:y,stillTime:0,settled:false};}

function setSt(t,c){$('st').textContent=t;$('st').className=c||''}

function reset(){
  manualDrive={enabled:false,x:0,y:0,turn:0,speed:0.35};
  rects.length=0;for(const r of RECTS0)rects.push({...r});   // Reset scene also restores the normal room
  selectedBlock=null;blockDrag=null;placeBlocks=false;if($('placeMode'))$('placeMode').textContent='Place blocks: off';
  T={x:HOME.x,y:HOME.y,th:0,vx:0,vy:0,w:0};G=T;locLost=false;locSuspect=false;locState='off';locCand=null;locCandN=0;jolt=false;lfAt=-99;   // starts docked on the charging pad (G: see syncTruth)
  people=OFFICE?OFFICE.people():[
    // Two people seated at the two "desks" (rects). Stationary, already routable.
    mkSitter(285, 220),
    mkSitter(525, 135),
    // Two people standing and talking. Just started — will settle after 5 s.
    mkTalker(340, 375),
    mkTalker(378, 385),
    // Two people walking around.
    mkWalker(620, 400),
    mkWalker(160, 380),
  ];
  last.fill(-99); since.fill(-99); clrRays=[]; circs.length=0; for(const c of CIRCS0)circs.push({...c}); parkTh=null; mode='user'; didArrive=false; arT=0; readyPending=false; cordIn=false; breakaways=0; alertT=0; bat.r=80; bat.a=70; charging=false; lowT=0; trail=[]; retreats=0; waitT=0; lowSpeedT=0; patientUntil=0; lastRecEnd=-99;
  estop=false; deskH=userH=1.05; resumeExplore=false; hwFault="";
  $('hs').value=105; $('hv').textContent='105';
  path=[]; goal=null; active=false; contacts=0; minGap=1e9; peakA=0;
  user.x=USER0.x; user.y=USER0.y;
  stuckTime=0; recovery=null; recoveryT=0; stuckWindowT=0;stuckCmdTransT=0;stuckCmdRotT=0;stuckWindowX=T.x;stuckWindowY=T.y;stuckWindowTh=T.th; safetyHolds=0; holdLatch=false; squeeze=false; squeezeUntil=0; safetyHoldUntil=0;
  headTarget=T.th; headState='SETTLED';
  if(HWIN){people=[];G=T}
  setSt('Idle',''); $('rc').textContent='–'; $('hg').textContent='–'; $('sl').textContent='–'; $('pp').textContent='–';
}

const ang=(a,b)=>{let d=a-b;while(d>Math.PI)d-=2*Math.PI;while(d<-Math.PI)d+=2*Math.PI;return d};

function hitTestInfo(x,y){
  if(x<0||y<0||x>W||y>H)return {type:'wall'};
  for(const r of rects)if(x>=r.x&&x<=r.x+r.w&&y>=r.y&&y<=r.y+r.h)return {type:'rect'};
  for(const c of circs)if(Math.hypot(x-c.x,y-c.y)<c.r)return {type:'circ'};
  for(const p of people)if(Math.hypot(x-p.x,y-p.y)<p.r)return {type:'person',person:p};
  if(Math.hypot(x-user.x,y-user.y)<user.r)return {type:'user'};
  return null;
}
function hitTest(x,y){return hitTestInfo(x,y)!==null}

function clearance(x,y){let m=1e9;
for(const r of rects){const cx=Math.max(r.x,Math.min(x,r.x+r.w)),cy=Math.max(r.y,Math.min(y,r.y+r.h));m=Math.min(m,Math.hypot(x-cx,y-cy))}
for(const c of circs)m=Math.min(m,Math.hypot(x-c.x,y-c.y)-c.r);
for(const p of people)m=Math.min(m,Math.hypot(x-p.x,y-p.y)-p.r);
return Math.min(m,Math.hypot(x-user.x,y-user.y)-user.r)}

function rayExitBox(ox,oy,dx,dy,hx,hy,lx,ly){
  // distance along (dx,dy) from (ox,oy) to leave the box [lx,hx]x[ly,hy]; default box is centred: [-hx,hx]x[-hy,hy]
  if(lx===undefined){lx=-hx;ly=-hy}
  let t=1e9;
  if(dx>1e-6) t=Math.min(t,(hx-ox)/dx); else if(dx<-1e-6) t=Math.min(t,(lx-ox)/dx);
  if(dy>1e-6) t=Math.min(t,(hy-oy)/dy); else if(dy<-1e-6) t=Math.min(t,(ly-oy)/dy);
  return t;
}

// Analytic lidar: exact ray/shape intersections (the old version stepped 3 px at a time through every object).
function spanCircle(ox,oy,c,s,cx,cy,r){
  const dx=cx-ox,dy=cy-oy,b=dx*c+dy*s,cc=dx*dx+dy*dy-r*r,disc=b*b-cc;
  if(disc<0)return null;const q=Math.sqrt(disc);return [b-q,b+q];
}
function spanRect(ox,oy,c,s,r){
  let t0=-1e9,t1=1e9;
  if(Math.abs(c)<1e-9){if(ox<r.x||ox>r.x+r.w)return null}
  else{let a=(r.x-ox)/c,b=(r.x+r.w-ox)/c;if(a>b){const q=a;a=b;b=q}t0=Math.max(t0,a);t1=Math.min(t1,b)}
  if(Math.abs(s)<1e-9){if(oy<r.y||oy>r.y+r.h)return null}
  else{let a=(r.y-oy)/s,b=(r.y+r.h-oy)/s;if(a>b){const q=a;a=b;b=q}t0=Math.max(t0,a);t1=Math.min(t1,b)}
  return t0>t1?null:[t0,t1];
}
function mapUpdate(){
  if(extMap)return;   // the office map is kept by robot/pi/office_pose.js
  if(locLost||locSuspect)return;   // lost, or the scan disagrees with the map: anything drawn now would land in the wrong place
  for(const[ox,oy,c,s,d0,d1]of clrRays)for(let d=d0;d<d1;d+=5){
    const gx=(ox+c*d)/CS|0,gy=(oy+s*d)/CS|0;
    if(gx>=0&&gx<GW&&gy>=0&&gy<GH){const k=gy*GW+gx;
      if(smap[k]&&!benchCell[k]){smap[k]=0;seenAt[k]=time;mapChanged=true}   // a just-cleared cell isn't long-known floor
      if(!seen[k]){seen[k]=1;seenAt[k]=time;mapChanged=true}}
  }
  if(upToMap)for(const[ox,oy,c,s,d1]of upClrRays)for(let d=0;d<d1;d+=4){
    const gx=(ox+c*d)/CS|0,gy=(oy+s*d)/CS|0;
    if(!(gx>=0&&gx<GW&&gy>=0&&gy<GH))continue;const k=gy*GW+gx;if(!benchCell[k])continue;
    if(time-benchClrLast[k]>.4)benchClr[k]=time;benchClrLast[k]=time;
    if(time-benchClr[k]>=1){benchCell[k]=0;smap[k]=0;seenAt[k]=time;mapChanged=true}
  }
  for(const q of hits){
    const gx=q.x/CS|0,gy=q.y/CS|0;
    if(!(gx>=0&&gx<GW&&gy>=0&&gy<GH))continue;
    const k=gy*GW+gx;
    if(q.type==='upper'){benchClr[k]=time;benchClrLast[k]=time}   // still there: seeing past it starts over
    if(!seen[k]){seen[k]=1;seenAt[k]=time;mapChanged=true}
    if(q.type==='person'){traffic[k]=Math.min(40,traffic[k]+.01);continue}   // people are tracked separately, never stored as furniture
    if(q.type==='user'||(q.type==='upper'&&!upToMap))continue;   // desk-top-height points: live obstacles only, never stored
    if(time-since[k]>=1){if(!smap[k]){mapChanged=true;mapBorn[k]=time;if(q.type==='upper')benchCell[k]=1}smap[k]=time}
  }
  if((++mapCalls)%60===0)for(let i=0;i<GW*GH;i++)if(traffic[i]>0)traffic[i]*=.9982;   // busy spots fade slowly (~9 min)
  if(time-lastSaveT>10){lastSaveT=time;if(mapChanged){saveMap();mapChanged=false}}
}
// ---- Sensing realism (sim only): wheel drift, 2D vs 3D LiDAR, LiDAR position correction ----
// T is where the desk BELIEVES it is (wheel odometry + gyro): planning, safety and the app all use it.
// G is where it REALLY is: collisions, the dock contacts, the cord, people and the LiDAR rays use it.
// With drift off, G is T (the same object), so the sim behaves exactly as before.
let G=null,jolt=false;   // jolt: the desk's IMU felt a shove (sim: set by Bump the desk)
const DRIFT={   // odometry error: scale/lat/rot as fractions of distance or turn, bias = gyro drift in rad/s, noise = random part
  real:{scale:.015,lat:.005,rot:.01,bias:1.2e-4,noise:.02},   // good floor, with a gyro
  bad:{scale:.05,lat:.02,rot:.04,bias:9e-4,noise:.05}};       // slippery floor, wheels-only heading
let driftSign=[1,1,1,1];   // which way this run's systematic errors lean
function driftMode(){const v=$('drift').value;return DRIFT[v]?v:'off'}
function lidar3D(){return $('lidarType').value==='3d'}
function lidarH(){const v=+$('lidarH').value;return v>=5&&v<=120?v/100:0.25}   // 2D LiDAR mount height, m
function locOn(){return !$('locOff').checked}
// ============ Hardware input (the Pi runtime, robot/pi/runtime.js) ============
// On the real desk the brain must not simulate the world. setHardwareInput(true) empties the pretend room (no furniture,
// no people) and from then on: position moves by the wheel odometry the runtime hands over each step (hwOdometry), the
// LiDAR points are the real scan's rays (hwScan), and the battery is the real reading (hwBattery). The planner, safety
// supervisor, map and localisation are untouched: they get the same kind of data as in the simulator.
// Desk frame for all three: metres, +x forward (the monitor's back), +y left, angles counter-clockwise.
let HWIN=null;
function setHardwareInput(on){HWIN=on?{odo:[0,0,0],rays:null,at:null,bat:null,scanT:-99}:null;
  if(on){rects.length=0;circs.length=0;RECTS0.length=0;CIRCS0.length=0;people=[];G=T}}
function hwOdometry(dx,dy,dth){if(!HWIN||![dx,dy,dth].every(Number.isFinite))return;HWIN.odo[0]+=dx;HWIN.odo[1]+=dy;HWIN.odo[2]+=dth}
// rays: [[ox,oy,ex,ey,hit], ...]: from the sensor (ox,oy) to the return (ex,ey); hit=false means nothing within range.
function hwScan(rays){if(!HWIN||!Array.isArray(rays))return;HWIN.rays=rays;HWIN.at={x:T.x,y:T.y,th:T.th};HWIN.scanT=time}
// The LiDARs under the desk top (tables, counters, shelves at desk-top height). Their points are obstacles for the planner
// and the swept-footprint check only: never matched to the map or stored in it (a table edge isn't a floor-level wall).
function hwUpperScan(rays){if(!HWIN||!Array.isArray(rays))return;HWIN.up=rays;HWIN.upAt={x:T.x,y:T.y,th:T.th}}
// The wheels were spinning on the spot: take back the metres they made up (x right, y up).
function hwSlipped(dx,dy){if(HWIN&&!extMap&&Number.isFinite(dx)&&Number.isFinite(dy)){T.x-=dx/M_PER_PX;T.y+=dy/M_PER_PX}}
function hwBattery(b){if(HWIN)HWIN.bat=b&&typeof b==='object'?b:null}
// Office map (2026-12-24, robot/pi/office_pose.js): the map recorded by driving round, and the position found on it, come from
// outside. The brain then neither draws its own map, nor saves it, nor matches the scan itself: it plans on what it is given.
let extMap=false;
function hwOfficeMap(on){extMap=!!on;if(extMap){clearMapArrays();planG=null;rp=0;locLost=true;locState='lost'}}
// list: [cell, kind, cell, kind, ...]: 0 = unknown, 1 = floor, 2 = wall or thing
function hwMapCells(list){if(!extMap)return;for(let i=0;i<list.length;i+=2){const k=list[i],v=list[i+1];if(!(k>=0&&k<GW*GH))continue;
  smap[k]=v===2?.001:0;seen[k]=v?1:0}}
function hwPose(x,y,th){if(!HWIN||!extMap||![x,y,th].every(Number.isFinite))return;   // metres; th keeps its number of full turns
  T.x=x/M_PER_PX;T.y=y/M_PER_PX;T.th+=ang(th,T.th);
  if(locLost){locLost=false;locState='locked';headTarget=T.th;setSt(active?'Found my position again: carrying on':'Found my position on the office map','ok')}}
function hwLost(text){if(!extMap)return;if(!locLost){locLost=true;path=[];rp=0;setSt('Lost: the LiDAR no longer matches the office map. Stopped','bad')}locState='lost';if(text)batAlert(text)}
// Short walls the LiDAR can't hold on to (clear panels, a low rail between its posts), from the drawn floor plan. Lines in
// metres: [x0,y0,x1,y1,measured]. Solid for the planner whatever the LiDAR sees through them, and points for the safety
// supervisor (drawing by eye = measured 0: those don't hold someone driving by hand). Never part of the map itself.
let barriers=[],barCells=[],barPts=[];
// Things it ran into that the LiDAR can't see (2026-12-28; stuck_watch.js notices). The spot just past the desk's leading edges is
// remembered for UNSEEN_KEEP s and planned round like a wall; the desk backs off UNSEEN_BACK first. Never part of the map.
// On a ramp nothing is remembered (that would shut the gate): one more try, then it says it can't get over.
const UNSEEN_KEEP=900,UNSEEN_BACK=20,UNSEEN_TRIES=4;
let unseen=[],unseenHits=[],unseenGo=null;   // px points; times of the last hits; {a: way it was pushing, x, y} while backing off
// Low things the depth camera found (low_sight.js), metres on the map. Solid for the planner and for the safety supervisor.
let lowThings=[];
function hwLowThings(list){lowThings=(Array.isArray(list)?list:[]).map(p=>({x:p[0]/M_PER_PX,y:p[1]/M_PER_PX}));rp=Math.min(rp,.1)}
function unseenSide(a){const r=ang(a,T.th-Math.PI/2),d=Math.abs(r);return d<Math.PI/4?'front':d>Math.PI*3/4?'back':r>0?'right':'left'}
function markUnseen(a){
  const co=Math.cos(T.th),si=Math.sin(T.th),dx=Math.cos(a),dy=Math.sin(a),p=co*dx+si*dy,q=-si*dx+co*dy,add=(lx,ly)=>{
    for(let d=4;d<=32;d+=7)unseen.push({x:T.x+co*lx-si*ly+dx*d,y:T.y+si*lx+co*ly+dy*d,until:time+UNSEEN_KEEP})};
  if(Math.abs(p)>.26)for(let u=-1;u<=1.001;u+=.25)add(Math.sign(p)*HW,u*HH);
  if(Math.abs(q)>.26)for(let u=-1;u<=1.001;u+=1/6)add(u*HW,Math.sign(q)*HH);
  if(unseen.length>3000)unseen.splice(0,unseen.length-3000)}
// Map angle it was pushing towards. True = dealt with here (the caller only has to stop the wheels).
function hwUnseen(a){
  if(!HWIN||!Number.isFinite(a)||(!active&&!manualDrive.enabled))return false;
  const side=unseenSide(a),onRamp=rampRisk&&[0,HW].some(d=>rampT[((T.y+Math.sin(a)*d)/CS|0)*GW+((T.x+Math.cos(a)*d)/CS|0)]>0);
  T.vx=T.vy=T.w=0;
  if(recovery==='UNSEEN'){recovery=null;unseenGo=null;jamStop("I'm stuck on something I can't see and can't back off it. Please move it, or push me clear.",'unseen');return true}
  unseenHits=unseenHits.filter(h=>h.t>time-90);unseenHits.push({t:time,ramp:!!onRamp});
  if(!onRamp)markUnseen(a);
  if(!active){setSt("Something I can't see is in the way ("+side+' side)','warn');batAlert("Something I can't see is in the way ("+side+' side, low down?). Drive the other way.');return true}
  if(onRamp&&unseenHits.filter(h=>h.ramp).length>=2){jamStop("I couldn't get over the ramp. Drive me over by hand, or give me a push.",'unseen');return true}
  if(unseenHits.length>=UNSEEN_TRIES){jamStop("I keep bumping into things I can't see. Please clear the way or drive me by hand.",'unseen');return true}
  recovery='UNSEEN';recoveryT=0;stuckTime=0;unseenGo={a,x:T.x,y:T.y};path=[];goal=null;planG=null;rp=0;progReset();
  batAlert(onRamp?'Got stuck on the ramp: backing off to try once more.':"Something I can't see is in the way ("+side+' side, low down?): backing off and going round it.');return true}
function hwBarriers(list){
  barriers=[];barCells=[];barPts=[];const cells=new Set();
  for(const b of Array.isArray(list)?list:[]){const [x0,y0,x1,y1]=b.slice(0,4).map(v=>+v/M_PER_PX);if(![x0,y0,x1,y1].every(Number.isFinite))continue;
    barriers.push(b);const n=Math.max(1,Math.ceil(Math.hypot(x1-x0,y1-y0)/2.5));
    for(let i=0;i<=n;i++){const x=x0+(x1-x0)*i/n,y=y0+(y1-y0)*i/n,gx=x/CS|0,gy=y/CS|0;barPts.push([x,y,b[4]?1:0]);if(x>=0&&y>=0&&gx<GW&&gy<GH)cells.add(gy*GW+gx)}}
  barCells=[...cells];rp=0;homeDistAt=-99}
// Ramps in the openings between short walls: [x0,y0,x1,y1,axis] in metres, axis 'x' or 'y' = the way you drive over it. There, and
// for RAMP_RUN before and after (the wheels are off it by then), only straight moves along that axis: no turning, no sliding
// sideways, near the middle, square to it, and never a parking spot. The bench frame got stuck on one at an angle (2026-12-23).
let rampZ=new Uint8Array(0),rampRisk=null,lanes=[],barOnly=new Uint8Array(0),lanePen=null,rampT=new Uint8Array(0);
const RAMP_RUN=23.4, RAMP_TURN=26;   // px: the wheels (23 px from the middle) are just off the ramp: sideways is fine (waiting longer ran it up to things past the gate); turning and parking (rampT) a bit further on
function hwRamps(list){
  const any=Array.isArray(list)&&list.length;rampZ=new Uint8Array(any?GW*GH:0);rampT=new Uint8Array(any?GW*GH:0);rampRisk=any?new Float32Array(GW*GH):null;lanePen=any?new Float32Array(GW*GH):null;lanes=[];
  for(const r of any?list:[]){let [x0,y0,x1,y1]=r.slice(0,4).map(v=>+v/M_PER_PX);const ax=r[4]==='x';if(![x0,y0,x1,y1].every(Number.isFinite))continue;
    const mid=ax?(y0+y1)/2:(x0+x1)/2;if(ax){x0-=RAMP_RUN;x1+=RAMP_RUN}else{y0-=RAMP_RUN;y1+=RAMP_RUN}
    lanes.push({z:ax?1:2,mid,col:mid/CS|0,a:ax?x0:y0,b:ax?x1:y1});
    for(let y=0;y<GH;y++)for(let x=0;x<GW;x++){const px=(x+.5)*CS,py=(y+.5)*CS;const t=RAMP_TURN-RAMP_RUN,tx=ax?t:0,ty=ax?0:t;if(px<x0-tx||px>x1+tx||py<y0-ty||py>y1+ty)continue;rampT[y*GW+x]=ax?1:2;
      if(px<x0||px>x1||py<y0||py>y1)continue;
      rampZ[y*GW+x]=ax?1:2;rampRisk[y*GW+x]=Math.abs((ax?py:px)-mid)/CS*.5}}
  rp=0;homeDistAt=-99}
function rampOk(c,n,dx,dy){const z=rampZ[c]|rampZ[n];return !z||(z===1?!dy:z===2?!dx:false)}
// A field gate is 38 in wide and the desk 30 in deep: 10 cm a side, too fine for 20 cm squares. So on a ramp's centre line, long side
// along it, the short walls are measured exactly, and a square with something in it blocks only if it reaches well into the desk's
// way (a thing beside the ramp's corner used to close the gate). The supervisor still stops for the exact LiDAR points.
// Such a square AHEAD of the desk, past the ramp, costs extra: step aside as soon as the wheels are off instead of driving up to it
// (something 1.3 m past the owner's gate made it stop there and back over the ramp, 2026-12-28).
const LANE_AHEAD=4;
const LANE_M=3, LANE_IN=6;   // px: room each side (a bit more than the supervisor's SAFE_M); how far into the way a square may reach
function openLanes(B,occ,kern){
  for(const L of lanes){const k=L.z===1?0:NKF/2;
    for(let q=(L.a/CS|0)-2;q<=(L.b/CS|0)+2;q++){const x=L.z===1?q:L.col,y=L.z===1?L.col:q,c=y*GW+x;
      if(!(x>=0&&y>=0&&x<GW&&y<GH)||!B[k][c])continue;   // and the two squares at each end, or it can't get on or off
      if(kern[k].some(([a,b])=>{const n=(y+b)*GW+x+a;if(!(x+a>=0&&x+a<GW&&y+b>=0&&y+b<GH&&occ[n]&&!barOnly[n]))return false;
        const w=(L.z===1?y+b:x+a)*CS;return Math.min(w+CS,L.mid+HH)-Math.max(w,L.mid-HH)>LANE_IN}))continue;
      const at=(q+.5)*CS;if(barPts.some(p=>Math.abs((L.z===1?p[1]:p[0])-L.mid)<HH+LANE_M&&Math.abs((L.z===1?p[0]:p[1])-at)<HW+CS/2+2))continue;
      B[k][c]=0;if(kern[k].some(([a,b])=>{const n=(y+b)*GW+x+a,v=(L.z===1?x+a:y+b)*CS;return occ[n]&&!barOnly[n]&&(v>=L.b||v+CS<=L.a)}))lanePen[c]=LANE_AHEAD}}
}
function onLane(r){   // the route over a ramp runs on its exact centre line, not through the middles of the squares
  for(const L of lanes)for(const p of r){const v=L.z===1?p.x:p.y,w=L.z===1?p.y:p.x;if(v>L.a-CS*2.5&&v<L.b+CS*2.5&&(w/CS|0)===L.col){if(L.z===1)p.y=L.mid;else p.x=L.mid}}
}
// Through a gate: first slide onto its centre line, forward only as far as that is done (all of it within 2 cm, none from 7 cm off).
function laneSteer(cx,cy,sp,p){
  for(const L of lanes){const X=L.z===1,v=X?T.x:T.y,off=(X?T.y:T.x)-L.mid,pv=X?p.x:p.y,pw=X?p.y:p.x;
    if(Math.abs(pw-L.mid)>1||pv<L.a||pv>L.b||v<L.a-CS||v>L.b+CS||Math.abs(off)>CS*1.5)continue;
    const al=Math.sign(pv-v)*sp*Math.max(0,Math.min(1,(3.5-Math.abs(off))/2.5)),la=Math.max(-15,Math.min(15,-3*off));return X?[al,la]:[la,al]}
  return [cx,cy]}
// On the straight part of a ramp the plan may not slide sideways, so a start a few cm into the next square (it swung wide lining
// up) had no way at all: "boxed in" (2026-12-28). Then plan from the square beside it that does lead over, and ease back onto that line.
function rampLane(x,y,S,hfa){
  const z=rampRisk?rampZ[y*GW+x]:0;if(!z||hfa[y*GW+x]<1e9)return [x,y];
  const side=(z===1?S.y/CS-y:S.x/CS-x)<.5?-1:1;
  for(const d of [side,-side]){const nx=z===1?x:x+d,ny=z===1?y+d:y,c=ny*GW+nx;if(nx>=0&&ny>=0&&nx<GW&&ny<GH&&rampZ[c]===z&&hfa[c]<1e9)return [nx,ny]}
  return [x,y]}
function rampNear(){if(!rampRisk)return false;for(let i=nearestAhead(),d=0;i<path.length&&d<8;i++,d++)if(rampZ[(path[i].y/CS|0)*GW+(path[i].x/CS|0)])return true;return rampZ[(T.y/CS|0)*GW+(T.x/CS|0)]>0}
// Top speed for lining up with a ramp: slow where the straight part starts, full speed once on the line (it needs the run-up).
function rampSpeed(){
  if(!rampRisk||!path.length)return 1e9;const at=(x,y)=>rampZ[(y/CS|0)*GW+(x/CS|0)];
  for(let i=nearestAhead(),d=0;i<path.length&&d<120;i++){const p=path[i],z=at(p.x,p.y);
    if(z){const off=Math.abs(z===1?p.y-T.y:p.x-T.x);return off<4&&Math.abs(z===1?T.vy:T.vx)<6?1e9:8+Math.sqrt(2*12*Math.max(0,Math.hypot(p.x-T.x,p.y-T.y)-5))}
    d=Math.hypot(p.x-T.x,p.y-T.y)}
  return 1e9}
function hwHome(x,y){HOME.x=((x/M_PER_PX/CS|0)+.5)*CS;HOME.y=((y/M_PER_PX/CS|0)+.5)*CS;homeDistAt=-99}
// Desk frame (metres) -> map (px) at pose P. The desk's forward is screen -y at th=0, th is clockwise on the y-down map.
function deskToWorld(p,q,P){const c=Math.cos(P.th),s=Math.sin(P.th);return[P.x+(p*s-q*c)/M_PER_PX,P.y+(-p*c-q*s)/M_PER_PX]}
// The real scan, placed where the desk was when it arrived, becomes this step's hits and free-space rays.
function hwScanToHits(){
  hits=[];peopleInPathCount=0;clrRays=[];upClrRays=[];const r=HWIN.rays,P=HWIN.at;if(!r||!P)return;const R=260;
  for(const ray of r){if(!Array.isArray(ray)||ray.length<5)continue;const [ox,oy,ex,ey,hit]=ray;
    const [wx,wy]=deskToWorld(ox,oy,P),[hx,hy]=deskToWorld(ex,ey,P),dx=hx-wx,dy=hy-wy,d=Math.hypot(dx,dy);if(!(d>0))continue;
    const c=dx/d,sn=dy/d;
    if(!hit||d>=R){clrRays.push([wx,wy,c,sn,3,Math.min(d,R)]);continue}
    clrRays.push([wx,wy,c,sn,3,d-12]);
    hits.push({a:Math.atan2(sn,c),d,hit:true,x:hx,y:hy,ox:wx,oy:wy,dyn:false,settledPerson:false,type:'obstacle'});
    const gx=hx/CS|0,gy=hy/CS|0;if(gx>=0&&gx<GW&&gy>=0&&gy<GH){const k=gy*GW+gx;if(time-last[k]>.4)since[k]=time;last[k]=time}}
  upClrRays=[];const U=HWIN.up,UP=HWIN.upAt;if(!U||!UP)return;
  for(const ray of U){if(!Array.isArray(ray)||ray.length<5)continue;const [ox,oy,ex,ey]=ray;
    const [wx,wy]=deskToWorld(ox,oy,UP),[hx,hy]=deskToWorld(ex,ey,UP),d=Math.hypot(hx-wx,hy-wy);if(!(d>0))continue;
    upClrRays.push([wx,wy,(hx-wx)/d,(hy-wy)/d,ray[4]?d-3:Math.min(d,R)]);   // seen through up to just short of the hit
    if(!ray[4]||d>=R)continue;
    hits.push({a:Math.atan2(hy-wy,hx-wx),d,hit:true,x:hx,y:hy,ox:wx,oy:wy,dyn:false,settledPerson:false,type:'upper'});
    const gx=hx/CS|0,gy=hy/CS|0;if(gx>=0&&gx<GW&&gy>=0&&gy<GH){const k=gy*GW+gx;if(time-last[k]>.4)since[k]=time;last[k]=time}}
}
function syncTruth(){
  if(HWIN){G=T;return}   // real desk: there is no separate "true" desk in here, only what the sensors say
  if(driftMode()==='off'){if(G!==T){T.x=G.x;T.y=G.y;T.th=G.th;G=T}return}
  if(G===T){G={x:T.x,y:T.y,th:T.th};driftSign=[0,1,2,3].map(()=>Math.random()<.5?-1:1)}
}
const gauss=()=>{let u=0;for(let i=0;i<6;i++)u+=Math.random();return (u-3)*1.414};
// The belief moved (dx,dy,dth) this step from heading th0. The real desk moves by that plus the odometry's errors.
function driftStep(dx,dy,dth,th0,dt){
  const P=DRIFT[driftMode()];if(!P||G===T)return;
  const c=Math.cos(th0),s=Math.sin(th0),fx=c*dx+s*dy,fy=-s*dx+c*dy,d=Math.hypot(fx,fy);
  const mx=fx*(1+driftSign[0]*P.scale)+gauss()*P.noise*d,my=fy*(1+driftSign[0]*P.scale)+driftSign[1]*P.lat*d+gauss()*P.noise*d;
  const mth=dth*(1+driftSign[2]*P.rot)+driftSign[3]*P.bias*dt+gauss()*P.noise*Math.abs(dth);
  const gc=Math.cos(G.th),gs=Math.sin(G.th);
  G.x+=gc*mx-gs*my;G.y+=gs*mx+gc*my;G.th+=mth;
  const ex=HW*Math.abs(Math.cos(G.th))+HH*Math.abs(Math.sin(G.th)),ey=HW*Math.abs(Math.sin(G.th))+HH*Math.abs(Math.cos(G.th));
  G.x=Math.max(ex,Math.min(W-ex,G.x));G.y=Math.max(ey,Math.min(H-ey,G.y));   // the real desk can't leave the room
}
// Sim tool: a bump or a push moves the real desk without the wheels knowing.
function kickDesk(){if(driftMode()==='off')$('drift').value='real';syncTruth();
  const sg=()=>Math.random()<.5?-1:1;
  for(let i=0;i<20;i++){   // a shove can't push the desk into furniture or through a wall
    const q={x:G.x+sg()*(10+Math.random()*8),y:G.y+sg()*(10+Math.random()*8),th:G.th+sg()*(.08+Math.random()*.06)};
    const ex=HW*Math.abs(Math.cos(q.th))+HH*Math.abs(Math.sin(q.th)),ey=HW*Math.abs(Math.sin(q.th))+HH*Math.abs(Math.cos(q.th));
    if(q.x<ex||q.y<ey||q.x>W-ex||q.y>H-ey||footprintHit(q))continue;
    G.x=q.x;G.y=q.y;G.th=q.th;jolt=true;return true}
  return false}
// Obstacle heights in metres (z0 = bottom, z1 = top). Built-in furniture is a 76 cm desk; walls and people are tall.
const BLOCK_Z={full:{z0:0,z1:1.2},low:{z0:0,z1:.12},shelf:{z0:.8,z1:.9}};
function objZ0(o){return o.z0||0}
function objZ1(o){return o.z1!=null?o.z1:.76}
// 2D: one flat sweep at its mount height, so it only sees what crosses that height. 3D: sees from just above the
// floor to just above the desk top (higher things can't hit the desk, so they're ignored like a real 3D filter would).
function lidarSees(z0,z1){if(lidar3D())return z1>=.03&&z0<=deskH+.05;const h=lidarH();return z0<=h&&h<=z1}
// ---- LiDAR position correction: slide the live scan around until it lines up with the map ----
// Likelihood field: for every 2 px square, the distance to the nearest established map obstacle or room wall.
// "Established" = an obstacle for LOC_MAP_AGE s, so the desk doesn't line the scan up with what it just
// drew from that same (drifted) scan. Search: +-8 px / +-4 deg in coarse steps, then fine; the best pose
// pulls the belief halfway there, 5 times a second.
const LF=2,LFW=W/LF,LFH=H/LF,LOC_SIG=6,LOC_MAP_AGE=8;
// Two buffers: a new field is built in lfNext and swapped in when complete. On the real desk the build is spread over
// several control steps (FIELD_BUDGET_MS each) while position checks keep using the last complete field.
let lfield=new Float32Array(LFW*LFH),lfNext=new Float32Array(LFW*LFH),fieldG=null,fieldDeadline=Infinity;const FIELD_BUDGET_MS=3;
let lfAt=-99,locT=0,locState='off',locInliers=0,locLost=false,locSuspect=false,locGlobalT=0,locLostT=0,locCand=null,locCandN=0;
// The field only depends on which map cells are established, so it is rebuilt only when one of them changed: in a
// learned room that never changes, it is built once instead of every second (it was the Pi's biggest slow step).
const lfMask=new Uint8Array(GW*GH);let lfMaskOk=false;
function fieldSlice(){const t=performance.now();fieldDeadline=t+FIELD_BUDGET_MS;if(fieldG.next().done)fieldG=null;perfMs.field+=performance.now()-t}
function buildField(){fieldDeadline=Infinity;const g=fieldJob();while(!g.next().done);}
function* fieldJob(){
  let same=lfMaskOk;
  for(let k=0;k<GW*GH;k++){const e=(smap[k]>0&&!benchCell[k]&&time-mapBorn[k]>=LOC_MAP_AGE)?1:0;if(e!==lfMask[k]){lfMask[k]=e;same=false}}
  if(same){lfAt=time;return}
  lfMaskOk=true;const t0=time,F=lfNext;
  const BIG=1e6,a=LF,b=LF*Math.SQRT2;
  for(let j=0;j<LFH;j++)for(let i=0;i<LFW;i++){
    const k=((j*LF)/CS|0)*GW+((i*LF)/CS|0);
    F[j*LFW+i]=(i===0||j===0||i===LFW-1||j===LFH-1||lfMask[k])?0:BIG}
  for(let j=0;j<LFH;j++){   // two-pass chamfer distance
    for(let i=0;i<LFW;i++){let v=F[j*LFW+i];if(!v)continue;
      if(i>0)v=Math.min(v,F[j*LFW+i-1]+a);if(j>0){v=Math.min(v,F[(j-1)*LFW+i]+a);if(i>0)v=Math.min(v,F[(j-1)*LFW+i-1]+b);if(i<LFW-1)v=Math.min(v,F[(j-1)*LFW+i+1]+b)}
      F[j*LFW+i]=v}
    if((j&15)===15&&performance.now()>fieldDeadline)yield}
  for(let j=LFH-1;j>=0;j--){
    for(let i=LFW-1;i>=0;i--){let v=F[j*LFW+i];if(!v)continue;
      if(i<LFW-1)v=Math.min(v,F[j*LFW+i+1]+a);if(j<LFH-1){v=Math.min(v,F[(j+1)*LFW+i]+a);if(i<LFW-1)v=Math.min(v,F[(j+1)*LFW+i+1]+b);if(i>0)v=Math.min(v,F[(j+1)*LFW+i-1]+b)}
      F[j*LFW+i]=v}
    if((j&15)===0&&performance.now()>fieldDeadline)yield}
  lfNext=lfield;lfield=F;lfAt=t0;   // swap in the finished field
}
function scanScore(pts,px,py,pth,sig=LOC_SIG){const c=Math.cos(pth),s=Math.sin(pth);let sc=0,inl=0;
  for(const p of pts){const x=px+c*p[0]-s*p[1],y=py+s*p[0]+c*p[1],i=x/LF|0,j=y/LF|0;
    if(i<0||j<0||i>=LFW||j>=LFH)continue;const d=lfield[j*LFW+i];if(d<sig){sc+=1-(d/sig)**2;if(d<LOC_SIG)inl++}}
  return [sc,inl]}
// Fraction of scan points that can't be right: beyond the room's walls, or on floor the map has known to be open
// for a while, away from any obstacle.
function contradiction(pts,px,py,pth){const c=Math.cos(pth),s=Math.sin(pth);let n=0;
  for(const p of pts){const x=px+c*p[0]-s*p[1],y=py+s*p[0]+c*p[1],gx=x/CS|0,gy=y/CS|0;
    if(x<-LOC_SIG||y<-LOC_SIG||x>W+LOC_SIG||y>H+LOC_SIG){n++;continue}
    if(gx<0||gy<0||gx>=GW||gy>=GH)continue;const k=gy*GW+gx;
    if(seen[k]&&!smap[k]&&time-seenAt[k]>=LOC_MAP_AGE&&lfield[(y/LF|0)*LFW+(x/LF|0)]>3*LOC_SIG)n++}
  return n/pts.length}
// Lost: try every open, mapped spot in the room at 36 headings with a light scan, refine the 20 best with the full
// scan, and accept only a clear winner (a different spot scoring nearly as well = not sure yet, keep looking).
// The search can be split into slices (gsStep with a time budget) so it never stalls the control loop: on the real
// desk (hardware mode) it does at most GS_BUDGET_MS per control step and carries on next step. In the simulator it
// runs in one go, as it always has. A step returns undefined while unfinished, then the result (or null).
const GS_BUDGET_MS=4;let gsJob=null;
// Also try a fine grid round where it believes it is (+-1 m, +-15 deg), mapped or not: after a slip or in a part of
// the room not mapped yet, the true spot may not be one of the mapped open cells the room-wide grid tries.
const GS_MAX_CONTRA=.12;   // a found spot where more of the scan lands on known-open floor than this is a look-alike
const GS_NEAR_R=50,GS_NEAR_ST=5,GS_NEAR_A=15*Math.PI/180,GS_NEAR_SA=3*Math.PI/180,GS_NEAR_K=5;
const GS_NEAR_N=(2*GS_NEAR_R/GS_NEAR_ST+1)**2*(2*Math.round(GS_NEAR_A/GS_NEAR_SA)+1);
function gsStart(pts){const step=Math.max(1,Math.ceil(pts.length/48));return {pts,P:pts.filter((_,i)=>i%step===0),k:0,top:[],done:[],ri:0,nk:0,near:[],at:{x:T.x,y:T.y,th:T.th}}}
function gsRefine(pts,q){let b={...q,sc:scanScore(pts,q.x,q.y,q.th)};
  const pass=(r,st,ra,sa)=>{const c0=b;for(let a=-ra;a<=ra+1e-9;a+=sa)for(let dx=-r;dx<=r+1e-9;dx+=st)for(let dy=-r;dy<=r+1e-9;dy+=st){
    const sc=scanScore(pts,c0.x+dx,c0.y+dy,c0.th+a);if(sc[0]>b.sc[0])b={x:c0.x+dx,y:c0.y+dy,th:c0.th+a,sc}}};
  pass(8,2,6*Math.PI/180,2*Math.PI/180);pass(1.5,.5,.75*Math.PI/180,.25*Math.PI/180);return b}
function gsStep(budgetMs){const J=gsJob,t0=performance.now(),NT=36,K=20,top=J.top;
  while(J.k<GW*GH){const k=J.k++,gx=k%GW,gy=k/GW|0;
    if(seen[k]&&!smap[k]){const x=(gx+.5)*CS,y=(gy+.5)*CS;
      if(lfield[(y/LF|0)*LFW+(x/LF|0)]>=14)   // the desk's centre can't be that close to a wall
        for(let t=0;t<NT;t++){const th=t*2*Math.PI/NT,sc=scanScore(J.P,x,y,th,15)[0];   // loose score: the grid is 20 cm, 10 deg
          if(top.length<K||sc>top[top.length-1].sc){top.push({x,y,th,sc});top.sort((a,b)=>b.sc-a.sc);if(top.length>K)top.pop()}}}
    if(performance.now()-t0>budgetMs)return undefined}
  const nS=2*GS_NEAR_R/GS_NEAR_ST+1,nA=2*Math.round(GS_NEAR_A/GS_NEAR_SA)+1;
  while(J.nk<GS_NEAR_N){const k=J.nk++,ia=k%nA,ix=(k/nA|0)%nS,iy=k/(nA*nS)|0;
    const x=J.at.x-GS_NEAR_R+ix*GS_NEAR_ST,y=J.at.y-GS_NEAR_R+iy*GS_NEAR_ST,th=J.at.th-GS_NEAR_A+ia*GS_NEAR_SA;
    if(x>0&&y>0&&x<W&&y<H){const sc=scanScore(J.P,x,y,th,15)[0];const nr=J.near;
      if(nr.length<GS_NEAR_K||sc>nr[nr.length-1].sc){nr.push({x,y,th,sc});nr.sort((a,b)=>b.sc-a.sc);if(nr.length>GS_NEAR_K)nr.pop()}}
    if((k&255)===0&&performance.now()-t0>budgetMs)return undefined}
  const cand=top.concat(J.near);
  while(J.ri<cand.length){J.done.push(gsRefine(J.pts,cand[J.ri++]));if(performance.now()-t0>budgetMs)return undefined}
  gsJob=null;
  // Mid-room the 5 m LiDAR sees only part of the map, so look-alike spots happen. Prefer ones near where it
  // last believed it was (a bump moves it a metre or two, not across the room).
  // Look-alike spots along the same wall score alike, but at the wrong ones part of the scan lands on floor the
  // map knows is open, or beyond a wall: that counts heavily against them.
  const pts=J.pts,N=pts.length,done=J.done;
  for(const q of done){q.contra=contradiction(pts,q.x,q.y,q.th);q.rank=q.sc[0]-N*q.contra-N*.1*Math.hypot(q.x-T.x,q.y-T.y)/100}
  done.sort((a,b)=>b.rank-a.rank);
  if(!done.length)return null;
  const b=done[0],rival=done.find(q=>Math.hypot(q.x-b.x,q.y-b.y)>30||Math.abs(ang(q.th,b.th))>.35);
  return {...b,inl:b.sc[1]/N,unique:!rival||rival.rank<.8*b.rank}}
// Lost: try every open, mapped spot in the room at 36 headings with a light scan, refine the 20 best with the full
// scan, and accept only a clear winner (a different spot scoring nearly as well = not sure yet, keep looking).
function globalSearch(pts){gsJob=gsStart(pts);return gsStep(Infinity)}
// What to do with a finished search: accept a clear winner, or stay lost.
function acceptGlobal(g){
  if(!g||g.inl<.6||g.contra>GS_MAX_CONTRA){locCandN=0;return false}
  // A clear winner, or the same very clean winner three searches running. Otherwise stay lost: stopped and
  // asking for help is safe, a confident wrong answer is not.
  locCandN=locCand&&Math.hypot(g.x-locCand.x,g.y-locCand.y)<10&&Math.abs(ang(g.th,locCand.th))<.15?locCandN+1:1;locCand=g;
  if(!((g.unique&&g.inl>=.65)||(locCandN>=3&&g.inl>=.7&&g.contra<=.1)))return false;
  T.x=g.x;T.y=g.y;T.th=g.th;locLost=false;locSuspect=false;locState='locked';locCandN=0;
  setSt(active?'Found my position again: carrying on':'Found my position again','ok');
  return true}
function locStep(dt){
  if(extMap)return false;   // hwPose() / hwLost() say where it is
  if((G===T&&!HWIN)||!locOn()){locState='off';locLost=false;locSuspect=false;return false}
  if(jolt){jolt=false;locSuspect=true;locT=.2}   // felt a shove: stop mapping and check the position right now
  if(!locLost)gsJob=null;
  if(fieldG)fieldSlice();   // a field rebuild in progress (real desk) carries on every step
  if(gsJob){const g=gsStep(GS_BUDGET_MS);return g===undefined?false:acceptGlobal(g)}   // a sliced search carries on every step
  if((locT+=dt)<.2)return false;locT=0;
  if(time-lfAt>1){if(!HWIN)buildField();else if(!fieldG){fieldG=fieldJob();fieldSlice()}}
  if(locLost){
    locLostT+=.2;
    if(locLostT>=10&&locLostT<10.2)batAlert('Lost: I can\'t work out where I am. Push me back near the dock, or Forget map and Learn the room.');
    if((locGlobalT+=.2)<1)return false;locGlobalT=0;
    const c=Math.cos(T.th),s=Math.sin(T.th),pts=[];
    for(const h of hits){if(h.type==='person'||h.type==='user'||h.type==='upper')continue;const dx=h.x-T.x,dy=h.y-T.y;pts.push([c*dx+s*dy,-s*dx+c*dy])}
    if(pts.length<20)return false;
    if(HWIN){gsJob=gsStart(pts);const g=gsStep(GS_BUDGET_MS);return g===undefined?false:acceptGlobal(g)}   // real desk: sliced
    return acceptGlobal(globalSearch(pts));
  }
  const c=Math.cos(T.th),s=Math.sin(T.th),all=[];
  for(const h of hits){if(h.type==='person'||h.type==='user'||h.type==='upper')continue;   // people are tracked separately, not matched to the map; desk-top-height points aren't the floor map
    const dx=h.x-T.x,dy=h.y-T.y;all.push([c*dx+s*dy,-s*dx+c*dy])}   // scan in the desk's own frame
  const step=Math.max(1,Math.ceil(all.length/120)),pts=all.filter((_,i)=>i%step===0);
  if(pts.length<20){locState='weak';return false}
  locSuspect=contradiction(pts,T.x,T.y,T.th)>.15;   // pause map updates until this is sorted out
  // Every candidate pays for how far it moves the belief. Along a bare wall, sliding sideways scores almost the
  // same, and without this cost the search wanders to the edge of its window every time (the corridor problem).
  let costK=locSuspect?.02:1;   // just shoved: the jump is real, the cost only breaks ties
  const N=pts.length,cost=(dx,dy,dth)=>costK*N*.04*((dx*dx+dy*dy)/16+(dth*180/Math.PI)**2/4);
  const here=scanScore(pts,T.x,T.y,T.th);
  let best=here,bestE=here[0],bx=T.x,by=T.y,bt=T.th;
  const search=(cx,cy,ct,r,st,ra,sa)=>{for(let dt2=-ra;dt2<=ra+1e-9;dt2+=sa)for(let dx=-r;dx<=r+1e-9;dx+=st)for(let dy=-r;dy<=r+1e-9;dy+=st){
    const x=cx+dx,y=cy+dy,th=ct+dt2,sc=scanScore(pts,x,y,th),e=sc[0]-cost(x-T.x,y-T.y,th-T.th);
    if(e>bestE){best=sc;bestE=e;bx=x;by=y;bt=th}}};
  search(T.x,T.y,T.th,8,2,4*Math.PI/180,Math.PI/180);costK=1;
  let wide=false;
  if(best[1]/N<.5||locSuspect){   // lost the match (a bump, a hard slip, a big heading error): search much wider, more cheaply
    wide=true;costK=locSuspect?.02:.25;search(T.x,T.y,T.th,30,4,12*Math.PI/180,2*Math.PI/180);costK=1}   // after a shove the cost only breaks ties: the jump is real
  search(bx,by,bt,1.5,.5,.75*Math.PI/180,.25*Math.PI/180);
  locInliers=best[1]/N;
  const contraBest=contradiction(pts,bx,by,bt);
  if(locInliers<(wide?.6:.5)||contraBest>.3){
    // Weak can mean "this part of the room isn't mapped yet" (fine, keep exploring) or "the scan disagrees
    // with the map" (it's lost). Lost = many points land where the map has long known there is open floor.
    locState='weak';
    // Lost only if where it believes it is ALSO disagrees with the map: in a half-mapped spot the wide search can
    // pick a look-alike that contradicts the map while the belief itself is fine (keep it, stay weak).
    const contraHere=(bx===T.x&&by===T.y&&bt===T.th)?contraBest:contradiction(pts,T.x,T.y,T.th);
    if(contraBest>.15&&contraHere>.15){locLost=true;locState='lost';locGlobalT=1;locLostT=0;locCandN=0;
      setSt('Lost: the LiDAR no longer matches the map. Stopped, searching the whole room','bad')}
    // Weak but not contradicted (mid-room, only far walls in view): still take a SMALL nudge if it clearly fits
    // better, so the position doesn't drift for metres between good views. Big jumps still need a strong match.
    else if(locInliers>=.3&&contraBest<.05&&Math.hypot(bx-T.x,by-T.y)<=4&&Math.abs(bt-T.th)<=2*Math.PI/180&&bestE-here[0]>=N*.02){
      T.x+=.3*(bx-T.x);T.y+=.3*(by-T.y);T.th+=.3*(bt-T.th);return true}
    return false}
  locState=locInliers>=.7?'locked':'weak';
  if(bestE-here[0]<N*.01)return false;              // not clearly better than where it thinks it is
  T.x+=.5*(bx-T.x);T.y+=.5*(by-T.y);T.th+=.5*(bt-T.th);
  return true;
}
function posErr(){return G&&G!==T?{d:Math.hypot(G.x-T.x,G.y-T.y),th:Math.abs(ang(G.th,T.th))}:{d:0,th:0}}

function scan(){
  if(HWIN){hwScanToHits();return}
  hits=[]; peopleInPathCount=0; clrRays=[];
  const R=260;
  // Rays leave the REAL desk (G) and hit the real room; the points are then placed relative to where the desk
  // BELIEVES it is (T), which is all a real robot can do. With drift off G is T and nothing is converted.
  const c0=Math.cos(G.th), s0=Math.sin(G.th), conv=G!==T, rth=T.th-G.th, cr=Math.cos(rth), sr=Math.sin(rth);
  const toB=(x,y)=>{const dx=x-G.x,dy=y-G.y;return[T.x+cr*dx-sr*dy,T.y+sr*dx+cr*dy]};
  const seesP=lidarSees(0,1.7);
  // Only objects this sensor can see and that are within range: in a big floor most of the building is far away.
  const nearR=rects.filter(r=>lidarSees(objZ0(r),objZ1(r))&&Math.max(r.x-G.x,G.x-r.x-r.w,r.y-G.y,G.y-r.y-r.h)<R+HW+HH),
    nearC=circs.filter(q=>lidarSees(objZ0(q),objZ1(q))&&Math.hypot(q.x-G.x,q.y-G.y)<R+HW+HH+q.r),
    nearP=seesP?people.filter(p=>Math.hypot(p.x-G.x,p.y-G.y)<R+HW+HH+p.r):[];
  for(const L of LIDARS){
    const oxw=G.x+c0*L[0]-s0*L[1];
    const oyw=G.y+s0*L[0]+c0*L[1];
    for(let i=0;i<LIDAR_RAYS;i++){
      const aw=G.th+i/LIDAR_RAYS*6.2832;
      const c=Math.cos(aw), s=Math.sin(aw);
      const al=aw-G.th;
      const tExit=rayExitBox(L[0],L[1],Math.cos(al),Math.sin(al),HW,HH);
      const d0=Math.max(tExit+2,3);          // rays start outside the desk's own body
      let best=1e9,info=null;
      const consider=(sp,inf)=>{ if(!sp||sp[1]<d0)return; const t=Math.max(sp[0],d0); if(t<best){best=t;info=inf} };
      for(const r of nearR)consider(spanRect(oxw,oyw,c,s,r),{type:'rect'});
      for(const q of nearC)consider(spanCircle(oxw,oyw,c,s,q.x,q.y,q.r),{type:'circ'});
      if(seesP){for(const p of nearP)consider(spanCircle(oxw,oyw,c,s,p.x,p.y,p.r),{type:'person',person:p});
      consider(spanCircle(oxw,oyw,c,s,user.x,user.y,user.r),{type:'user'})}
      const tw=rayExitBox(oxw,oyw,c,s,W,H,0,0);   // map border
      if(tw>=d0&&tw<best){best=tw+0.5;info={type:'wall'}}
      let ob=oxw,oyb=oyw,cb=c,sb=s,ab=aw;
      if(conv){[ob,oyb]=toB(oxw,oyw);cb=c*cr-s*sr;sb=c*sr+s*cr;ab=aw+rth}
      clrRays.push([ob,oyb,cb,sb,d0,(info&&best<R)?best-12:R]);   // free space up to just before the hit
      if(!info||best>=R)continue;
      const d=conv?Math.max(d0,best+gauss()*.5):best,x=ob+cb*d,y=oyb+sb*d;   // ~1 cm range noise with sensor realism on
      const isPerson=info.type==='person';
      const settled=isPerson&&info.person.settled;
      hits.push({a:ab,d,hit:true,x,y,ox:ob,oy:oyb,dyn:isPerson&&!settled,settledPerson:settled,type:info.type});
      const gx=x/CS|0, gy=y/CS|0;
      if(gx>=0&&gx<GW&&gy>=0&&gy<GH){
        const k=gy*GW+gx;
        if(time-last[k]>.4) since[k]=time;
        last[k]=time;
      }
    }
  }
}

function astar(blk,s,g){const N=GW*GH,G=new Float32Array(N).fill(1e9),P=new Int32Array(N).fill(-1),C=new Uint8Array(N),Hp=[];
const hf=i=>{const dx=Math.abs(i%GW-g%GW),dy=Math.abs((i/GW|0)-(g/GW|0));return Math.max(dx,dy)+0.414*Math.min(dx,dy)};
const push=(f,i)=>{Hp.push([f,i]);let k=Hp.length-1;while(k>0){const p=(k-1)>>1;if(Hp[p][0]<=Hp[k][0])break;[Hp[p],Hp[k]]=[Hp[k],Hp[p]];k=p}};
const pop=()=>{const t=Hp[0],l=Hp.pop();if(Hp.length){Hp[0]=l;let k=0;for(;;){const a=2*k+1,b=a+1;let m=k;if(a<Hp.length&&Hp[a][0]<Hp[m][0])m=a;if(b<Hp.length&&Hp[b][0]<Hp[m][0])m=b;if(m===k)break;[Hp[m],Hp[k]]=[Hp[k],Hp[m]];k=m}}return t};
G[s]=0;push(hf(s),s);
while(Hp.length){const i=pop()[1];if(C[i])continue;C[i]=1;if(i===g)break;const x=i%GW,y=i/GW|0;
for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){if(!dx&&!dy)continue;const nx=x+dx,ny=y+dy;if(nx<0||ny<0||nx>=GW||ny>=GH)continue;
const j=ny*GW+nx;if(blk[j]||C[j])continue;if(dx&&dy&&(blk[y*GW+nx]||blk[ny*GW+x]))continue;
const ng=G[i]+(dx&&dy?1.414:1);if(ng<G[j]){G[j]=ng;P[j]=i;push(ng+hf(j),j)}}}
if(!C[g])return null;const out=[];for(let i=g;i!==-1;i=P[i])out.push({x:(i%GW+.5)*CS,y:((i/GW|0)+.5)*CS});return out.reverse()}

// ===== Orientation-aware planning =====
// State = (cell, orientation). The desk is a 2*HW x 2*HH rectangle, so what fits through a gap depends on
// which way it faces. Orientation k means the long axis points at k*22.5 deg (the desk is symmetric, so mod 180).
// Each orientation gets its own blocked grid: every obstacle cell is grown by the real rotated footprint
// (plus a margin). A* then moves in 8 directions and can also rotate in place +-22.5 deg wherever both
// orientations are free, so it inserts a turn exactly where there is room for one.
const NKF=8, NK=16, DK=Math.PI/NKF, ALIGN_PEN=0.25, ROT_COST=1.0, ROT_MOVE=0.5, MG_STRICT=7, MG_TIGHT=4;
const DIRS=[[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1],[1,-1]];
const STEPC=[];for(let k=0;k<NK;k++)STEPC.push(DIRS.map(([dx,dy])=>Math.hypot(dx,dy)*(1+ALIGN_PEN*Math.abs(Math.sin(Math.atan2(dy,dx)-k*DK)))));
// The depth camera looks out of one long side only (where you sit, th + 90 deg). With one fitted, going any other way costs more, so the
// desk turns to look where it drives when there is room. 0 = no camera: every way costs the same.
let camLead=0;
function hwCamLead(pen){camLead=pen;for(let k=0;k<NK;k++)STEPC[k]=DIRS.map(([dx,dy])=>{const a=Math.atan2(dy,dx)-k*DK;return Math.hypot(dx,dy)*(1+ALIGN_PEN*Math.abs(Math.sin(a))+pen*(1-Math.sin(a))/2)})}
function makeKernels(mg){
  const out=[];
  for(let k=0;k<NKF;k++){
    const c=Math.cos(k*DK),s=Math.sin(k*DK),ac=Math.abs(c),as=Math.abs(s),hc=CS/2;
    const ex=(HW+mg)*ac+(HH+mg)*as+hc, ey=(HW+mg)*as+(HH+mg)*ac+hc;
    const hu=HW+mg+hc*(ac+as), hv=HH+mg+hc*(ac+as), R=Math.ceil(Math.max(ex,ey)/CS)+1, list=[];
    for(let b=-R;b<=R;b++)for(let a=-R;a<=R;a++){
      const dx=a*CS,dy=b*CS;
      if(Math.abs(dx)>ex||Math.abs(dy)>ey)continue;
      if(Math.abs(dx*c+dy*s)>hu||Math.abs(-dx*s+dy*c)>hv)continue;
      list.push([a,b]);
    }
    out.push(list);
  }
  return out;
}
const KERN_STRICT=makeKernels(MG_STRICT), KERN_TIGHT=makeKernels(MG_TIGHT);
function angleNear(thPlan,thCur){return thPlan+Math.round((thCur-thPlan)/(2*Math.PI))*2*Math.PI}   // full turn: the side that faces you matters

// ===== Keep-out zones, battery return planning, trip log =====
const M_PER_PX=0.02;   // same scale as the bridge and the Pi runtime
// Keep-out zones: rectangles the user marks ("desk here", "don't touch this wall"). The planner treats them as solid,
// so routes keep the desk's footprint plus its margin away. The safety supervisor only reacts to what the lidar sees.
let zones=[];const MAX_ZONES=20;
function zonesKey(){return 'summonZones:'+sceneKey}
function setZonesM(list){
  if(!Array.isArray(list))return false;
  const out=[];
  for(const z of list.slice(0,MAX_ZONES)){
    const x=+z.x/M_PER_PX,y=+z.y/M_PER_PX,w=+z.w/M_PER_PX,h=+z.h/M_PER_PX;
    if(![x,y,w,h].every(Number.isFinite)||w<5||h<5)continue;
    const x0=Math.max(0,x),y0=Math.max(0,y),x1=Math.min(W,x+w),y1=Math.min(H,y+h);if(x1-x0<5||y1-y0<5)continue;
    out.push({id:String(z.id||('z'+out.length+'-'+Date.now())).slice(0,40),name:String(z.name||'Keep out').slice(0,24),x:x0,y:y0,w:x1-x0,h:y1-y0});
  }
  zones=out;rp=0;homeDistAt=-99;try{localStorage.setItem(zonesKey(),JSON.stringify(zonesJSON()))}catch(e){}
  return true;
}
function zonesJSON(){return zones.map(z=>({id:z.id,name:z.name,x:+(z.x*M_PER_PX).toFixed(2),y:+(z.y*M_PER_PX).toFixed(2),w:+(z.w*M_PER_PX).toFixed(2),h:+(z.h*M_PER_PX).toFixed(2)}))}
function loadZones(){try{const raw=localStorage.getItem(zonesKey());zones=[];if(raw)setZonesM(JSON.parse(raw))}catch(e){zones=[]}}
function markZones(occ){for(const z of zones){const x0=Math.max(0,Math.floor(z.x/CS)),x1=Math.min(GW-1,Math.ceil((z.x+z.w)/CS)-1),y0=Math.max(0,Math.floor(z.y/CS)),y1=Math.min(GH-1,Math.ceil((z.y+z.h)/CS)-1);
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++)occ[y*GW+x]=1}}

// Battery planning: the desk must always be able to get back to the charger. Drain while driving at cruise is about
// BAT_PER_PX %/px (batStep: .03 + .35*v/VMAX %/s); BAT_DETOUR covers detours, recoveries and waiting for people.
// A summon is refused unless (here -> you) + (you -> charger) + BAT_RESERVE fits; during a trip the desk turns back on
// its own as soon as (here -> charger) + BAT_RESERVE no longer fits.
const BAT_PER_PX=0.0105,BAT_DETOUR=1.4,BAT_RESERVE=8;
let homeDist=null,homeDistAt=-99,batCheckAt=-99,alertText='';
const DIST_DILATE=[];for(let a=-2;a<=2;a++)for(let b=-2;b<=2;b++)if(a*a+b*b<=4)DIST_DILATE.push([a,b]);
let homeDistG=null;   // real desk: a rebuild in progress, a few ms per control step (it takes 25 ms in one go on the office floor)
function computeHomeDist(){const g=homeDistJob(Infinity);while(!g.next().done);}
function* homeDistJob(budgetMs){   // Dijkstra over free cells (obstacles grown ~ by the desk's half-width) from the dock
  const occ=buildOccupancy(),blk=new Uint8Array(GW*GH);
  for(let i=0;i<GW*GH;i++)if(occ[i]){const cx=i%GW,cy=i/GW|0;for(const[a,b]of DIST_DILATE){const x=cx+a,y=cy+b;if(x>=0&&x<GW&&y>=0&&y<GH)blk[y*GW+x]=1}}
  const D=new Float64Array(GW*GH).fill(Infinity),hx=Math.min(GW-1,HOME.x/CS|0),hy=Math.min(GH-1,HOME.y/CS|0),h0=hy*GW+hx;blk[h0]=0;D[h0]=0;
  const Q=[[0,h0]],push=(d,i)=>{Q.push([d,i]);let k=Q.length-1;while(k>0){const p=(k-1)>>1;if(Q[p][0]<=Q[k][0])break;[Q[p],Q[k]]=[Q[k],Q[p]];k=p}},
    pop=()=>{const t=Q[0],l=Q.pop();if(Q.length){Q[0]=l;let k=0;for(;;){const a=2*k+1,b=a+1;let m=k;if(a<Q.length&&Q[a][0]<Q[m][0])m=a;if(b<Q.length&&Q[b][0]<Q[m][0])m=b;if(m===k)break;[Q[m],Q[k]]=[Q[k],Q[m]];k=m}}return t};
  let tj=performance.now(),nj=0;
  while(Q.length){if((++nj&255)===0&&performance.now()-tj>budgetMs){yield;tj=performance.now()}
    const[d,i]=pop();if(d>D[i])continue;const x=i%GW,y=i/GW|0;
    for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){if(!dx&&!dy)continue;const nx=x+dx,ny=y+dy;if(nx<0||ny<0||nx>=GW||ny>=GH)continue;const j=ny*GW+nx;if(blk[j])continue;
      const nd=d+(dx&&dy?1.414:1)*CS;if(nd<D[j]){D[j]=nd;push(nd,j)}}}
  homeDist=D;homeDistAt=time;
}
function pxToHome(x,y){if(!homeDist)computeHomeDist();const cx=Math.max(0,Math.min(GW-1,x/CS|0)),cy=Math.max(0,Math.min(GH-1,y/CS|0)),d=homeDist[cy*GW+cx];
  return Number.isFinite(d)?d:1.6*Math.hypot(x-HOME.x,y-HOME.y)}   // a cell we can't route from yet (e.g. inside a fresh obstacle): be pessimistic
function batteryNeedHome(x,y){return pxToHome(x,y)*BAT_PER_PX*BAT_DETOUR}
function batteryNeedTrip(ux,uy){return 1.4*Math.hypot(ux-T.x,uy-T.y)*BAT_PER_PX*BAT_DETOUR+batteryNeedHome(ux,uy)}
function batAlert(text){alertText=text;alertT=10}
// Hardware reported a jammed module (robot/pi/motion_guard.js): end the trip, stop, tell the user. No auto-resume.
// A safety stop from the real desk's own checks (jammed wheel, bump, someone at the desk...): ends the trip as `outcome`.
function jamStop(text,outcome){if(active){active=false;path=[];endTrip(outcome||'jam')}parkTh=null;T.vx=T.vy=T.w=0;manualDrive={...manualDrive,x:0,y:0,turn:0};setSt(text,'bad');batAlert(text)}

// Trip log: one record per summon / return / tour, ended with how it finished. Kept small; the app keeps the history.
let trip=null,trips=[],tripSeq=0;
function startTrip(kind){if(trip)endTrip('replaced');progReset();trip={id:Date.now().toString(36)+'-'+(++tripSeq),kind,start:time,startedAt:Date.now(),dist:0,lx:T.x,ly:T.y,holds0:safetyHolds,bat0:bat.r}}
function endTrip(outcome){if(!trip)return;
  // A trip that went nowhere (already at the dock, stopped at once) isn't worth a history entry, unless it ended badly.
  if(trip.dist*M_PER_PX<0.05&&time-trip.start<2&&outcome!=='e-stop'&&outcome!=='cord'&&outcome!=='jam'&&outcome!=='hardware'){trip=null;return}
  trips.unshift({id:trip.id,kind:trip.kind,...(trip.place?{place:trip.place}:{}),outcome,started_at:trip.startedAt,duration_s:+(time-trip.start).toFixed(1),
  distance_m:+(trip.dist*M_PER_PX).toFixed(2),safety_holds:safetyHolds-trip.holds0,battery_used_pct:+Math.max(0,trip.bat0-bat.r).toFixed(1)});trips=trips.slice(0,10);trip=null}
function clearUnseen(){unseen=[];unseenHits=[];rp=0}
function unseenJSON(){const s=new Set();for(const u of unseen)s.add((u.y/CS|0)*GW+(u.x/CS|0));return [...s].map(k=>[+((k%GW+.5)*CS*M_PER_PX).toFixed(2),+(((k/GW|0)+.5)*CS*M_PER_PX).toFixed(2)])}
// Extra state for the phone app; every state producer (simulator page, bridge, Pi runtime) adds this.
function extraStateJSON(){const need=batteryNeedHome(T.x,T.y),tripNeed=batteryNeedTrip(user.x,user.y);
  return {zones:zonesJSON(),...(unseen.length?{unseen:unseenJSON()}:{}),battery_plan:{need_home_pct:+need.toFixed(1),need_trip_pct:+tripNeed.toFixed(1),reserve_pct:BAT_RESERVE,can_summon:bat.r>=tripNeed+BAT_RESERVE},
    alert_text:alertT>0?alertText:'',hardware:{ok:!hwFault,problem:hwFault},localization:{drift:driftMode(),lidar:lidar3D()?'3d':'2d',lidar_height_m:lidar3D()?null:lidarH(),state:(G===T&&!HWIN)?'exact':locState,lost:locLost,sim_error_m:HWIN?null:+(posErr().d*M_PER_PX).toFixed(3),source:HWIN?'hardware':'simulator'},trips:trips.slice(0,10),trip:trip?{id:trip.id,kind:trip.kind,distance_m:+(trip.dist*M_PER_PX).toFixed(2),duration_s:+(time-trip.start).toFixed(1)}:null}}

function buildOccupancy(){
  const occ=new Uint8Array(GW*GH);
  for(let i=0;i<GW*GH;i++)if((time-last[i]<1.2&&last[i]-since[i]>=1)||smap[i]>0)occ[i]=1;
  // Moving people are waited for, not routed around: drop only THEIR own cells (not the furniture next to them).
  for(const p of people){
    if(p.settled||(time<patientUntil&&Math.hypot(p.x-T.x,p.y-T.y)<150))continue;
    const cx=p.x/CS|0,cy=p.y/CS|0,rr=p.r+3,r=Math.ceil(rr/CS);
    for(let dy=-r;dy<=r;dy++)for(let dx=-r;dx<=r;dx++){
      if(Math.hypot(dx*CS,dy*CS)>rr)continue;const x=cx+dx,y=cy+dy;
      if(x>=0&&x<GW&&y>=0&&y<GH)occ[y*GW+x]=0;
    }
  }
  // Settled people are obstacles, with a comfort margin.
  for(const p of people){
    if(!(p.settled||(time<patientUntil&&Math.hypot(p.x-T.x,p.y-T.y)<150)))continue;
    const cx=p.x/CS|0,cy=p.y/CS|0,rr=p.r+8,r=Math.ceil(rr/CS);
    for(let dy=-r;dy<=r;dy++)for(let dx=-r;dx<=r;dx++){
      if(Math.hypot(dx*CS,dy*CS)>rr)continue;const x=cx+dx,y=cy+dy;
      if(x>=0&&x<GW&&y>=0&&y<GH)occ[y*GW+x]=1;
    }
  }
  markZones(occ);
  for(const u of lowThings){const x=u.x/CS|0,y=u.y/CS|0;if(x>=0&&y>=0&&x<GW&&y<GH)occ[y*GW+x]=1}
  if(unseen.length){if(unseen[0].until<time)unseen=unseen.filter(u=>u.until>=time);for(const u of unseen){const x=u.x/CS|0,y=u.y/CS|0;if(x>=0&&y>=0&&x<GW&&y<GH)occ[y*GW+x]=1}}
  if(barOnly.length!==GW*GH)barOnly=new Uint8Array(GW*GH);for(const k of barCells){barOnly[k]=occ[k]?0:1;occ[k]=1}
  return occ;
}
// Growing obstacles by the desk's footprint (2026-12-11, Pi timing): instead of stamping every obstacle cell's kernel
// again on every replan (over half of the planner's time on the Pi), a dilator keeps, for each cell, how many obstacle
// cells reach it, and on each call only adds or removes the kernels of cells that changed since the last call. Same
// grids as stamping from scratch (buildBlockedFull / buildRoomyFull below, checked in tests/pi/test_planner_grids.js).
function makeDilator(kernLists){
  const NC=GW*GH,L=kernLists.length,cnt=kernLists.map(()=>new Uint16Array(NC)),prev=new Uint8Array(NC);
  const flat=kernLists.map(k=>{const f=new Int16Array(k.length*2);k.forEach(([a,b],i)=>{f[2*i]=a;f[2*i+1]=b});return f});
  function stamp(i,d){const cx=i%GW,cy=i/GW|0;for(let k=0;k<L;k++){const c=cnt[k],f=flat[k];
    for(let q=0;q<f.length;q+=2){const x=cx+f[q],y=cy+f[q+1];if(x>=0&&x<GW&&y>=0&&y<GH)c[y*GW+x]+=d}}}
  return function(occ){
    for(let i=0;i<NC;i++){const o=occ[i]?1:0;if(o!==prev[i]){stamp(i,o?1:-1);prev[i]=o}}
    return cnt.map(c=>{const B=new Uint8Array(NC);for(let j=0;j<NC;j++)if(c[j])B[j]=1;return B});
  };
}
const DILATORS=new Map();   // kernel set -> its dilator (one per margin / roomy radius)
function dilate(occ,kernLists){let d=DILATORS.get(kernLists);if(!d){d=makeDilator(kernLists);DILATORS.set(kernLists,d)}return d(occ)}
function buildBlocked(occ,kern,mg,clearStart=true){
  const B=dilate(occ,kern);
  return blockedEdges(B,mg,clearStart);
}
function buildBlockedFull(occ,kern,mg,clearStart=true){   // the original: stamp every obstacle cell (kept as the reference for the test)
  const NC=GW*GH,B=[];for(let k=0;k<NKF;k++)B.push(new Uint8Array(NC));
  for(let i=0;i<NC;i++){
    if(!occ[i])continue;const cx=i%GW,cy=i/GW|0;
    for(let k=0;k<NKF;k++){const bk=B[k];for(const[a,b]of kern[k]){const x=cx+a,y=cy+b;if(x>=0&&x<GW&&y>=0&&y<GH)bk[y*GW+x]=1}}
  }
  return blockedEdges(B,mg,clearStart);
}
function blockedEdges(B,mg,clearStart=true){
  for(let k=0;k<NKF;k++){
    const ac=Math.abs(Math.cos(k*DK)),as=Math.abs(Math.sin(k*DK)),ex=HW*ac+HH*as+mg,ey=HW*as+HH*ac+mg;
    for(let y=0;y<GH;y++)for(let x=0;x<GW;x++){const px=(x+.5)*CS,py=(y+.5)*CS;if(px<ex||px>W-ex||py<ey||py>H-ey)B[k][y*GW+x]=1}
  }
  if(!clearStart)return B;
  const sx=T.x/CS|0,sy=T.y/CS|0;
  for(let k=0;k<NKF;k++)for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++){const x=sx+a,y=sy+b;if(x>=0&&x<GW&&y>=0&&y<GH)B[k][y*GW+x]=0}
  return B;
}
const _NS=GW*GH*NK,_G=new Float32Array(_NS),_P=new Int32Array(_NS),_Cl=new Uint8Array(_NS),_HF=new Float32Array(_NS*10),_HI=new Int32Array(_NS*10);
const HW_W=1.5, SECTOR_PEN=45, MAX_POPS=64000;   // heuristic weight, cost of NOT parking above/below you, search cap
// The search is split into start / run (until done or a deadline) / result, so on the real desk it can be spread over
// several control steps (see planJob). planOri = all three at once, as before.
function planOri(B,Bt,S=T){const j=planOriStart(B,Bt,S);planOriRun(j,Infinity);return planOriResult(j)}
// With short walls (hwBarriers) the way round can be long, and a straight-line guess wastes the search cap on the wrong side
// of them. So: how far every cell really is from the parking spots, over cells where the desk fits at SOME angle.
// 1e9 = no way there at all, known at once.
let noWay=false;
function wayRound(Bt,ring,hfa){
  const NC=GW*GH,D=new Int32Array(NC).fill(1e9),open=new Uint8Array(NC),Q=[[]];
  for(let k=0;k<NKF;k++)for(let c=0;c<NC;c++)if(!Bt[k][c])open[c]=1;
  for(let c=0;c<NC;c++)if(ring[c]&&open[c]){D[c]=0;Q[0].push(c)}
  for(let q=0;q<Q.length;q++){const L=Q[q];if(L)for(const c of L){if(D[c]!==q)continue;const x=c%GW,y=c/GW|0;
    for(let d=0;d<8;d++){const dx=DIRS[d][0],dy=DIRS[d][1],nx=x+dx,ny=y+dy;if(nx<0||ny<0||nx>=GW||ny>=GH)continue;const n=ny*GW+nx,v=q+(dx&&dy?7:5);if(rampRisk&&!rampOk(c,n,dx,dy))continue;if(open[n]&&v<D[n]){D[n]=v;(Q[v]||(Q[v]=[])).push(n)}}}}
  for(let c=0;c<NC;c++)hfa[c]=D[c]>=1e9?1e9:HW_W*D[c]/5;
}
function planOriStart(B,Bt,S){
  const NC=GW*GH,G=_G;G.fill(1e9);_P.fill(-1);_Cl.fill(0);
  const goHome=mode==='home'||mode==='tour'||mode==='place',dd=dest(),gx=dd.x,gy=dd.y;
  // goal = (cell, orientation). Near you: a ring cell AND the parking orientation for that cell, so the turn to face
  // you is planned (and footprint-checked) on the way in. Cells directly above/below you (table horizontal) are free;
  // other ring cells carry a penalty, so the desk takes them only when the horizontal spots mean a big detour.
  const ring=new Uint8Array(NC),kPk=new Int8Array(NC).fill(-1),gpen=new Float32Array(NC),hfa=new Float32Array(NC);
  for(let c=0;c<NC;c++)hfa[c]=HW_W*Math.max(0,(Math.hypot((c%GW+.5)*CS-gx,((c/GW|0)+.5)*CS-gy)-(goHome?0:76))/CS);
  if(goHome){const hc=(Math.max(0,Math.min(GH-1,gy/CS|0)))*GW+(Math.max(0,Math.min(GW-1,gx/CS|0)));ring[hc]=1;kPk[hc]=mode==='tour'||(mode==='place'&&placeT.th===null)?-2:mode==='place'?((Math.round(placeT.th/DK)%NK)+NK)%NK:0}
  else for(let c=0;c<NC;c++){
    const cx=(c%GW+.5)*CS,cy=((c/GW|0)+.5)*CS,d=Math.hypot(cx-user.x,cy-user.y);
    if(Math.abs(d-70)<6){
      ring[c]=1;gpen[c]=Math.abs(cx-user.x)<.7*Math.abs(cy-user.y)?0:SECTOR_PEN;
      const u=Math.atan2(user.y-cy,user.x-cx),thP=u-Math.PI/2,thH=Math.sin(u)>0?0:Math.PI,t=Math.abs(ang(thP,thH))<=.65?thH:thP;
      kPk[c]=((Math.round(t/DK)%NK)+NK)%NK;
    }
  }
  let sx=Math.max(0,Math.min(GW-1,S.x/CS|0)),sy=Math.max(0,Math.min(GH-1,S.y/CS|0));
  const k0=((Math.round(S.th/DK)%NK)+NK)%NK;
  if(rampRisk&&!goHome)for(let c=0;c<NC;c++)if(rampT[c])ring[c]=0;   // never park on a ramp
  if(barCells.length){wayRound(Bt,ring,hfa);[sx,sy]=rampLane(sx,sy,S,hfa);noWay=hfa[sy*GW+sx]>=1e9;if(noWay)return {B,Bt,ring,kPk,gpen,hfa,hn:0,goalS:-1,pops:0,bestS:-1,bestC:1e18,done:true}}
  const s0=k0*NC+sy*GW+sx;G[s0]=0;_HF[0]=hfa[s0%NC];_HI[0]=s0;
  return {B,Bt,ring,kPk,gpen,hfa,hn:1,goalS:-1,pops:0,bestS:-1,bestC:1e18,done:false};
}
// Runs the search until it is finished (true) or performance.now() passes `deadline` (false: call again to carry on).
function planOriRun(j,deadline){
  if(j.done)return true;
  const NC=GW*GH,G=_G,P=_P,Cl=_Cl,B=j.B,Bt=j.Bt,ring=j.ring,kPk=j.kPk,gpen=j.gpen,hfa=j.hfa;
  let hn=j.hn,goalS=j.goalS,pops=j.pops,bestS=j.bestS,bestC=j.bestC,n=0;
  const push=(f,i)=>{let k=hn++;while(k>0){const p=(k-1)>>1;if(_HF[p]<=f)break;_HF[k]=_HF[p];_HI[k]=_HI[p];k=p}_HF[k]=f;_HI[k]=i};
  const pop=()=>{const ri=_HI[0],lf=_HF[--hn],li=_HI[hn];if(hn>0){let k=0;for(;;){const a=2*k+1;if(a>=hn)break;let m=a;if(a+1<hn&&_HF[a+1]<_HF[a])m=a+1;if(_HF[m]>=lf)break;_HF[k]=_HF[m];_HI[k]=_HI[m];k=m}_HF[k]=lf;_HI[k]=li}return ri};
  let done=true;
  while(hn>0){
    if((++n&255)===0&&performance.now()>deadline){done=false;break}
    const e=pop();
    if(e<0){goalS=-e-1;break}                       // a goal entry reached the top: it is the cheapest total
    const s=e;if(Cl[s])continue;Cl[s]=1;
    if(++pops>MAX_POPS)break;
    const c=s%NC,k=(s/NC)|0;
    if(ring[c]&&(kPk[c]===-2||k===kPk[c])){const tc=G[s]+gpen[c];if(tc<bestC){bestC=tc;bestS=s}push(tc,-(s+1));continue}
    const x=c%GW,y=c/GW|0,bk=B[k&7];
    for(let d=0;d<8;d++){
      const dx=DIRS[d][0],dy=DIRS[d][1],nx=x+dx,ny=y+dy;
      if(nx<0||ny<0||nx>=GW||ny>=GH)continue;
      const nc=ny*GW+nx;if(hfa[nc]>=1e9)continue;const rz=rampRisk&&(rampZ[c]|rampZ[nc]);if(rz&&!rampOk(c,nc,dx,dy))continue;
      for(let dk=-1;dk<=1;dk++){
        const nk=(k+dk+NK)%NK,gn=ring[nc]===1&&(kPk[nc]===-2||nk===kPk[nc])&&!Bt[nk&7][nc];   // the final parking spot may be tighter than a travel lane
        const bn=gn?Bt[nk&7]:B[nk&7],bo=gn?Bt[k&7]:bk;
        if(bn[nc]||(dk&&rampRisk&&(rampT[c]|rampT[nc]))||(rz&&(dk||(!rampZ[c]&&(k&3)))))continue;   // onto a ramp only square to it, so both wheels of a side climb together
        if(dk!==0&&(ROOMY[c]||ROOMY[nc]))continue;   // moving turns only where there's lots of room (see buildRoomy)
        if(dk!==0&&(bo[nc]||bn[c]))continue;     // turning while moving: the mixed old/new footprints must be free too
        if(dx&&dy&&(bn[y*GW+nx]||bn[ny*GW+x]||bo[y*GW+nx]||bo[ny*GW+x]))continue;
        const ns=nk*NC+nc;if(Cl[ns])continue;
        const ng=G[s]+STEPC[nk][d]+(dk?ROT_MOVE:0)+RISK[nc];
        if(ng<G[ns]){G[ns]=ng;P[ns]=s;push(ng+hfa[nc],ns)}
      }
    }
    for(const dk of[1,NK-1]){   // pure in-place turn: only when no combined move gets there
      const nk=(k+dk)%NK;if(B[nk&7][c]||ROTOK[c]||(rampRisk&&rampT[c]))continue;   // in-place turns only where it could turn to ANY angle with margin (no exception for the start cell)
      const ns=nk*NC+c;if(Cl[ns])continue;
      const ng=G[s]+ROT_COST;
      if(ng<G[ns]){G[ns]=ng;P[ns]=s;push(ng+hfa[c],ns)}
    }
  }
  j.hn=hn;j.goalS=goalS;j.pops=pops;j.bestS=bestS;j.bestC=bestC;j.done=done;
  return done;
}
function planOriResult(j){
  const NC=GW*GH,P=_P;let goalS=j.goalS;
  if(goalS<0)goalS=j.bestS;                        // search was cut short: use the best goal found so far
  if(goalS<0)return [];
  const out=[];
  for(let s=goalS;s!==-1;s=P[s]){const c=s%NC,k=(s/NC)|0;out.push({x:(c%GW+.5)*CS,y:((c/GW|0)+.5)*CS,th:k*DK,k})}
  return out.reverse();
}
// The planner's grids (where the desk fits at each angle, where it may turn) depend only on the occupancy grid, and
// that rarely changes between replans (2-5 a second): rebuild them only when it did. The only per-plan part is the
// start cells cleared round the desk, done on a copy. Same grids as building them every time, about half the work.
let pgOcc=null,pgBt0=null,pgBs0=null;const pgBt=[],pgBs=[];for(let k=0;k<NKF;k++){pgBt.push(new Uint8Array(GW*GH));pgBs.push(new Uint8Array(GW*GH))}
function planGrids(occ,S){
  let same=!!pgOcc;if(same)for(let i=0;i<GW*GH;i++)if(occ[i]!==pgOcc[i]){same=false;break}
  if(!same){pgOcc=occ;ROOMY=buildRoomy(occ,roomOffs,ROOMY_R);ROTOK=buildRoomy(occ,rotOffs,ROT_R);
    pgBt0=buildBlocked(occ,KERN_TIGHT,MG_TIGHT,false);pgBs0=buildBlocked(occ,KERN_STRICT,MG_STRICT,false);if(lanes.length){lanePen.fill(0);openLanes(pgBt0,occ,KERN_TIGHT);openLanes(pgBs0,occ,KERN_TIGHT)}}
  const sx=S.x/CS|0,sy=S.y/CS|0;
  for(let k=0;k<NKF;k++){pgBt[k].set(pgBt0[k]);pgBs[k].set(pgBs0[k]);
    for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++){const x=sx+a,y=sy+b;if(x>=0&&x<GW&&y>=0&&y<GH){pgBt[k][y*GW+x]=0;pgBs[k][y*GW+x]=0}}}
  return {Bt:pgBt,Bs:pgBs};
}
// Try the spot above/below you first (table ends up horizontal); use it unless it means a big detour.
function planBest(B){return planOri(B)}
function pathLength(p){let L=0;for(let i=1;i<p.length;i++)L+=Math.hypot(p[i].x-p[i-1].x,p[i].y-p[i-1].y);return L}
// ---- Drive like a swerve (2026-12-28) ----
// The search gives 45-degree steps with the turns as moves of their own: a staircase with stops. A swerve can slide any way and turn at
// the same time, so: replace steps by the longest straight slides that fit, spread the turn over them, then round the corners. Every
// point is checked against the grid B the route was planned on (same margin), at both of the 22.5-degree angles it lies between.
// Ramps, gates and what lies next to them are left exactly as planned.
const GLIDE_LOOK=.045, GLIDE_YAW=.02;   // rad per px: 0.8 rad/s at full speed, so the turn keeps up with the drive
function glideFree(B,x,y,th){
  const i=x/CS|0,j=y/CS|0;if(!(x>=0&&y>=0&&i<GW&&j<GH))return false;const c=j*GW+i;if(rampRisk&&(rampZ[c]||rampT[c]||lanePen[c]>0))return false;
  for(const L of lanes){const v=L.z===1?x:y,w=L.z===1?y:x;if(v>L.a-CS*2.5&&v<L.b+CS*2.5&&Math.abs(w-L.mid)<CS*3)return false}
  const q=th/DK,a=Math.floor(q),f=q-a;return (f>.9||!B[a&7][c])&&(f<.1||!B[(a+1)&7][c]);
}
function glide(r,B){
  if(r.length<3)return r;
  const P=r.map(p=>({...p})),e=P[P.length-1];
  if(mode==='user'&&!following){   // the last bit of the turn to face you belongs in the drive too, not after it (same rule as in planOriStart)
    const u=Math.atan2(user.y-e.y,user.x-e.x),thP=u-Math.PI/2,thH=Math.sin(u)>0?0:Math.PI,t=Math.abs(ang(thP,thH))<=.65?thH:thP,d=ang(t,e.th);
    if(Math.abs(d)<DK&&glideFree(B,e.x,e.y,e.th+d))e.th+=d}
  for(let i=1;i<P.length;i++)P[i].th=P[i-1].th+ang(P[i].th,P[i-1].th);
  const look=(dx,dy,th)=>camLead?camLead*(1-Math.sin(Math.atan2(dy,dx)-th))/2:0;   // camera side first: a shortcut may not look away from where it goes more than the plan did
  const risk=(x,y)=>RISK[(y/CS|0)*GW+(x/CS|0)],len=[0],cost=[0];
  for(let i=1;i<P.length;i++){const d=Math.hypot(P[i].x-P[i-1].x,P[i].y-P[i-1].y);len.push(len[i-1]+d);cost.push(cost[i-1]+d*(1+look(P[i].x-P[i-1].x,P[i].y-P[i-1].y,P[i].th)+risk(P[i].x,P[i].y)))}
  const slide=(a,b)=>{const dx=b.x-a.x,dy=b.y-a.y,L=Math.hypot(dx,dy),dt=b.th-a.th;const yaw=camLead?GLIDE_LOOK:GLIDE_YAW;if(L<CS||Math.abs(dt)>yaw*L)return null;
    const full=camLead?Math.max(.05,Math.abs(dt)/(yaw*L)):1;   // with a camera the turn comes first, so it sees the way before the desk is there
    const n=Math.ceil(L/CS),out=[];let co=0;
    for(let m=1;m<=2*n;m++){const f=m/(2*n),x=a.x+dx*f,y=a.y+dy*f,th=a.th+dt*Math.min(1,f/full);if(!glideFree(B,x,y,th))return null;co+=L/(2*n)*(1+look(dx,dy,th)+risk(x,y));if(!(m&1))out.push({x,y,th})}
    return {out,co}};
  let Q=[P[0]];
  for(let i=0;i<P.length-1;){let done=false;
    for(let j=Math.min(P.length-1,i+70);j>i+1;j=j>i+12?j-3:j-1){const s=slide(P[i],P[j]);if(s&&s.co<=(cost[j]-cost[i])*1.02+1){Q.push(...s.out);i=j;done=true;break}}
    if(!done){i++;Q.push(P[i])}}
  // it counts as arrived up to 22 px before the end: have the turn done by then
  for(let i=Q.length-2,z=Q[Q.length-1];i>0&&Math.hypot(Q[i].x-z.x,Q[i].y-z.y)<28;i--)if(Math.abs(z.th-Q[i].th)<.5&&glideFree(B,Q[i].x,Q[i].y,z.th))Q[i].th=z.th;else break;
  // round the corners: pull every point towards the middle of its neighbours while it still fits
  const fix=Q.map((q,i)=>!i||i===Q.length-1||Math.hypot(q.x-Q[i-1].x,q.y-Q[i-1].y)<1||Math.hypot(q.x-Q[i+1].x,q.y-Q[i+1].y)<1||!glideFree(B,q.x,q.y,q.th));
  for(let it=0;it<24;it++)for(let i=1;i<Q.length-1;i++){if(fix[i])continue;const a=Q[i-1],b=Q[i+1],q=Q[i],x=q.x*.5+(a.x+b.x)*.25,y=q.y*.5+(a.y+b.y)*.25,th=q.th*.5+(a.th+b.th)*.25;
    if(glideFree(B,x,y,th)&&risk(x,y)<=risk(q.x,q.y)+.01){q.x=x;q.y=y;q.th=th}}
  for(const q of Q)q.k=((Math.round(q.th/DK)%NK)+NK)%NK;
  return Q;
}
function pathBlockedAhead(Bs){
  // True if any of the next few waypoints of the CURRENT path is blocked.
  if(!path.length) return true;
  const bi=nearestAhead();
  const N=Math.min(6,path.length-bi);
  for(let j=bi;j<bi+N;j++){
    const p=path[j], c=(p.y/CS|0)*GW+(p.x/CS|0);
    if(Bs[p.k&7][c]) return true;
  }
  return false;
}
// A cell is "roomy" if nothing is within the desk's circumscribed radius + 22 px, in ANY orientation. Only there may the plan
// combine a turn with a move: the planner knows nothing about yaw rate, and near walls/gaps a turn must be a deliberate in-place one.
const ROOMY_R=Math.hypot(HW,HH)+22, ROT_R=Math.hypot(HW,HH)+8, roomOffs=[], rotOffs=[];
for(let a=-8;a<=8;a++)for(let b=-8;b<=8;b++){const d=Math.hypot(a*CS,b*CS);if(d<=ROOMY_R+CS/2)roomOffs.push([a,b]);if(d<=ROT_R+CS/2)rotOffs.push([a,b])}
let ROOMY=new Uint8Array(GW*GH),ROTOK=new Uint8Array(GW*GH);   // 1 = NOT roomy / NOT safe to rotate here
function buildRoomy(occ,offs,rad){
  if(!offs.__one)offs.__one=[offs];   // one kernel set: the dilator above, kept per offsets list
  const R=dilate(occ,offs.__one)[0];
  for(let y=0;y<GH;y++)for(let x=0;x<GW;x++){const px=(x+.5)*CS,py=(y+.5)*CS;if(px<rad||px>W-rad||py<rad||py>H-rad)R[y*GW+x]=1}
  return R;
}
function buildRoomyFull(occ,offs,rad){
  const R=new Uint8Array(GW*GH);
  for(let i=0;i<GW*GH;i++){
    if(!occ[i])continue;const cx=i%GW,cy=i/GW|0;
    for(const[a,b]of offs){const x=cx+a,y=cy+b;if(x>=0&&x<GW&&y>=0&&y<GH)R[y*GW+x]=1}
  }
  for(let y=0;y<GH;y++)for(let x=0;x<GW;x++){const px=(x+.5)*CS,py=(y+.5)*CS;if(px<rad||px>W-rad||py<rad||py>H-rad)R[y*GW+x]=1}
  return R;
}
// A replan as a job: it pauses (yield) whenever the step's time budget (planDeadline) runs out and carries on in the
// next step, while the desk keeps following its current path. In the browser simulator the deadline is never reached,
// so it runs in one go exactly as before. S = where the desk was when the job started (the search starts there).
let planDeadline=Infinity,planG=null,planCpu=0,planMode='',planDest0={x:0,y:0};const PLAN_BUDGET_MS=4;
function* searchJob(B,Bt,S){const j=planOriStart(B,Bt,S);while(!planOriRun(j,planDeadline))yield;return planOriResult(j)}
function plan(){planDeadline=Infinity;const g=planJob();while(!g.next().done);}
function* planJob(){
  const S={x:T.x,y:T.y,th:T.th};
  const occ=buildOccupancy();
  for(let i=0;i<GW*GH;i++)RISK[i]=(seen[i]?0:UNK_PEN)+Math.min(TRAF_MAX,traffic[i]*TRAF_K)+stuckP[i]+(rampRisk?rampRisk[i]+lanePen[i]:0);
  const {Bt,Bs}=planGrids(occ,S);
  let r;
  if(time<squeezeUntil){   // flipping between a strict route and a tight one every replan made the desk go back and forth
    r=yield* searchJob(Bt,Bt,S);squeeze=true;
    if(!r.length){r=yield* searchJob(Bs,Bt,S);squeeze=false}
  }else{
    r=yield* searchJob(Bs,Bt,S);squeeze=false;
    if(!r.length){   // nothing fits with the full margin: retry tighter (the supervisor still guards contact)
      const r2=yield* searchJob(Bt,Bt,S);
      if(r2.length){r=r2;squeeze=true;squeezeUntil=time+3}
    }
  }
  if(lanes.length)onLane(r);
  // The search works in 20 cm squares; a saved place is exact: move the end of the route (and any turn there) onto it.
  if(mode==='place'&&r.length){const e={x:r[r.length-1].x,y:r[r.length-1].y};if(Math.max(Math.abs(e.x-placeT.x),Math.abs(e.y-placeT.y))<=CS)for(let i=r.length-1;i>=0&&Math.hypot(r[i].x-e.x,r[i].y-e.y)<1;i--){r[i].x=placeT.x;r[i].y=placeT.y}}
  r=glide(r,squeeze?Bt:Bs);
  const newGoal=r.length?{x:r[r.length-1].x,y:r[r.length-1].y}:null,dd=dest();
  // Path persistence: keep the current path (and its goal) while it is clear, the destination has not moved, and what is
  // LEFT of it is not much longer than the new plan. Compare against the parking spot the user is at (dest), not the
  // goal cell: several cells around the user cost nearly the same, and the cheapest one changes from replan to replan
  // as the map fills in, which used to throw away a good route for a longer one.
  // Never hold on to a path the supervisor is refusing, or one that now breaks the margin it was planned with.
  if(path.length&&r.length&&goal&&planDest&&heldT<0.3&&stuckTime===0){
    const destMoved=Math.hypot(dd.x-planDest.x,dd.y-planDest.y)>CS*0.5;
    const i0=nearestAhead(),oldLeft=Math.hypot(path[i0].x-T.x,path[i0].y-T.y)+pathLength(path.slice(i0)),newLen=pathLength(r);
    if(!destMoved&&!pathBlockedAhead(pathStrict?Bs:Bt)&&oldLeft<=newLen*1.15+CS)return;
  }
  path=r;goal=newGoal;pathI=0;planDest={x:dd.x,y:dd.y};pathStrict=!squeeze;
}


function pushOut(p){
  for(const r of rects){const cx=Math.max(r.x,Math.min(p.x,r.x+r.w)),cy=Math.max(r.y,Math.min(p.y,r.y+r.h));let dx=p.x-cx,dy=p.y-cy,d=Math.hypot(dx,dy);
  if(d<p.r){if(d<1e-6){dx=0;dy=-1;d=1}p.x=cx+dx/d*p.r;p.y=cy+dy/d*p.r}}
  for(const c of circs){const dx=p.x-c.x,dy=p.y-c.y,d=Math.hypot(dx,dy)||1,m=c.r+p.r;if(d<m){p.x=c.x+dx/d*m;p.y=c.y+dy/d*m}}
  p.x=Math.max(p.r,Math.min(W-p.r,p.x));p.y=Math.max(p.r,Math.min(H-p.r,p.y));
}

function pushFromDesk(p){
  const c=Math.cos(-T.th),s=Math.sin(-T.th),dx=p.x-T.x,dy=p.y-T.y;
  const lx=c*dx-s*dy,ly=s*dx+c*dy,qx=Math.max(-HW,Math.min(HW,lx)),qy=Math.max(-HH,Math.min(HH,ly));
  let ox=lx-qx,oy=ly-qy,d=Math.hypot(ox,oy);
  if(d>=p.r)return;
  if(d<1e-6){ // centre is inside the footprint: leave through the nearest face
    if(HW-Math.abs(lx)<HH-Math.abs(ly)){ox=Math.sign(lx)||1;oy=0}else{ox=0;oy=Math.sign(ly)||1}
    d=1;const px=qx+(ox>0?HW-qx:ox<0?-HW-qx:0),py=qy+(oy>0?HH-qy:oy<0?-HH-qy:0);
    ox=px+ox*p.r;oy=py+oy*p.r;
  }else{ox=qx+ox/d*p.r;oy=qy+oy/d*p.r}
  const cb=Math.cos(T.th),sb=Math.sin(T.th);
  p.x=T.x+cb*ox-sb*oy;p.y=T.y+sb*ox+cb*oy;
}

// ---- true-footprint helpers (desk is a 2*HW x 2*HH rectangle, not a circle) ----
function deskPoly(P=T){const c=Math.cos(P.th),s=Math.sin(P.th);return[[-HW,-HH],[HW,-HH],[HW,HH],[-HW,HH]].map(([x,y])=>[P.x+c*x-s*y,P.y+s*x+c*y])}
function satOverlap(A,B){for(const P of[A,B])for(let i=0;i<P.length;i++){const a=P[i],b=P[(i+1)%P.length],nx=-(b[1]-a[1]),ny=b[0]-a[0];
  let a0=1e9,a1=-1e9,b0=1e9,b1=-1e9;for(const p of A){const d=p[0]*nx+p[1]*ny;a0=Math.min(a0,d);a1=Math.max(a1,d)}
  for(const p of B){const d=p[0]*nx+p[1]*ny;b0=Math.min(b0,d);b1=Math.max(b1,d)}if(a1<b0||b1<a0)return false}return true}
function deskTouchesCircle(cx,cy,r,P=T){const c=Math.cos(-P.th),s=Math.sin(-P.th),dx=cx-P.x,dy=cy-P.y,lx=c*dx-s*dy,ly=s*dx+c*dy;
  return Math.hypot(lx-Math.max(-HW,Math.min(HW,lx)),ly-Math.max(-HH,Math.min(HH,ly)))<r}
// Real contact: the real desk (G) against everything at a height the desk occupies (floor up to its top).
function footprintHit(P=G){const d=deskPoly(P),hits=o=>objZ0(o)<deskH;
  for(const r of rects)if(hits(r)&&satOverlap(d,[[r.x,r.y],[r.x+r.w,r.y],[r.x+r.w,r.y+r.h],[r.x,r.y+r.h]]))return true;
  for(const c of circs)if(hits(c)&&deskTouchesCircle(c.x,c.y,c.r,P))return true;
  for(const p of people)if(deskTouchesCircle(p.x,p.y,p.r,P))return true;
  return false}

// ---- Safety supervisor: last stage before the wheels. Uses only what the lidar can see. ----
// Translation: sweep the real rectangular footprint along the commanded AND the actual velocity,
// and cap speed so the desk can always stop (at SAFE_DEC, below its real 60 px/s^2) before contact.
// Rotation: refuse yaw that would swing a corner into a lidar point.
// Something beside the desk: the closer it is, the slower the desk may move sideways towards it; 1.6 cm/s at 8 cm, nothing under 4 cm (SAFE_M).
// Sliding along it stays free. Needed since routes glide: they pass things at any shallow angle.
const sideSpeed=g=>Math.max(0,g-SAFE_M)*.4+Math.max(0,g-4.2)*6;   // px, px/s
function slideAlong(pts,cx,cy){
  const co=Math.cos(T.th),si=Math.sin(T.th);let vx=co*cx+si*cy,vy=-si*cx+co*cy;
  for(const p of pts){const ax=Math.abs(p[2]),ay=Math.abs(p[3]);
    if(ax<=HW&&ay>HH&&ay<HH+12&&vy*p[3]>0)vy=Math.sign(vy)*Math.min(Math.abs(vy),sideSpeed(ay-HH));else if(ay<=HH&&ax>HW&&ax<HW+12&&vx*p[2]>0)vx=Math.sign(vx)*Math.min(Math.abs(vx),sideSpeed(ax-HW))}
  return [co*vx-si*vy,si*vx+co*vy];
}
function sweepFree(pts,ux,uy,m){
  const co=Math.cos(T.th),si=Math.sin(T.th),udx=co*ux+si*uy,udy=-si*ux+co*uy,hx=HW+m,hy=HH+m;
  let free=1e9;
  for(const p of pts){
    const qx=p[2],qy=p[3];
    if(p[0]*ux+p[1]*uy<=0&&Math.abs(qx)<=hx&&Math.abs(qy)<=hy)continue;   // touching but moving away: allowed
    let t0=0,t1=1e9,ok=true;
    for(const[q,u,hh]of[[qx,udx,hx],[qy,udy,hy]]){
      if(Math.abs(u)<1e-9){if(Math.abs(q)>hh){ok=false;break}}
      else{let a=(q-hh)/u,b=(q+hh)/u;if(a>b){const t=a;a=b;b=t}t0=Math.max(t0,a);t1=Math.min(t1,b)}
    }
    if(ok&&t0<=t1&&t1>=0)free=Math.min(free,Math.max(0,t0));
  }
  return free;
}
function supervise(cx,cy,w){
  const co=Math.cos(T.th),si=Math.sin(T.th),pts=[];
  for(const h of hits){const dx=h.x-T.x,dy=h.y-T.y;if(dx*dx+dy*dy>180*180)continue;pts.push([dx,dy,co*dx+si*dy,-si*dx+co*dy])}
  if(barPts.length&&!locLost)for(const b of barPts){if(!b[2]&&manualDrive.enabled)continue;const dx=b[0]-T.x,dy=b[1]-T.y;if(dx*dx+dy*dy<180*180)pts.push([dx,dy,co*dx+si*dy,-si*dx+co*dy])}
  if(!locLost)for(const b of lowThings){const dx=b.x-T.x,dy=b.y-T.y;if(dx*dx+dy*dy<180*180)pts.push([dx,dy,co*dx+si*dy,-si*dx+co*dy])}
  [cx,cy]=slideAlong(pts,cx,cy);
  let held=false;
  const v=Math.hypot(cx,cy),va=Math.hypot(T.vx,T.vy);
  if(v>1||va>3){
    const m=SAFE_M+Math.min(8,Math.abs(w)*10);
    if(v>1){
      const f=sweepFree(pts,cx/v,cy/v,m),vAllow=Math.sqrt(2*SAFE_DEC*Math.max(0,f-STOP_GAP));
      if(vAllow<v){const k=vAllow/v;cx*=k;cy*=k;if(k<.05)held=true}
    }
    if(va>3){   // the desk is still coasting along its real velocity: brake if that path is short
      const f=sweepFree(pts,T.vx/va,T.vy/va,m),vAllow=Math.sqrt(2*SAFE_DEC*Math.max(0,f-STOP_GAP));
      if(va>vAllow){cx=0;cy=0;held=true}
    }
  }
  if(Math.abs(w)>.02){
    const hx=HW+3,hy=HH+3,dir=Math.sign(w),look=.06+Math.abs(w)*.3;
    const pen=a=>{const c=Math.cos(T.th+a),s=Math.sin(T.th+a);let b=0;for(const p of pts){const qx=c*p[0]+s*p[1],qy=-s*p[0]+c*p[1];
      const d=Math.min(hx-Math.abs(qx),hy-Math.abs(qy));if(d>b)b=d}return b};
    const p0=pen(0);let worst=p0;for(let k=1;k<=4;k++)worst=Math.max(worst,pen(dir*look*k/4));
    if(worst>0&&worst>p0+.5){w=0;held=true}
  }
  if(held&&!holdLatch&&(v>8||Math.abs(w)>.1))safetyHolds++;
  holdLatch=held;
  return [cx,cy,w,held];
}

// The desk's forward is the BACK OF THE MONITOR (local -y); you stand on the keyboard side (local +y).
// Parking turns the desk to face you with its keyboard side. When you're roughly above or below it, that is
// exactly horizontal on screen (long axis along x), so snap to it.
// ---- batteries + dock ----
// Robot battery (12 V SLA): drive.  UPS battery: computer, lidars, desk power, peripherals. A UPS charges itself whenever it has wall power.
// Charging starts BY ITSELF when the desk is parked on the dock pad (the start spot), stationary, facing forward.
// Low battery while idle sends it back to the dock on its own.  (Rates are sim-accelerated, %/s of sim time.)
// ---- Charging station: manual cord ----
// One AC cord with a magnetic breakaway connector. Two independent layers protect a forgotten cord:
//  1) INTERLOCK: if the cord is plugged in, the desk refuses to drive and raises an alert.
//  2) BREAKAWAY: if it is driven anyway (interlock off or failed), the connector lets go at ~0.9 m instead of dragging the plug.
function manualDock(){return $('dm').value==='manual'}
function cordLock(){return manualDock()&&cordIn&&$('il').checked}   // true = the wheels must not be commanded
// Hardware fault (set by the Pi runtime's hardware check, robot/pi/hardware_check.js): a module missing, an encoder
// not reading, low voltage, a controller fault. While set: no trip starts, a running one ends, the wheels get nothing.
let hwFault='';
function setHardwareFault(text){text=text?String(text):'';if(text===hwFault)return;hwFault=text;
  if(hwFault){if(active){active=false;path=[];endTrip('hardware')}parkTh=null;manualDrive={...manualDrive,x:0,y:0,turn:0};setSt('Hardware problem: '+hwFault,'bad');batAlert(hwFault)}
  else setSt('Hardware OK again - ready','ok')}
function hwBlocks(){if(!hwFault)return false;setSt('Hardware problem: '+hwFault,'bad');batAlert(hwFault);return true}
function cordBlocks(){
  if(manualDock()&&cordIn&&$('il').checked){setSt('Cord is still plugged in: unplug it first (the desk will not drive)','bad');alertT=4;return true}
  return false;
}
function dockedNow(){
  return Math.hypot(G.x-HOME.x,G.y-HOME.y)<=4&&!active&&parkTh===null&&Math.hypot(T.vx,T.vy)<2&&Math.abs(ang(0,G.th))<.25;   // the real desk on the real pad
}
function batStep(dt){
  const sp=Math.hypot(T.vx,T.vy),lifting=Math.abs(deskH-prevDeskH)>1e-7;prevDeskH=deskH;
  charging=manualDock()?cordIn:dockedNow();   // with a manual cord, plugged in IS charging (the cord only reaches the dock)
  if(alertT>0)alertT-=dt;
  if(cordIn&&Math.hypot(G.x-HOME.x,G.y-HOME.y)>45){cordIn=false;breakaways++;setSt('Cord pulled out: the breakaway connector released safely','warn')}
  if(charging&&!wasCharging&&!active&&!readyPending&&$('st').textContent.startsWith('Ready - back'))setSt('Ready - docked and charging, desk at '+Math.round(deskH*100)+' cm','ok');
  wasCharging=charging;
  if(HWIN&&HWIN.bat){const b=HWIN.bat;   // real readings; anything not reported keeps the estimate below
    if(Number.isFinite(b.robot_pct))bat.r=b.robot_pct;if(Number.isFinite(b.ups_pct))bat.a=b.ups_pct;if(typeof b.charging==='boolean')charging=b.charging}
  else if(charging){bat.r+=.9*dt;bat.a+=.6*dt}
  else{bat.r-=(.03+.35*sp/VMAX+.08*Math.abs(T.w))*dt;bat.a-=(.04+(lifting?.5:0))*dt}
  bat.r=Math.max(0,Math.min(100,bat.r));bat.a=Math.max(0,Math.min(100,bat.a));
  if(!active&&!estop&&!charging&&(mode==='user'||mode==='place')&&parkTh===null&&(bat.r<25||bat.a<20||bat.r<batteryNeedHome(T.x,T.y)+BAT_RESERVE+3)){
    lowT+=dt;if(lowT>=3){startReturn();batAlert('Battery low: the desk went back to the charger.');setSt('Low battery - returning to the dock to charge','warn')}
  }else lowT=0;
}
function startTour(resume){const resuming=resume===true&&resumeExplore;resumeExplore=false;
  manualDrive.enabled=false;manualDrive.x=manualDrive.y=manualDrive.turn=0;
  if(cordBlocks()||hwBlocks())return;
  if(estop){setSt('E-stop engaged - release it first','bad');return}
  startTrip('tour');mode='tour';active=true;parkTh=null;didArrive=false;arT=0;tourI=0;tourT=0;trail=[];retreats=0;waitT=0;peakA=0;rp=0;minGap=1e9;
  stuckTime=0;recovery=null;recoveryT=0;stuckWindowT=0;stuckCmdTransT=0;stuckCmdRotT=0;stuckWindowX=T.x;stuckWindowY=T.y;stuckWindowTh=T.th;headTarget=T.th;headState='SETTLED';if(frontierMode()){fGoal=null;exploreDone=false;if(!resuming){fBlack=[];fN=0}fCheckT=0;fNoneT=0;setSt(resuming?'Charged - carrying on learning the room':'Learning the room: exploring','')}else setSt('Learning the room: point 1 of '+tourPts().length,'');
}
function startReturn(){
  manualDrive.enabled=false;manualDrive.x=manualDrive.y=manualDrive.turn=0;
  if(cordBlocks()||hwBlocks())return;
  if(estop){setSt('E-stop engaged - release it first','bad');return}
  startTrip('return');mode='home';active=true;parkTh=null;didArrive=false;arT=0;trail=[];retreats=0;waitT=0;peakA=0;rp=0;minGap=1e9;stuckTime=0;recovery=null;recoveryT=0;
  stuckWindowT=0;stuckCmdTransT=0;stuckCmdRotT=0;stuckWindowX=T.x;stuckWindowY=T.y;stuckWindowTh=T.th;headTarget=T.th;headState='SETTLED';setSt('Returning to start…','');
}
// Turning on the spot sweeps the desk's corners round a circle of radius hypot(HW,HH) (~0.72 m). If you're inside
// that circle (plus your own size and a margin), a corner would swing into you: don't turn, stay as it is.
// Returns false then. (On the real desk the LiDARs would also see your legs; this doesn't rely on that.)
function startParking(){
  if(Math.hypot(user.x-T.x,user.y-T.y)<Math.hypot(HW,HH)+user.r+8){parkTh=null;return false}
  const u=Math.atan2(user.y-T.y,user.x-T.x);
  const thP=u-Math.PI/2;                                  // local +y points at you
  const thH=Math.sin(u)>0?0:Math.PI;                      // horizontal table: you below -> 0, you above -> PI
  const e=path[path.length-1],t=e&&Math.abs(ang(e.th,thP))<=.85?e.th:Math.abs(ang(thP,thH))<=.65?thH:thP;   // the angle it drove in for, if you still sit well at it: no second turn
  parkTh=t+Math.round((T.th-t)/(2*Math.PI))*2*Math.PI;parkT=8;   // mod 2*PI here: which SIDE faces you matters
  return true;
}
// Time spent this step in the brain's big jobs (ms), for the Pi dry run's "what made the slowest step slow" line.
const perfMs={loc:0,field:0,plan:0,map:0};
function update(dt){perfMs.loc=perfMs.field=perfMs.plan=perfMs.map=0;time+=dt;syncTruth();

// ============ PEOPLE ============
for(const p of people){
  if(p.type==='sitter'){
    // Stationary from the start; already settled. Occasionally shift slightly
    // to look alive, but never enough to reset the still timer.
    p.stillTime += dt;
    p.settled = true;
    continue;
  }
  // Update target by type
  if(p.type==='talker'){
    p.tx = p.anchorX + Math.sin(time*0.35 + p.jitterPhase)*1.8;
    p.ty = p.anchorY + Math.cos(time*0.45 + p.jitterPhase)*1.8;
    p.sp = 2.5;
  } else { // walker
    p.t -= dt;
    if(p.t<=0 || Math.hypot(p.tx-p.x, p.ty-p.y)<8){
      if(p.convertOnArrival){
        p.type='sitter';
        p.sp=0; p.t=1e9;
        p.stillTime=0; p.settled=false;
        p.convertOnArrival=false;
      } else {
        const opts=OFFICE?OFFICE.walk.filter(q=>Math.hypot(q[0]-p.x,q[1]-p.y)>60&&lineClear(p.x,p.y,q[0],q[1])):null;
        if(opts&&opts.length){const q=opts[Math.floor(Math.random()*opts.length)];p.tx=q[0];p.ty=q[1]}
        else{p.tx=40+Math.random()*(W-80);p.ty=40+Math.random()*(H-80)}
        p.t=4+Math.random()*4;
      }
    }
  }
  // Velocity command
  const dx=p.tx-p.x, dy=p.ty-p.y, d=Math.hypot(dx,dy)||1;
  let vx=dx/d*p.sp, vy=dy/d*p.sp;
  // Flee from the bot — only for walkers
  if(p.type==='walker'){
    const tx=p.x-G.x, ty=p.y-G.y, td=Math.hypot(tx,ty)||1;
    if(td<80){vx+=tx/td*35; vy+=ty/td*35}
  }
  p.x += vx*dt;
  p.y += vy*dt;
  pushOut(p);
  pushFromDesk(p);
    // Motion classification
  const moved = Math.hypot(p.x-p.lastX, p.y-p.lastY)/Math.max(dt,1e-3);
  if(moved > MOVE_THRESH){
    // A person we were routing around just moved. Hold briefly so the desk re-plans
    // against their new position instead of driving through where they used to be.
    if(p.settled){safetyHoldUntil = Math.max(safetyHoldUntil, time + 0.8); setSt('Person moved - holding to re-plan','warn')}
    p.stillTime = 0;
    p.settled = false;
  } else {
    p.stillTime += dt;
    if(p.stillTime > STAND_WAIT) p.settled = true;
  }
  p.lastX = p.x; p.lastY = p.y;
}

scan();{const b={x:T.x,y:T.y,th:T.th},tl=performance.now(),lm=locStep(dt);perfMs.loc=performance.now()-tl;if(lm){if(HWIN&&HWIN.at){HWIN.at.x+=T.x-b.x;HWIN.at.y+=T.y-b.y;HWIN.at.th+=T.th-b.th}scan()}}{const tm=performance.now();mapUpdate();perfMs.map=performance.now()-tm}   // a position correction moves T: re-place this frame's points before mapping
// Replanning. On the real desk (HWIN) a replan may take PLAN_BUDGET_MS of each control step and finish over several
// steps, so the 60-a-second control loop is never held up by it (it took up to 60 ms on the Pi). Anything that asks
// for a fresh plan meanwhile (rp=0: new trip, Stop, recovery) or the destination moving throws the unfinished one away.
if(planG&&(!active||rp<=0||mode!==planMode||Math.hypot(dest().x-planDest0.x,dest().y-planDest0.y)>CS)){planG=null;rp=0}   // rp=0: plan afresh now
if(!planG){rp-=dt;if(active&&rp<=0){planG=planJob();planCpu=0;planMode=mode;planDest0={...dest()};rp=1e9}}   // 1e9 while running: someone setting rp=0 = asking for a fresh plan
if(planG){const t0=performance.now();planDeadline=HWIN?t0+PLAN_BUDGET_MS:Infinity;const r=planG.next();const d=performance.now()-t0;planCpu+=d;perfMs.plan=d;
  if(r.done){planG=null;const pd=planCpu/1000;rp=path.length?Math.min(.5,Math.max(.2,10*pd)):.7}}

let cx=0,cy=0,w=0;
if(active&&mode==='tour'&&frontierMode()&&!estop&&!locLost)frontierStep(dt,fGoal?Math.hypot(fGoal.x-T.x,fGoal.y-T.y):0);   // before du: it may change the destination
const tgt=dest(),du=Math.hypot(tgt.x-T.x,tgt.y-T.y);
const low=true;   // the desk no longer lowers before driving: it stays at the user's height the whole trip
if(estop){active=false;path=[];T.vx=T.vy=T.w=0;manualDrive={...manualDrive,x:0,y:0,turn:0};setSt('E-STOP engaged - click the red button to release','bad')}
let thTarget=null,rotHere=false;
if(active){
  if(mode==='tour'?(!frontierMode()&&du<=8):mode==='home'||mode==='place'?du<=3:(du<=80&&(!goal||Math.hypot(T.x-goal.x,T.y-goal.y)<=22||du<=70))){
   if(mode==='tour'){
     tourI++;rp=0;path=[];trail=[];
     if(tourI>=tourPts().length){startReturn();setSt('Room mapped - returning to the dock','ok')}
     else setSt('Learning the room: point '+(tourI+1)+' of '+tourPts().length,'');
   }else{
    active=false;endTrip('arrived');
    if(mode==='home'){parkTh=Math.round(T.th/(2*Math.PI))*2*Math.PI;parkT=8;didArrive=false;readyPending=true;setSt('Arrived – back at start, turning to park','ok')}
    else if(mode==='place'){parkTh=placeT.th===null?null:placeT.th+Math.round((T.th-placeT.th)/(2*Math.PI))*2*Math.PI;parkT=8;placeOkT=0;didArrive=false;readyPending=true;setSt('Arrived at '+placeT.name,'ok')}
    else if(startParking()){didArrive=true;arT=0;readyPending=true;setSt('Arrived – turning to face you','ok')}
    else{didArrive=true;arT=0;readyPending=false;setSt('Ready - you\'re right beside the desk, so it won\'t turn (a corner could swing into you)','ok')}
   }
  }
  else if(!path.length)setSt('No safe path – waiting','warn')
  else{
    let bi=nearestAhead();
    // ---- orientation-aware following ----
    // Swerve: the desk turns WHILE it drives. It only stops for a turn if the plan has an in-place one (same spot,
    // new orientation), which A* now uses only where no moving turn fits. Otherwise the yaw target is simply the
    // orientation planned for the next waypoint, and speed drops only if yaw falls well behind.
    let tiLimit=path.length-1,dRcur=1e9,hasR=false;
    for(;;){
      let Rj=-1;
      for(let j=bi+1;j<path.length;j++){if(path[j].k!==path[j-1].k&&Math.hypot(path[j].x-path[j-1].x,path[j].y-path[j-1].y)<1){Rj=j-1;break}}
      if(Rj<0)break;
      const R=path[Rj],dR=Math.hypot(R.x-T.x,R.y-T.y);
      if(dR>7){tiLimit=Rj;dRcur=dR;hasR=true;break}
      let e=Rj;while(e+1<path.length&&Math.hypot(path[e+1].x-R.x,path[e+1].y-R.y)<1)e++;
      const thT=angleNear(path[e].th,T.th);
      if(Math.abs(ang(thT,T.th))<.12){bi=e;continue}
      rotHere=true;thTarget=thT;break;
    }
    pathI=bi;
    if(!rotHere)thTarget=angleNear(path[Math.min(bi+1,tiLimit)].th,T.th);
    let ti=bi;
    // Aim 38 px ahead, which cuts corners. Right after a safety hold, aim just 14 px ahead so the desk follows the planned
    // path (which has margin) around the corner, instead of stopping dead against it.
    const look=time<closeFollowUntil||rampNear()?14:38;
    for(let i=bi;i<=tiLimit;i++){ti=i;if(Math.hypot(path[i].x-T.x,path[i].y-T.y)>look)break}
    const dx=path[ti].x-T.x,dy=path[ti].y-T.y,d=Math.hypot(dx,dy)||1,da=Math.atan2(dy,dx);
    const ca=Math.cos(da),sa=Math.sin(da);
    let sp=(mode==='home'||mode==='tour'||mode==='place')?Math.min(VMAX,8+du*.5):following?Math.min(VMAX,15+Math.max(0,du-60)*1.2):Math.min(VMAX,15+(du-80)*.5),ms=1e9,md=1e9;
    let movingPeopleSeen=0, stillPeopleSeen=0;
    for(const h of hits){
      if(!h.hit)continue;
      if(Math.hypot(h.x-user.x,h.y-user.y)<user.r+5)continue;
      const a2=Math.abs(ang(h.a,da));
      if(h.dyn&&time>=patientUntil){ if(a2<1.05){md=Math.min(md,h.d); if(a2<0.6) movingPeopleSeen++; } }
      else     { if(a2<0.45) ms=Math.min(ms,h.d); }
    }
    peopleInPathCount = movingPeopleSeen;
    let vSafe=VMAX;
    for(const h of hits){
      if(!h.hit)continue;
      if(Math.hypot(h.x-user.x,h.y-user.y)<user.r+5)continue;
      const a2=Math.abs(ang(h.a,da));
      const inCone = (h.dyn&&time>=patientUntil) ? (a2<1.05) : false;   // people keep a comfort gap; static obstacles are handled exactly by the swept-footprint supervisor
      if(!inCone)continue;
      const gap=Math.max(0,h.d-TR-8);
      if(gap<=0){vSafe=0;break}
      const vb=Math.sqrt(2*ABRAKE*gap); if(vb<vSafe)vSafe=vb;
    }
    sp=Math.min(sp,vSafe,rampSpeed());
    if(hasR)sp=Math.min(sp,5+Math.sqrt(2*40*Math.max(0,dRcur-7)));      // arrive at the turn point slowly
    sp*=Math.max(0,Math.min(1,(.7-Math.abs(ang(rotHere?thTarget:angleNear(path[bi].th,T.th),T.th)))/.35));   // yaw must keep up with the orientation the plan assumes HERE (<=20 deg: full speed)   // don't drive while facing the wrong way
    if(recovery==='ALIGN'){
      const err=ang(da,T.th); cx=0;cy=0;w=Math.max(-.6,Math.min(.6,err*2.5));
      setSt('Aligning to gap','warn');
    } else if(recovery==='BACKOFF'){
      cx=-ca*VSLOW;cy=-sa*VSLOW;w=0; setSt('Backing off','warn');
    } else if(recovery==='SPIN'){
      cx=0;cy=0;w=0.5; setSt('Re-scanning','warn');
    } else {
      cx=dx/d*sp;cy=dy/d*sp;[cx,cy]=laneSteer(cx,cy,sp,path[ti]);
      const sd=Math.max(0,Math.min(1,(md-TR-22)/70)),ss=1,sc=Math.min(sd,ss);
      if(sd===0&&sc>0)setSt('Waiting for person to move','warn');
      else if(ss===0&&sc>0)setSt('Blocked - re-routing','warn');
      else if(sc<.99)setSt(sd<ss?'Slowing - person nearby':'Slowing - obstacle ahead','warn');
      else setSt(mode==='place'?'Driving to '+placeT.name:'Driving to you','');
    }
  }
  // RETREAT: reverse along the trail we came in on, matching the orientation we had at each crumb
  if(recovery==='RETREAT'){
    while(trail.length>1&&Math.hypot(T.x-trail[trail.length-1].x,T.y-trail[trail.length-1].y)<10)trail.pop();
    const tc=trail[trail.length-1];
    const gi=T.x/CS|0,gj=T.y/CS|0,roomy=gi>=0&&gi<GW&&gj>=0&&gj<GH&&!ROOMY[gj*GW+gi];
    if(!tc||(roomy&&recoveryT>1.5)||retreatD>=80||recoveryT>13){recovery=null;recoveryT=0;stuckTime=0;rp=0;waitT=1.2;trail=[];lastRecEnd=time;path=[];goal=null}
    else{
      const dd=Math.hypot(tc.x-T.x,tc.y-T.y)||1;
      cx=(tc.x-T.x)/dd*22;cy=(tc.y-T.y)/dd*22;retreatD+=22*dt;
      w=Math.max(-1.8,Math.min(1.8,ang(angleNear(tc.th,T.th),T.th)*3));
      setSt('Stuck - backing out the way it came in','warn');
    }
  }
  if(recovery==='UNSEEN'){
    if(!unseenGo||Math.hypot(T.x-unseenGo.x,T.y-unseenGo.y)>=UNSEEN_BACK){recovery=null;recoveryT=0;stuckTime=0;unseenGo=null;rp=0;path=[];goal=null;lastRecEnd=time;cx=cy=w=0}
    else{cx=-Math.cos(unseenGo.a)*12.5;cy=-Math.sin(unseenGo.a)*12.5;w=0;rotHere=false;setSt("Something I can't see is in the way: backing off",'warn')}
  }
  if(waitT>0&&!recovery){waitT-=dt;cx=0;cy=0;w=0;thTarget=null;rotHere=false;setSt('Backed out - re-planning','warn')}
  // Heading controller
  if(rotHere&&!recovery){cx=0;cy=0}
  if(low&&!recovery&&thTarget!==null){
    const err=ang(thTarget,T.th);
    headTarget=thTarget;
    if(Math.abs(err)<.04){w=0;headState='SETTLED'}
    else{w=Math.max(-YAW_RATE_MAX,Math.min(YAW_RATE_MAX,err*YAW_GAIN));headState='ALIGNING'}
    if(rotHere)setSt('Rotating to fit through the gap','warn');
  }
  else if(low&&!recovery){
    const sCmd=Math.hypot(cx,cy);
    if(sCmd<SPEED_DRIVE_MIN){
      if(headState!=='SETTLED'){
        const err=ang(headTarget,T.th);
        if(Math.abs(err)<HEADING_SETTLE){w=0;headState='SETTLED'}
        else w=Math.max(-YAW_RATE_MAX,Math.min(YAW_RATE_MAX,err*YAW_GAIN));
      } else w=0;
    } else {
      const rawDir=Math.atan2(cy,cx);
      const errF=ang(rawDir,headTarget);
      headTarget+=errF*Math.min(1,dt/HEADING_FILTER_TC);
      const errT=ang(headTarget,T.th);
      if(headState==='SETTLED'&&Math.abs(errT)>HEADING_COMMIT) headState='ALIGNING';
      if(headState==='ALIGNING'&&Math.abs(errT)<HEADING_SETTLE) headState='SETTLED';
      if(headState==='ALIGNING') w=Math.max(-YAW_RATE_MAX,Math.min(YAW_RATE_MAX,errT*YAW_GAIN));
      else w=0;
    }
  }
}
// Rotation stall: if rotHere has not reduced the yaw error by half within 1.5 s,
// the supervisor is refusing the turn. Abandon it, penalize this cell, and force a
// strict-margin replan so A* tries a wider route instead of twitching against a wall.
if(rotHere&&!recovery&&thTarget!==null){
  const err=Math.abs(ang(thTarget,T.th));
  if(rotStallT===0){rotStallT=1e-6;rotStallErr0=err}
  else{
    rotStallT+=dt;
    if(err<rotStallErr0*0.5){rotStallT=1e-6;rotStallErr0=err}
    else if(rotStallT>2.0){
      const gi=T.x/CS|0,gj=T.y/CS|0;
      if(gi>=0&&gi<GW&&gj>=0&&gj<GH){const kk=gj*GW+gi;stuckP[kk]=Math.min(STUCK_MAX,stuckP[kk]+STUCK_ADD*2);stuckPAt[kk]=time}
      path=[];goal=null;rotHere=false;w=0;cx=0;cy=0;headTarget=T.th;headState='SETTLED';
      forceStrictUntil=time+5;
      setSt('Rotation blocked - replanning','warn');
      rotStallT=0;rotStallErr0=0;
    }
  }
}else{rotStallT=0;rotStallErr0=0}

// Parking turn (after arriving): rotate in place until the keyboard side faces you
if(!active&&!estop&&parkTh!==null){
  parkT-=dt;
  const err=ang(parkTh,T.th);
  const on=Math.abs(err)<.04;placeOkT=on&&Math.abs(T.w)<.1?placeOkT+dt:0;   // a place: hold the angle for half a second, or it coasts on past it
  if((on&&(mode!=='place'||placeOkT>=.5))||parkT<=0||(following&&mode!=='home')){parkTh=null;w=0}   // following: no turning to face you at every stop
  else if(on)w=0;
  else{w=Math.max(-.8,Math.min(.8,err*YAW_GAIN));setSt(mode==='place'?'Turning to park at '+placeT.name:mode==='home'?'Parking - turning to face forward at the start':'Parking - turning keyboard side toward you','')}
}

// Tour: skip a waypoint that has no route for 5 s
if(mode==='tour'&&active&&!estop&&!path.length){
  tourT+=dt;
  if(tourT>5&&frontierMode()){tourT=0;if(fGoal)fBlack.push(fGoal);fGoal=null;fCheckT=0}
  else if(tourT>5){tourT=0;tourI++;rp=0;if(tourI>=tourPts().length){startReturn();setSt('Room mapped (some points were unreachable) - returning to the dock','warn')}}
}else tourT=0;

// Patience: if a MOVING person has held the desk up for ~8 s and still hasn't cleared, stop waiting for them. For 12 s they
// count as an obstacle for planning (route around them) and the swept-footprint supervisor alone keeps the gap.
{
  const sp0=Math.hypot(T.vx,T.vy);
  if(active&&!estop&&low&&path.length&&!recovery&&!rotHere&&sp0<3){
    if(people.some(p=>!p.settled&&Math.hypot(p.x-T.x,p.y-T.y)<150))lowSpeedT+=dt;else lowSpeedT=Math.max(0,lowSpeedT-dt);
  }else lowSpeedT=Math.max(0,lowSpeedT-2*dt);
  if(lowSpeedT>8){patientUntil=time+12;lowSpeedT=0}
}

// Breadcrumb trail: positions AND orientations the desk has actually driven through (those states were collision-free)
if(active&&!estop&&!recovery){
  const lc=trail[trail.length-1];
  if(!lc||Math.hypot(T.x-lc.x,T.y-lc.y)>=8){trail.push({x:T.x,y:T.y,th:T.th});if(trail.length>150)trail.shift()}
}

// Stuck detection: measure commanded translation and commanded yaw independently.
// A rotation-in-place has near-zero X/Y displacement by design, so it must not trip
// the translation detector. Progress is checked over a window, not from instantaneous speed.
{
  const cmdSpeed=Math.hypot(cx,cy);
  const translating = active && !estop && low && cmdSpeed>8;
  // w is the controller's requested yaw rate. T.w is the physical yaw rate after
  // acceleration/safety limiting, so using T.w as the command would miss refused turns.
  const rotating = active && !estop && low &&
    (Math.abs(w)>0.2 || (thTarget!==null && Math.abs(ang(thTarget,T.th))>.3 &&
      (rotHere || cmdSpeed<SPEED_DRIVE_MIN)));
  if(!active||estop||!low||recovery){
    stuckWindowT=0;stuckCmdTransT=0;stuckCmdRotT=0;
    stuckWindowX=T.x;stuckWindowY=T.y;stuckWindowTh=T.th;
    if(!active||estop)stuckTime=0;
  }else{
    if(stuckWindowT===0){stuckWindowX=T.x;stuckWindowY=T.y;stuckWindowTh=T.th}
    stuckWindowT+=dt;
    if(translating)stuckCmdTransT+=dt;
    if(rotating)stuckCmdRotT+=dt;
    if(stuckWindowT>=0.75){
      const translationProgress=Math.hypot(T.x-stuckWindowX,T.y-stuckWindowY);
      const rotationProgress=Math.abs(ang(T.th,stuckWindowTh));
      const translationStalled=stuckCmdTransT>=0.5&&translationProgress<3;
      const rotationStalled=stuckCmdRotT>=0.5&&rotationProgress<0.08;
      if(translationStalled||rotationStalled)stuckTime+=stuckWindowT;
      else stuckTime=Math.max(0,stuckTime-stuckWindowT*2);
      stuckWindowT=0;stuckCmdTransT=0;stuckCmdRotT=0;
      stuckWindowX=T.x;stuckWindowY=T.y;stuckWindowTh=T.th;
    }
  }
  {const gi=T.x/CS|0,gj=T.y/CS|0,tight=gi>=0&&gi<GW&&gj>=0&&gj<GH&&ROOMY[gj*GW+gi];
   if(active&&!estop&&low&&!path.length&&!recovery&&tight)noPathT+=dt;else noPathT=0;
   if(noPathT>3&&!recovery&&trail.length>=3&&retreats<4){recovery='RETREAT';retreats++;retreatD=0;recoveryT=0;noPathT=0}}
  if(stuckTime>STUCK_TRIGGER && !recovery){
    if(retreats>=4){
      // Never deactivate an active trip solely because recovery attempts accumulated.
      // Clear the stale plan and start a fresh recovery cycle; Stop/E-stop remain authoritative.
      retreats=0;path=[];goal=null;rp=0;retreatD=0;recoveryT=0;stuckTime=0;
      recovery=trail.length>=3?'RETREAT':'ALIGN';
      setSt('Recovery cycle reset - replanning','warn');
    }else{
      // First try a known-good breadcrumb retreat after a recent recovery; otherwise align and retry.
      if(trail.length>=3&&time-lastRecEnd<8){recovery='RETREAT';retreats++;retreatD=0}else recovery='ALIGN';
      recoveryT=0;stuckTime=0;
    }
  }
  if(recovery){
    recoveryT+=dt;
    const lim = recovery==='UNSEEN'?4:recovery==='RETREAT'?14:recovery==='SPIN'?REC_SPIN_T:(recovery==='ALIGN'?REC_ALIGN_T:REC_BACKOFF_T);
    if(recoveryT>lim){
      if(recovery==='ALIGN'){recovery='BACKOFF';recoveryT=0}
      else if(recovery==='BACKOFF'){recovery='SPIN';recoveryT=0}
      else{recovery=null;recoveryT=0;stuckTime=0;lastRecEnd=time;rp=0;path=[];goal=null}
    }
  } else if(!active||estop){stuckTime=0;recoveryT=0}
  $('rc').textContent=recovery?recovery:'–';
  // Record the cell we are stuck in so A* avoids it on the next replan.
  {
    const gi=T.x/CS|0, gj=T.y/CS|0;
    if(active&&!estop&&stuckTime>STUCK_TRIGGER&&gi>=0&&gi<GW&&gj>=0&&gj<GH){
      const k=gj*GW+gi;
      if(time-stuckPAt[k]>1.0){stuckP[k]=Math.min(STUCK_MAX,stuckP[k]+STUCK_ADD);stuckPAt[k]=time}
    }
    if((++stuckCalls)%60===0)for(let i=0;i<GW*GH;i++)if(stuckP[i]>0)stuckP[i]*=STUCK_DECAY;
  }
}

batStep(dt);
// Trip distance, and the "always enough to get home" rule while travelling.
if(trip){trip.dist+=Math.hypot(T.x-trip.lx,T.y-trip.ly);trip.lx=T.x;trip.ly=T.y;if(!active&&parkTh===null)endTrip('ended')}
if(!HWIN){if(time-homeDistAt>1)computeHomeDist()}else{if(!homeDistG&&time-homeDistAt>1)homeDistG=homeDistJob(2);if(homeDistG&&homeDistG.next().done)homeDistG=null}
if(active&&!estop&&(mode==='user'||mode==='tour'||mode==='place')&&time-batCheckAt>.5){batCheckAt=time;
  if(bat.r<batteryNeedHome(T.x,T.y)+BAT_RESERVE){const wasExploring=mode==='tour'&&frontierMode();endTrip('battery');batAlert('Battery low: heading back to the charger. It won\'t come to you until it has charged.');startReturn();setSt('Battery low - heading back to the charger','warn');if(wasExploring){resumeExplore=true;batAlert(manualDock()?'Battery low: plug me in at the dock. Unplug me once I\'m charged and I\'ll carry on learning the room.':'Battery low: charging, then I\'ll carry on learning the room.')}}}
// Recharge and resume: an exploration the battery cut short carries on from where it was once the desk is back to 80%.
if(resumeExplore&&!active&&!estop&&dockedNow()&&!cordLock()&&bat.r>=80)startTour(true);

// Optional auto-return: 10 s after it has arrived, parked and finished raising
if($('ar').checked&&didArrive&&mode==='user'&&!active&&!estop&&parkTh===null){
  arT+=dt;
  if(arT>=10)startReturn();
  else setSt('Ready - returning to start in '+Math.ceil(10-arT)+' s','ok');
}else arT=0;

// Desk height: the robot never moves it any more. It only follows the height setting if YOU change it (manual desk).
{
  const dh=userH-deskH, still=Math.hypot(T.vx,T.vy)<3&&Math.abs(T.w)<.05;
  if(!estop&&Math.abs(dh)>1e-4&&still)deskH+=Math.sign(dh)*Math.min(Math.abs(dh),LIFT*dt);
  if(!active&&!estop&&readyPending){
    if(parkTh!==null)setSt(mode==='place'?'Turning to park at '+placeT.name:mode==='home'?'Parking - turning to face forward at the start':'Parking - turning keyboard side toward you','');
    else{setSt((mode==='home'?(charging?'Ready - docked and charging, desk at ':'Ready - back at start, desk at '):mode==='place'?'Ready - at '+placeT.name+', desk at ':'Ready - parked facing you, desk at ')+Math.round(deskH*100)+' cm','ok');readyPending=false}
  }
}

// ---- Manual drive override (from the phone Drive sim tab) ----
// Drop held joystick input if phone/API updates disappear; a lost connection must not
// leave the simulator driving on the last command indefinitely. This is simulation-only.
let manualDriveTimedOut=false;
if(manualDrive.enabled && manualDrive.lastCommandAt && Date.now()-manualDrive.lastCommandAt>750){
  manualDriveTimedOut=true;
  // Letting go of the stick sends one stop and then nothing, so this fires after every normal release: only warn
  // when the last command was still asking to move (the phone went quiet mid-drive).
  const released=Math.abs(manualDrive.x)<.02&&Math.abs(manualDrive.y)<.02&&Math.abs(manualDrive.turn)<.02;
  manualDrive.enabled=false;manualDrive.x=manualDrive.y=manualDrive.turn=0;
  setSt(released?'Manual drive: stopped':'Manual drive stopped: the phone stopped sending (connection lost?)',released?'':'warn');
}
// Joystick "up" = the way the desk's FRONT arrow (local -y) pointed when the stick was first pushed. That direction is then
// kept across the room while the stick is held, so turning at the same time doesn't bend the path (a swerve, not a car);
// let go and "up" is the front again. manualDrive.car = the old way: the direction turns with the desk.
// Runs before the supervisor, so swept-footprint and yaw checks still apply.
if(!manualDrive.enabled||(Math.abs(manualDrive.x)<.02&&Math.abs(manualDrive.y)<.02))manualRef=null;else if(manualRef===null||manualDrive.car)manualRef=T.th;
else if(time-manualTurnT>.5)manualRef+=T.th-manualTh;   // not told to turn: straight means straight for the wheels, however the measured heading creeps
if(Math.abs(manualDrive.turn)>.02)manualTurnT=time;manualTh=T.th;
if(manualDrive.enabled && !estop && !active && !recovery && parkTh===null && !cordLock()){
  const mspd=VMAX*Math.max(0,Math.min(1,manualDrive.speed));
  const ix=Math.max(-1,Math.min(1,manualDrive.x));
  const iy=Math.max(-1,Math.min(1,manualDrive.y));
  const refT=manualRef===null?T.th:manualRef,cosT=Math.cos(refT), sinT=Math.sin(refT);
  cx=(cosT*ix + sinT*iy)*mspd;
  cy=(sinT*ix - cosT*iy)*mspd;
  w =Math.max(-1,Math.min(1,manualDrive.turn))*YAW_RATE_MAX*0.6;
  if(Math.abs(cx)>.5||Math.abs(cy)>.5||Math.abs(w)>.05)setSt(HWIN?'Manual drive':'Manual drive (simulation)','');
}

// Safety supervisor (swept footprint vs live lidar points)
let held=false;
[cx,cy,w,held]=supervise(cx,cy,w);
if(manualDriveTimedOut)held=true; // use emergency deceleration when joystick updates go stale
// Sudden-movement hold: a settled person just moved. Zero the command so the desk stops
// and re-plans against the new position, not the old one.
if(time < safetyHoldUntil){cx=0;cy=0;w=0;held=true;}
heldT=held&&active?heldT+dt:0;
if(held&&active)closeFollowUntil=time+1.5;
if(held&&active&&!estop&&!recovery&&low&&du>(mode==='user'?80:10))setSt('Safety hold - something in the swept path','warn');
if(active&&!estop&&!locLost&&!cordLock()){
  if(Math.hypot(T.x-progX,T.y-progY)>15||du<progDu-15){progX=T.x;progY=T.y;progDu=Math.min(progDu,du);progT=0}else progT+=dt;
  if(progT>BOXED_T){const msg=mode==='home'&&!path.length?"I can't get to the dock: something is on it or in the way (someone standing there?). Clear it, then press Return again - I'm boxed in until then"
    :mode==='place'&&!path.length&&!noWay?"I can't get to "+placeT.name+": something is on it or in the way. Clear it, then tap it again"
    :noWay&&barCells.length?"I can't get there: the short walls leave no opening wide enough for the desk. Drive me through by hand, or pick another spot"
    :"I'm boxed in - clear the space around me, then call me again";
    active=false;path=[];recovery=null;stuckTime=0;endTrip('blocked');cx=cy=w=0;setSt(msg,'bad');batAlert(msg);progReset()}
}else progReset();

// Charging-cord lock: while plugged in (interlock on) the wheels get NO command, every frame, whatever else asked for motion.
// A trip that is under way when the cord goes in is cancelled and the desk brakes hard (the cord is attached).
// Lost (LiDAR doesn't match the map): don't move until it has found itself again. The trip stays and carries on.
if(locLost){cx=0;cy=0;w=0;stuckTime=0;recovery=null}
if(cordLock()){
  cx=0;cy=0;w=0;held=true;parkTh=null;
  if(active){active=false;path=[];endTrip('cord');setSt('Cord plugged in: drive disabled, trip cancelled','bad');alertText='Cord plugged in: the trip was cancelled.';alertT=4}
}

// Integrate swerve
const a=(Math.hypot(cx,cy)<Math.hypot(T.vx,T.vy)?(held?EMERG_DEC:60):25)*dt,ddx=cx-T.vx,ddy=cy-T.vy,dd=Math.hypot(ddx,ddy);
if(dd>a&&dd>1e-6){T.vx+=ddx/dd*a;T.vy+=ddy/dd*a}else{T.vx=cx;T.vy=cy}
{// Yaw follows the request with a lag, but its rate of change is capped: the desk corners are ~0.67 m from
 // the centre, so 2 rad/s^2 spinning up puts ~1.3 m/s^2 on them and 3.6 rad/s^2 stopping a spin ~2.4 m/s^2,
 // both under SLIP_A. Uncapped, the lag alone reached ~10 rad/s^2 (~6.7 m/s^2 at the corners).
 const dw=(w-T.w)*Math.min(1,dt*8),slowing=Math.abs(T.w+dw)<Math.abs(T.w)&&(T.w+dw)*T.w>=0,cap=(slowing?ALPHA_STOP:ALPHA_UP)*dt;
 T.w+=Math.max(-cap,Math.min(cap,dw))}
const bx0=T.x,by0=T.y,bth0=T.th;
if(HWIN){   // real desk: move by what the wheels measured (the command above is only what was ASKED for)
 const o=HWIN.odo,c=Math.cos(T.th),sn=Math.sin(T.th);HWIN.odo=[0,0,0];
 T.x=Math.max(0,Math.min(W,T.x+(o[0]*sn-o[1]*c)/M_PER_PX));T.y=Math.max(0,Math.min(H,T.y+(-o[0]*c-o[1]*sn)/M_PER_PX));T.th-=o[2];
}else{
{const ex=HW*Math.abs(Math.cos(T.th))+HH*Math.abs(Math.sin(T.th)),ey=HW*Math.abs(Math.sin(T.th))+HH*Math.abs(Math.cos(T.th));
 T.x=Math.max(ex,Math.min(W-ex,T.x+T.vx*dt));
 T.y=Math.max(ey,Math.min(H-ey,T.y+T.vy*dt));}
T.th+=T.w*dt;
}
if(G!==T)driftStep(T.x-bx0,T.y-by0,T.th-bth0,bth0,dt);
{const ax=Math.hypot(T.vx-(T._px||0),T.vy-(T._py||0))/Math.max(dt,1e-3)/50;T._px=T.vx;T._py=T.vy;if(ax>peakA&&ax<20)peakA=ax}

const gap=clearance(G.x,G.y)-TR;
if(gap<minGap)minGap=gap;
const fh=footprintHit();
if(fh&&!inC){contacts++;inC=true}else if(!fh)inC=false;   // real rectangle, not the old 34 px circle

$('pa').textContent=peakA.toFixed(2);
const slipRatio=SLIP_A/Math.max(peakA,0.01);
$('sl').textContent=slipRatio.toFixed(1)+'×';
$('sl').className = slipRatio>3?'ok':(slipRatio>1.5?'warn':'bad');
$('es').textContent=estop?'Release E-stop':'E-STOP';
$('dh').textContent=Math.round(deskH*100)+' cm';
$('ct').textContent=contacts;$('sh').textContent=safetyHolds;
$('rb').textContent=bat.r.toFixed(0)+'%';$('rb').className=bat.r<15?'bad':bat.r<30?'warn':'ok';
$('ab').textContent=bat.a.toFixed(0)+'%';$('ab').className=bat.a<15?'bad':bat.a<30?'warn':'ok';
{let ns=0,no=0;for(let i=0;i<GW*GH;i++){if(seen[i])ns++;if(smap[i]>0)no++}$('ex').textContent=Math.round(100*ns/(GW*GH))+'%';$('rm').textContent=no+' cells'}
$('cord').style.display=manualDock()?'':'none';$('cord').textContent=cordIn?'Unplug cord':'Plug in cord';
$('cs').textContent=manualDock()?((cordIn?'plugged in':'unplugged')+(breakaways?' ('+breakaways+' breakaway)':'')):'n/a (auto contacts)';
const needPlug=manualDock()&&dockedNow()&&!cordIn;
$('dk').textContent=needPlug?'docked: PLUG ME IN':charging?((bat.r>=99.5&&bat.a>=99.5)?'docked, full':'⚡ charging'):'off the dock';$('dk').className=needPlug?'warn':charging?'ok':'';$('ct').className=contacts?'bad':'ok';
$('gp').textContent=minGap>1e8?'–':Math.round(minGap*2)+' cm';
$('hg').textContent=(Math.round((headTarget*180/Math.PI+360)%360)+'°'+(headState==='SETTLED'?' ✓':' →'));
$('pp').textContent = peopleInPathCount>0 ? peopleInPathCount+' (waiting)' : '0';
{const e=posErr();$('perr').textContent=G===T?'0 cm (drift off)':Math.round(e.d*2)+' cm, '+(e.th*180/Math.PI).toFixed(1)+'°';$('perr').className=e.d*2>15?'bad':e.d*2>6?'warn':'ok';
 $('lstate').textContent=G===T?'not needed':locState==='off'?'correction off':locState==='locked'?'locked on':locState==='lost'?'LOST: searching the whole room':'weak, searching';$('lstate').className=G===T||locState==='locked'?'ok':'warn'}
}

function draw(){
  const S=getComputedStyle(document.documentElement),g=n=>S.getPropertyValue(n).trim();
  const obs=g('--obs'),hitc=g('--hit'),acc=g('--acc'),tbl=g('--tbl'),fg=g('--fg');
  ctx.setTransform(cv.width/W,0,0,cv.width/W,0,0);ctx.clearRect(0,0,W,H);
  const floors={office:'#e8e5dc',wood:'#c69a68',tile:'#f4f2e9',warehouse:'#b9b8b2',dark:'#30343b'};
  const floor=floors[roomStyle]||floors.office;ctx.fillStyle=floor;ctx.fillRect(0,0,W,H);
  // Room finish / subtle floor pattern; purely visual, never part of collision geometry.
  if(roomStyle==='tile'||roomStyle==='warehouse'){
    ctx.strokeStyle=roomStyle==='tile'?'rgba(80,80,80,.12)':'rgba(40,40,40,.09)';ctx.lineWidth=.7;ctx.beginPath();
    const step=roomStyle==='tile'?50:80;for(let x=0;x<=W;x+=step){ctx.moveTo(x,0);ctx.lineTo(x,H)}for(let y=0;y<=H;y+=step){ctx.moveTo(0,y);ctx.lineTo(W,y)}ctx.stroke();
  } else if(roomStyle==='wood'){
    ctx.strokeStyle='rgba(80,45,20,.12)';ctx.lineWidth=1;for(let y=0;y<H;y+=28){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(W,y);ctx.stroke()}
  }
  ctx.strokeStyle=roomStyle==='dark'?'#707985':'rgba(70,70,70,.45)';ctx.lineWidth=5;ctx.strokeRect(2.5,2.5,W-5,H-5);
  // Obstacles. Custom blocks are visually distinct and selectable in editor mode.
  for(const z of zones){ctx.save();ctx.fillStyle='rgba(220,60,90,.14)';ctx.fillRect(z.x,z.y,z.w,z.h);ctx.strokeStyle='rgba(220,60,90,.8)';ctx.setLineDash([5,4]);ctx.lineWidth=1.5;ctx.strokeRect(z.x+.5,z.y+.5,z.w-1,z.h-1);ctx.setLineDash([]);ctx.fillStyle='rgba(180,30,60,.95)';ctx.font='600 11px system-ui';ctx.fillText(z.name,z.x+4,z.y+13);ctx.restore()}
  for(const r of rects){const low=objZ1(r)<.3,over=objZ0(r)>=.3;ctx.save();if(low)ctx.globalAlpha=.45;
    if(over){ctx.setLineDash([5,3]);ctx.strokeStyle=r._custom?'#d97706':obs;ctx.lineWidth=2;ctx.strokeRect(r.x+1,r.y+1,r.w-2,r.h-2);ctx.globalAlpha=.18}
    ctx.fillStyle=r._custom?(r===selectedBlock?'#f59e0b':'#d97706'):r.wall?(roomStyle==='dark'?'#9aa3ad':'#5d5a52'):obs;ctx.fillRect(r.x,r.y,r.w,r.h);ctx.restore();
    if(low||over){ctx.save();ctx.fillStyle=fg;ctx.font='10px system-ui';ctx.textAlign='center';ctx.fillText(low?Math.round(objZ1(r)*100)+' cm':Math.round(objZ0(r)*100)+'–'+Math.round(objZ1(r)*100)+' cm',r.x+r.w/2,r.y+r.h/2+3);ctx.restore()}if(r._custom){ctx.strokeStyle=r===selectedBlock?'#7c2d12':'rgba(70,35,0,.8)';ctx.lineWidth=1.5;ctx.strokeRect(r.x+.5,r.y+.5,r.w-1,r.h-1)}}
  ctx.fillStyle=obs;for(const c of circs){ctx.beginPath();ctx.arc(c.x,c.y,c.r,0,7);ctx.fill()}
  if(OFFICE){ctx.save();ctx.fillStyle=fg;ctx.globalAlpha=.45;ctx.font='600 15px system-ui';ctx.textAlign='center';
    for(const [a,b,n] of OFFICE.rooms)ctx.fillText(n,(a+b)/2,240);
    for(const [n,x,y] of [['Kitchen',230,730],['Break area',800,730],['Lounge',1460,730],['Open plan',820,630],['Corridor',800,300]])ctx.fillText(n,x,y);ctx.restore()}
  // Costmap
  if($('cost').checked){   // what it knows: grey = never seen, orange = busy (people), purple = remembered obstacle, red = lidar right now
    ctx.globalAlpha=.12;ctx.fillStyle='#808898';for(let i=0;i<GW*GH;i++)if(!seen[i])ctx.fillRect(i%GW*CS,(i/GW|0)*CS,CS,CS);
    ctx.fillStyle='#f28c28';for(let i=0;i<GW*GH;i++)if(traffic[i]>.4){ctx.globalAlpha=Math.min(.5,traffic[i]/25);ctx.fillRect(i%GW*CS,(i/GW|0)*CS,CS,CS)}
    ctx.globalAlpha=.4;ctx.fillStyle='#9b59d6';for(let i=0;i<GW*GH;i++)if(smap[i]>0)ctx.fillRect(i%GW*CS,(i/GW|0)*CS,CS,CS);
    ctx.globalAlpha=.35;ctx.fillStyle=hitc;for(let i=0;i<GW*GH;i++)if(time-last[i]<1.2)ctx.fillRect(i%GW*CS,(i/GW|0)*CS,CS,CS);ctx.globalAlpha=1}
  // Lidar rays
  if($('ray').checked){
    ctx.strokeStyle=acc;ctx.globalAlpha=.13;ctx.lineWidth=1;
    ctx.beginPath();for(const h of hits){ctx.moveTo(h.ox,h.oy);ctx.lineTo(h.x,h.y)}ctx.stroke();
    ctx.globalAlpha=1;
    for(const h of hits)if(h.hit){
      ctx.fillStyle = h.dyn ? '#d62fd6' : (h.settledPerson ? '#f5c400' : hitc);
      ctx.fillRect(h.x-1.5,h.y-1.5,3,3);
    }
  }
  // People: shape by type, color by state
  for(const p of people){
    if(p.type==='sitter'){
      // Chair hint
      ctx.fillStyle='rgba(140,110,80,0.30)';
      ctx.beginPath();ctx.roundRect(p.x-18,p.y-18,36,36,4);ctx.fill();
    }
    const col = p.settled ? '#e0561f' : (p.stillTime>1 ? '#f5c400' : '#d62fd6');
    ctx.fillStyle = col;
    ctx.beginPath();
    if(p.type==='sitter'){
      ctx.roundRect(p.x-p.r*0.75, p.y-p.r*0.75, p.r*1.5, p.r*1.5, 4);
    } else {
      ctx.arc(p.x, p.y, p.r, 0, 7);
    }
    ctx.fill();
    // Settling ring for non-settled non-moving people
    if(!p.settled && p.stillTime>0 && p.stillTime<STAND_WAIT){
      ctx.strokeStyle='#f5c400';ctx.lineWidth=2;
      ctx.beginPath();ctx.arc(p.x,p.y,p.r+3,0,7*Math.min(1,p.stillTime/STAND_WAIT));ctx.stroke();
    }
    // Small label
    ctx.fillStyle=fg;ctx.font='9px system-ui';ctx.textAlign='center';
    ctx.fillText(p.type==='sitter'?'sit':(p.type==='talker'?'talk':'walk'), p.x, p.y - p.r - 4);
  }
  // Path
  if(path.length&&active){ctx.strokeStyle=acc;ctx.lineWidth=2;ctx.setLineDash([6,5]);ctx.beginPath();path.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.stroke();ctx.setLineDash([]);
    // ghost desk where the plan rotates it
    ctx.lineWidth=1.5;ctx.strokeStyle=acc;ctx.globalAlpha=.55;
    for(let j=1;j<path.length;j++){
      const nxt=path[j+1];
      if(path[j].k!==path[j-1].k&&!(nxt&&nxt.k!==path[j].k)){
        ctx.save();ctx.translate(path[j].x,path[j].y);ctx.rotate(path[j].th);ctx.beginPath();ctx.roundRect(-HW,-HH,2*HW,2*HH,5);ctx.stroke();ctx.restore();
      }
    }
    ctx.globalAlpha=1}
  // User
  if(mode==='tour'&&active&&frontierMode()){if(fGoal){ctx.beginPath();ctx.arc(fGoal.x,fGoal.y,8,0,7);ctx.strokeStyle=acc;ctx.lineWidth=2.5;ctx.stroke()}}
  else if(mode==='tour'&&active){tourPts().forEach((p,i)=>{ctx.beginPath();ctx.arc(p[0],p[1],i===tourI?7:4,0,7);ctx.strokeStyle=acc;ctx.lineWidth=i===tourI?2.5:1.5;ctx.stroke()})}
  // charging station: wall socket + cord with breakaway connector
  if(manualDock()){
    ctx.save();ctx.fillStyle=fg;ctx.globalAlpha=.7;ctx.fillRect(0,58,7,26);ctx.restore();
    if(cordIn){
      const dxc=G.x-6,dyc=G.y-71,dc=Math.hypot(dxc,dyc),sag=Math.max(0,28-dc*.5);
      ctx.save();ctx.strokeStyle=dc>38?'#d64545':'#222';ctx.lineWidth=2.5;ctx.beginPath();ctx.moveTo(7,71);
      ctx.quadraticCurveTo((7+G.x)/2,(71+G.y)/2+sag,G.x,G.y);ctx.stroke();ctx.restore();
    }
  }
  if(alertT>0){ctx.save();ctx.strokeStyle='#f0a000';ctx.lineWidth=4;ctx.globalAlpha=.4+.5*Math.abs(Math.sin(time*8));ctx.beginPath();ctx.arc(G.x,G.y,HW+14,0,7);ctx.stroke();ctx.restore()}
  // start spot: dashed desk outline with the forward arrow (monitor back)
  ctx.save();ctx.translate(HOME.x,HOME.y);ctx.globalAlpha=.5;ctx.strokeStyle=fg;ctx.lineWidth=1.5;ctx.setLineDash([5,4]);
  ctx.beginPath();ctx.roundRect(-HW,-HH,2*HW,2*HH,5);ctx.stroke();ctx.setLineDash([]);
  ctx.fillStyle=fg;ctx.beginPath();ctx.moveTo(0,-HH+1.5);ctx.lineTo(-5.5,-HH+9.5);ctx.lineTo(5.5,-HH+9.5);ctx.fill();
  ctx.font='10px system-ui';ctx.textAlign='center';ctx.fillText('start / dock',0,HH+12);ctx.restore();
  // dock pad: charging coil/contacts under the start spot; pulses while charging
  {const okc=getComputedStyle(document.documentElement).getPropertyValue('--ok').trim()||'#1f9d55';
   ctx.save();ctx.translate(HOME.x,HOME.y);
   ctx.globalAlpha=charging?.3+.2*Math.sin(time*5):.1;ctx.fillStyle=okc;ctx.beginPath();ctx.roundRect(-HW+4,-HH+4,2*HW-8,2*HH-8,5);ctx.fill();
   if(charging){ctx.globalAlpha=.35+.3*Math.sin(time*5);ctx.strokeStyle=okc;ctx.lineWidth=3;ctx.beginPath();ctx.arc(0,0,HW+9,0,7);ctx.stroke()}
   ctx.globalAlpha=.9;ctx.fillStyle=charging?okc:fg;
   ctx.beginPath();ctx.moveTo(14,-9);ctx.lineTo(8,2);ctx.lineTo(12,2);ctx.lineTo(10,11);ctx.lineTo(18,-2);ctx.lineTo(14,-2);ctx.closePath();ctx.fill();
   ctx.restore()}
  ctx.fillStyle='#f28c28';ctx.beginPath();ctx.arc(user.x,user.y,user.r,0,7);ctx.fill();
  ctx.fillStyle=fg;ctx.font='11px system-ui';ctx.textAlign='center';ctx.fillText('you',user.x,user.y-19);
  // Robot: drawn where it REALLY is (D). With drift on, a dashed outline shows where it thinks it is (T).
  const D=G===T?T:{x:G.x,y:G.y,th:G.th};
  if(D!==T){ctx.save();ctx.translate(T.x,T.y);ctx.rotate(T.th);ctx.strokeStyle=acc;ctx.lineWidth=1.5;ctx.setLineDash([4,3]);ctx.globalAlpha=.85;
    ctx.beginPath();ctx.roundRect(-HW,-HH,2*HW,2*HH,5);ctx.stroke();ctx.setLineDash([]);ctx.beginPath();ctx.moveTo(0,-HH+1.5);ctx.lineTo(-4,-HH+7);ctx.lineTo(4,-HH+7);ctx.closePath();ctx.stroke();ctx.restore();
    ctx.save();ctx.fillStyle=acc;ctx.font='10px system-ui';ctx.textAlign='center';ctx.fillText('thinks it is here',T.x,T.y-HH-6);ctx.restore()}
  ctx.save();ctx.translate(D.x,D.y);ctx.rotate(D.th);
  ctx.fillStyle=recovery?g('--warn')||'#b07800':tbl;
  ctx.strokeStyle=fg;ctx.lineWidth=1.5;
  ctx.beginPath();ctx.roundRect(-HW,-HH,2*HW,2*HH,5);ctx.fill();ctx.stroke();
  // Forward = back of the monitor (local -y, up when th=0). The keyboard side (+y) is where you stand.
  ctx.fillStyle='rgba(20,22,26,.9)';ctx.fillRect(-3,-9,26,4.5);            // monitor seen from above
  ctx.fillStyle='rgba(255,255,255,.6)';ctx.fillRect(7,6,17,6);             // keyboard
  ctx.fillStyle=fg;ctx.beginPath();ctx.moveTo(0,-HH+1.5);ctx.lineTo(-5.5,-HH+9.5);ctx.lineTo(5.5,-HH+9.5);ctx.fill();   // forward arrow
  ctx.fillStyle='#f5c400';ctx.beginPath();ctx.arc(ESX,0,8,0,7);ctx.fill();
  ctx.fillStyle=estop?'#7a0f0f':'#e5221f';ctx.beginPath();ctx.arc(ESX,0,estop?4.5:5.5,0,7);ctx.fill();
  if(estop){ctx.strokeStyle='#ff2d2d';ctx.lineWidth=2.5;ctx.beginPath();ctx.roundRect(-HW-3,-HH-3,2*HW+6,2*HH+6,7);ctx.stroke()}
  ctx.fillStyle='#30d0ff';for(const L of LIDARS){ctx.beginPath();ctx.arc(L[0],L[1],3.2,0,7);ctx.fill()}
  ctx.restore();
  // Swerve modules
  const co=Math.cos(D.th),si=Math.sin(D.th);let k=0;
  for(const[lx,ly]of[[22,13],[22,-13],[-22,13],[-22,-13]]){
    const rx=co*lx-si*ly,ry=si*lx+co*ly,mx=D.x+rx,my=D.y+ry;
    const vx=T.vx-T.w*ry,vy=T.vy+T.w*rx,sp=Math.hypot(vx,vy);
    if(sp>3)modAng[k]=Math.atan2(vy,vx);
    ctx.save();ctx.translate(mx,my);ctx.rotate(modAng[k]);
    ctx.fillStyle='#222';ctx.strokeStyle=acc;ctx.lineWidth=1.5;
    ctx.beginPath();ctx.roundRect(-7,-3,14,6,2);ctx.fill();ctx.stroke();
    if(sp>3){ctx.strokeStyle='#3ddc84';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(sp*.25,0);ctx.stroke()}
    ctx.restore();k++;
  }
  ctx.fillStyle=fg;ctx.font='11px system-ui';ctx.textAlign='center';
  ctx.fillText(Math.round(deskH*100)+' cm',D.x,D.y+TR+14);
}

let lt=performance.now();
function loop(n){const dt=Math.max(0,Math.min(.05,(n-lt)/1000));lt=n;let rem=dt*warp;while(rem>1e-6){const s=Math.min(rem,1/60);update(s);rem-=s}draw();requestAnimationFrame(loop)}
function pos(e){const r=cv.getBoundingClientRect();return{x:(e.clientX-r.left)/r.width*W,y:(e.clientY-r.top)/r.height*H}}
cv.addEventListener('pointerdown',e=>{
  const p=pos(e);
  if(placeBlocks){
    const w=Math.max(10,Math.min(300,Number($('blockW').value)||60)),h=Math.max(10,Math.min(300,Number($('blockH').value)||40));
    const b={x:Math.max(0,Math.min(W-w,p.x-w/2)),y:Math.max(0,Math.min(H-h,p.y-h/2)),w,h,_custom:true,...BLOCK_Z[$('blockKind').value]||BLOCK_Z.full};rects.push(b);selectedBlock=b;cv.setPointerCapture(e.pointerId);$('editHint').textContent='Block added. Click Place blocks to stop adding, or add more blocks.';return;
  }
  if(Math.hypot(p.x-G.x-Math.cos(G.th)*ESX,p.y-G.y-Math.sin(G.th)*ESX)<13){toggleEstop();return}
  const b=[...rects].reverse().find(r=>r._custom&&p.x>=r.x&&p.x<=r.x+r.w&&p.y>=r.y&&p.y<=r.y+r.h);
  if(b){selectedBlock=b;blockDrag={b,dx:p.x-b.x,dy:p.y-b.y};cv.setPointerCapture(e.pointerId);return}
  if(Math.hypot(p.x-user.x,p.y-user.y)<32){drag=true;cv.setPointerCapture(e.pointerId)}
});
cv.addEventListener('pointermove',e=>{const p=pos(e);if(blockDrag){const b=blockDrag.b;b.x=Math.max(0,Math.min(W-b.w,p.x-blockDrag.dx));b.y=Math.max(0,Math.min(H-b.h,p.y-blockDrag.dy));return}if(!drag)return;user.x=Math.max(20,Math.min(W-20,p.x));user.y=Math.max(20,Math.min(H-20,p.y))});
function finishCanvasDrag(){drag=false;blockDrag=null}
cv.addEventListener('pointerup',finishCanvasDrag);cv.addEventListener('pointercancel',finishCanvasDrag);

// Is there enough battery to get to x, y (px) and back to the charger? If not: say so, go and charge, and answer false.
function tripBatteryOk(x,y,where){const need=batteryNeedTrip(x,y)+BAT_RESERVE;if(bat.r>=need)return true;
  batAlert('Not enough battery to reach '+where+' and get back to the charger: needs '+Math.ceil(need)+'%, has '+Math.floor(bat.r)+'%.');
  if(charging||dockedNow()){setSt('Charging - needs '+Math.ceil(need)+'% for that trip','warn')}else{startReturn();setSt('Battery too low for that trip - returning to the charger','warn')}return false}
function tripReset(){didArrive=false;arT=0;trail=[];retreats=0;waitT=0;peakA=0;rp=0;minGap=1e9;stuckTime=0;recovery=null;recoveryT=0;stuckWindowT=0;stuckCmdTransT=0;stuckCmdRotT=0;stuckWindowX=T.x;stuckWindowY=T.y;stuckWindowTh=T.th;headTarget=T.th;headState='SETTLED'}
// Drive onto a saved place (metres; th = the way the desk stood there, null = any). Same refusals as a summon.
function goPlace(p){
  resumeExplore=false;manualDrive.enabled=false;manualDrive.x=manualDrive.y=manualDrive.turn=0;
  if(cordBlocks()||hwBlocks())return;
  if(estop){setSt('E-stop engaged - release it first','bad');return}
  if(locLost){batAlert('Lost: finding my position first. Try again in a moment.');setSt('Lost: finding my position first','bad');return}
  const x=p.x/M_PER_PX,y=p.y/M_PER_PX,name='"'+p.name+'"',c=(y/CS|0)*GW+(x/CS|0);
  if(!(x>=HH&&x<=W-HH&&y>=HH&&y<=H-HH)){batAlert(name+' is outside the map.');return}
  if(rampRisk&&rampT[c]){batAlert(name+' is on a ramp: I don\'t park there.');return}
  if(!tripBatteryOk(x,y,name))return;
  placeT={x,y,th:Number.isFinite(p.th)?p.th:null,name};parkTh=null;path=[];goal=null;mode='place';startTrip('place');trip.place=p.name;active=true;tripReset();setSt('Going to '+name,'')}
// Could the desk drive itself onto the spot it stands on now? '' = yes, else why not ('ramp', 'tight').
function placeCheck(){
  const c=Math.max(0,Math.min(GH-1,T.y/CS|0))*GW+Math.max(0,Math.min(GW-1,T.x/CS|0));if(rampRisk&&rampT[c])return 'ramp';
  const k=((Math.round(T.th/DK)%NK)+NK)%NK;return buildBlocked(buildOccupancy(),KERN_TIGHT,MG_TIGHT,false)[k&7][c]?'tight':''}
$('go').onclick=()=>{resumeExplore=false;manualDrive.enabled=false;manualDrive.x=manualDrive.y=manualDrive.turn=0;if(cordBlocks()||hwBlocks())return;if(locLost){batAlert('Lost: finding my position first. Try again in a moment.');setSt('Lost: finding my position first','bad');return}if(!estop&&!tripBatteryOk(user.x,user.y,'you'))return;parkTh=null;mode='user';didArrive=false;arT=0;trail=[];retreats=0;waitT=0;if(estop){setSt('E-stop engaged - release it first','bad');return}startTrip('summon');active=true;peakA=0;rp=0;minGap=1e9;stuckTime=0;recovery=null;recoveryT=0;stuckWindowT=0;stuckCmdTransT=0;stuckCmdRotT=0;stuckWindowX=T.x;stuckWindowY=T.y;stuckWindowTh=T.th;headTarget=T.th;headState='SETTLED';setSt('Request sent…','')};
$('back').onclick=startReturn;
$('stop').onclick=()=>{resumeExplore=false;endTrip('stopped');manualDrive.enabled=false;manualDrive.x=manualDrive.y=manualDrive.turn=0;didArrive=false;arT=0;active=false;path=[];recovery=null;stuckTime=0;setSt('Stopped','warn')};
$('rst').onclick=()=>{forgetMap();sceneKey=BASE_SCENE;reset();clearMapArrays();loadMap()};
$('learn').onclick=startTour;
$('cord').onclick=()=>{
  if(!cordIn){if(Math.hypot(G.x-HOME.x,G.y-HOME.y)>45){setSt('The cord only reaches the dock: bring the desk home first','warn');return}cordIn=true;setSt('Cord plugged in','ok')}
  else{cordIn=false;setSt('Cord unplugged','ok')}
};
$('forget').onclick=()=>{forgetMap();setSt('Map forgotten: it will plan through unknown space again until it relearns','')};
// Slot test: a full-width wall with one 70 px slot (the desk is 56 x 36 px). The only way through is to turn the
// desk so its long axis points through the slot.
function buildSlotTest(){
  const gap=Math.max(56,Math.min(160,Number($('slotGap').value)||70)),dir=$('slotDirection').value;
  reset();sceneKey='slot';clearMapArrays();loadMap();rects.length=0;
  if(dir==='horizontal'){const gx=(W-gap)/2;rects.push({x:0,y:240,w:gx,h:20,z1:2},{x:gx+gap,y:240,w:W-gx-gap,h:20,z1:2});T.x=400;T.y=90;user.x=700;user.y=430;}
  else{const gy=(H-gap)/2;rects.push({x:380,y:0,w:20,h:gy,z1:2},{x:380,y:gy+gap,w:20,h:H-gy-gap,z1:2});T.x=100;T.y=250;user.x=700;user.y=250;}
  circs.length=0;people=[];setSt('Slot test ('+gap+' px, '+dir+'): press Come to me. Watch the desk orientation as it crosses the gap.','');
}
// LiDAR test room: a 12 cm box and an 80-90 cm overhang on the straight route. A 2D LiDAR at the usual
// height sees neither; 3D sees both. Lower the desk under 80 cm and it fits under the overhang.
function buildLidarTest(){
  reset();sceneKey='lidar';clearMapArrays();loadMap();rects.length=0;circs.length=0;people=[];
  rects.push({x:290,y:215,w:44,h:70,...BLOCK_Z.low},{x:490,y:185,w:44,h:130,...BLOCK_Z.shelf});
  T.x=100;T.y=250;user.x=700;user.y=250;
  setSt('LiDAR test room: a 12 cm box and an 80-90 cm shelf are on the straight route. Pick 2D or 3D, then Come to me.','');
}
$('lidarTest').onclick=buildLidarTest;
$('kick').onclick=()=>{kickDesk();setSt('Bumped: the real desk moved, the wheels did not notice','warn')};
$('lidarH').oninput=()=>{$('lhv').textContent=$('lidarH').value};
$('slot').onclick=buildSlotTest;$('runSlot').onclick=buildSlotTest;
$('roomStyle').onchange=()=>{roomStyle=$('roomStyle').value};
$('roomPick').value=ROOM;
$('roomPick').onchange=()=>{const v=$('roomPick').value;try{localStorage.setItem('maxdeskRoom',v)}catch(e){}
  try{const u=new URL(location.href);u.searchParams.set('room',v);location.replace(u.href)}catch(e){location.reload()}};
$('placeMode').onclick=()=>{placeBlocks=!placeBlocks;blockDrag=null;$('placeMode').textContent='Place blocks: '+(placeBlocks?'on':'off');$('editHint').textContent=placeBlocks?'Click anywhere in the room to add a block using the width and height above.':'Click and drag an orange block to reposition it. Added blocks affect route planning and collision checks.'};
$('deleteBlock').onclick=()=>{if(!selectedBlock){$('editHint').textContent='Select an orange added block by clicking or dragging it first.';return}const i=rects.indexOf(selectedBlock);if(i>=0)rects.splice(i,1);selectedBlock=null;blockDrag=null};
$('clearBlocks').onclick=()=>{for(let i=rects.length-1;i>=0;i--)if(rects[i]._custom)rects.splice(i,1);selectedBlock=null;blockDrag=null;$('editHint').textContent='All added blocks removed. Built-in room obstacles remain.'};

function toggleEstop(){estop=!estop;parkTh=null;didArrive=false;if(estop){endTrip('e-stop');active=false;path=[];T.vx=T.vy=T.w=0;manualDrive={...manualDrive,x:0,y:0,turn:0};recovery=null;stuckTime=0}else setSt('E-stop released - press Come to me','')}
addEventListener('keydown',e=>{if(e.code==='Space'){e.preventDefault();if(document.activeElement&&document.activeElement.blur)document.activeElement.blur();if(!estop)toggleEstop()}});
function ahead(dd){for(const q of path)if(Math.hypot(q.x-T.x,q.y-T.y)>=dd)return q;return{x:T.x+Math.cos(T.th)*dd,y:T.y+Math.sin(T.th)*dd}}
$('es').onclick=toggleEstop;
$('wp').onchange=()=>warp=+$('wp').value;
$('hs').oninput=()=>{userH=$('hs').value/100;$('hv').textContent=$('hs').value};

$('add').onclick=()=>{
  for(let i=0;i<50;i++){
    const x=40+Math.random()*(W-80),y=40+Math.random()*(H-80);
    if(!hitTest(x,y)&&Math.hypot(x-G.x,y-G.y)>120){people.push(mkWalker(x,y));break}
  }
};
$('obs').onclick=()=>{
  for(const dd of[130,110,150,170]){
    const q=ahead(dd);
    if(q.x>50&&q.x<W-50&&q.y>50&&q.y<H-50&&clearance(q.x,q.y)>20){circs.push({x:q.x,y:q.y,r:16,z1:.5});return}
  }
};
$('walk').onclick=()=>{
  const q=ahead(130),da=Math.atan2(q.y-T.y,q.x-T.x),nx=-Math.sin(da),ny=Math.cos(da);
  const cl=(v,m)=>Math.max(30,Math.min(m-30,v));
  const p=mkWalker(cl(q.x+nx*60,W),cl(q.y+ny*60,H));
  p.tx=cl(q.x-nx*170,W); p.ty=cl(q.y-ny*170,H);
  p.sp=14; p.t=12;
  people.push(p);
};
$('sit').onclick=()=>{
  const q=ahead(130),da=Math.atan2(q.y-T.y,q.x-T.x),nx=-Math.sin(da),ny=Math.cos(da);
  const cl=(v,m)=>Math.max(30,Math.min(m-30,v));
  const p=mkWalker(cl(q.x+nx*70,W),cl(q.y+ny*70,H));
  p.tx=q.x; p.ty=q.y; p.sp=18; p.t=999;
  p.convertOnArrival=true;   // becomes a sitter on arrival, then waits 5 s
  people.push(p);
};
$('talk').onclick=()=>{
  const q=ahead(150),da=Math.atan2(q.y-T.y,q.x-T.x),nx=-Math.sin(da),ny=Math.cos(da);
  const cl=(v,m)=>Math.max(30,Math.min(m-30,v));
  const cx1=cl(q.x+nx*20,W),cy1=cl(q.y+ny*20,H);
  const cx2=cl(q.x-nx*20,W),cy2=cl(q.y-ny*20,H);
  people.push(mkTalker(cx1,cy1));
  people.push(mkTalker(cx2,cy2));
};

reset();loadMap();loadZones();requestAnimationFrame(loop);

