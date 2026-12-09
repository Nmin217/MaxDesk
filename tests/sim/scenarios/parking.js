function parkTest(ux,uy){
  __seed=21;reset();user.x=ux;user.y=uy;active=true;rp=0;
  const dt=1/60;let t=0,coll=0,inside=false,doneAt=null,arrivedAt=null;
  while(t<150){update(dt);t+=dt;
    const c=trueCollision();if(c.length&&!inside){inside=true;coll++}else if(!c.length)inside=false;
    if(!active&&arrivedAt===null&&$('st').textContent.length)arrivedAt=t;
    if(!active&&parkTh===null&&arrivedAt!==null&&t>arrivedAt+0.1){doneAt=t;break}
  }
  if(doneAt===null)return {user:[ux,uy],result:'did not finish',status:$('st').textContent.slice(0,45),collisions:coll};
  const long=Math.round(((T.th*180/Math.PI)%180+180)%180),horiz=Math.min(long,180-long);
  const toUser=Math.atan2(uy-T.y,ux-T.x),kb=T.th+Math.PI/2;           // keyboard-side direction
  let d=Math.abs(((kb-toUser+Math.PI)%(2*Math.PI)+2*Math.PI)%(2*Math.PI)-Math.PI)*180/Math.PI;
  return {user:[ux,uy],doneAt:+doneAt.toFixed(1),deskPos:[Math.round(T.x),Math.round(T.y)],tableOffHorizontalDeg:horiz,keyboardFacesUserWithinDeg:Math.round(d),collisions:coll};
}
for(const [x,y] of [[700,430],[400,450],[740,230],[120,250],[720,50],[90,440]])console.log(JSON.stringify(parkTest(x,y)));

// Standing right beside the desk (inside the circle its corners sweep when it turns): it must not turn at all.
{__seed=21;reset();const th0=T.th;user.x=HOME.x+35;user.y=HOME.y;active=true;rp=0;
 for(let t=0;t<5;t+=1/60)update(1/60);
 const ok=Math.abs(T.th-th0)<.05&&/right beside/.test($('st').textContent);
 console.log(JSON.stringify({user:'right beside the desk',turnedDeg:Math.round((T.th-th0)*180/Math.PI),result:ok?'stayed put':'did not stay put'}))}
