#!/usr/bin/env node
'use strict';
/**
 * Bench follow-me (2026-12-19), robot/pi/bench_follow.js with ONE REAL LiDAR: walk round it and watch the wheels
 * point at you, and "roll" toward you while you are more than 1.5 m away. PRETEND wheels for now (the CAN HAT isn't
 * fitted): their angle and speed are shown on a web page and printed once a second.
 *
 *   node tools/bench_follow.js --lidar /dev/serial/by-id/usb-Silicon_Labs_CP2102N...   (the C1; or /dev/ttyUSB0)
 *   node tools/bench_follow.js --lidar sim       a pretend LiDAR (pretend room, nobody in it: just a smoke test)
 *   options: --http 8791 (the page)  --frame new|current (wheel spots, frames.js)  --near 1.5  --max-speed 0.3
 *            --range 4 (ignore points farther than this, m)
 *            --mount low_fl  the LiDAR sits at that unit's spot on the frame (frames.js; default: the frame's centre)
 *            --yaw 0         which way its 0-degree mark points, degrees counter-clockwise from the desk's forward
 *   The page draws the frame and the desk top round it, your side (where you sit, the desk's -x) at the bottom.
 *
 * The LiDAR's 0-degree mark (the C1's cable side faces back) is the frame's front. Stop the desk app first: only
 * one program can read the LiDAR (sudo systemctl stop maxdesk-dryrun; start it again after).
 * Open http://<the Pi's address>:8791 on a phone or laptop. Ctrl+C to stop.
 */
const http = require('http');
const path = require('path');
const root = path.join(__dirname, '..');
const { createLidarBus } = require(path.join(root, 'robot/pi/lidar_bus'));
const { createBenchFollow } = require(path.join(root, 'robot/pi/bench_follow'));
const { rectModules } = require(path.join(root, 'robot/pi/swerve'));
const { getFrame } = require(path.join(root, 'robot/pi/frames'));

const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const PORT_ARG = arg('--lidar', ''), HTTP = +arg('--http', 8791), RANGE = +arg('--range', 4);
if (!PORT_ARG) { console.error('Give the LiDAR: --lidar /dev/ttyUSB0 (or its /dev/serial/by-id/... name), or --lidar sim'); process.exit(2); }
const FRAME = getFrame(arg('--frame', undefined));
const MODS = rectModules(FRAME.wheelbase, FRAME.trackWidth);
const bf = createBenchFollow({ modules: MODS, near: +arg('--near', 1.5), maxSpeed: +arg('--max-speed', 0.3) });

const MOUNT = arg('--mount', '') ? FRAME.lidars.find(u => u.name === arg('--mount', '')) : { x: 0, y: 0 };
if (!MOUNT) { console.error(`--mount: no LiDAR spot "${arg('--mount', '')}" (have: ${FRAME.lidars.map(u => u.name).join(', ')})`); process.exit(2); }
const YAW = +arg('--yaw', 0) * Math.PI / 180;
// lidar_bus turns each point into the desk frame from the unit's x, y, yaw (lidar_bus.js toDeskRays).
const unit = { name: 'bench', port: PORT_ARG === 'sim' ? '/dev/null' : PORT_ARG, layer: 'low', x: MOUNT.x, y: MOUNT.y, yaw: YAW, upsideDown: false };
const lidar = createLidarBus({ units: [unit], sim: PORT_ARG === 'sim', log: m => console.log(m) });

let last = { state: 'starting', wheels: MODS.map(() => ({ angle: 0, speed: 0 })), people: [] }, pts = [], lastScan = null;
const t0 = Date.now();
setInterval(() => {
  const rays = lidar.unitRays('bench');
  if (!rays || rays === lastScan) return;   // a new scan comes ~10 times a second
  lastScan = rays;
  pts = rays.filter(r => r[4] && Math.hypot(r[2] - r[0], r[3] - r[1]) <= RANGE).map(r => ({ x: r[2], y: r[3] }));
  last = bf.step(pts, (Date.now() - t0) / 1000);
}, 20);

const NAMES = ['FL', 'FR', 'RL', 'RR'];
setInterval(() => {
  const u = lidar.units()[0] || {};
  const age = Number.isFinite(u.ageMs) ? (u.ageMs / 1000).toFixed(1) + ' s' : 'none yet';
  const who = last.target ? `person #${last.target.id} ${last.dist.toFixed(2)} m at ${last.bearingDeg.toFixed(0)} deg` : 'nobody followed';
  const w = last.wheels.map((m, i) => `${NAMES[i]} ${(m.angle * 180 / Math.PI).toFixed(0)}deg ${m.speed.toFixed(2)}`).join('  ');
  console.log(`[${last.state}] ${who} | ${last.people.length} people | scan ${age} old, ${u.points || 0} pts${u.error ? ' ERROR ' + u.error : ''} | ${w}`);
}, 1000);

const PAGE = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Bench follow-me</title><style>body{margin:0;font:16px system-ui,sans-serif;background:#111;color:#eee}
#s{padding:10px 14px;font-size:18px}canvas{display:block;width:100vw;height:calc(100vh - 90px);touch-action:none}
small{color:#aaa;display:block;padding:0 14px}</style></head><body><div id="s">starting…</div>
<small>Bottom of the screen = your side (where you sit). Light box: the desk top; dark box: the frame; green dot: the LiDAR. Grey: what the LiDAR sees. Blue: people. Orange: the one it follows. Arrows: the 4 wheels (long = rolling). Rings every 1 m; the dashed ring is 1.5 m.</small>
<canvas id="c"></canvas><script>
const c=document.getElementById('c'),x=c.getContext('2d'),s=document.getElementById('s');
async function tick(){try{const d=await (await fetch('/state')).json();draw(d)}catch(e){s.textContent='no connection to the Pi'}setTimeout(tick,100)}
function draw(d){const W=c.width=c.clientWidth*devicePixelRatio,H=c.height=c.clientHeight*devicePixelRatio;const k=Math.min(W,H)/2/(d.range+0.3),cx=W/2,cy=H/2;
const P=(px,py)=>[cx-py*k,cy-px*k];x.clearRect(0,0,W,H);x.strokeStyle='#333';x.lineWidth=1;
for(let r=1;r<=d.range;r++){x.beginPath();x.arc(cx,cy,r*k,0,7);x.stroke()}
x.setLineDash([8,8]);x.strokeStyle='#777';x.beginPath();x.arc(cx,cy,d.near*k,0,7);x.stroke();x.setLineDash([]);
const box=(h,col,lw)=>{const[a,b]=P(h[0],h[1]),[e,f]=P(-h[0],-h[1]);x.strokeStyle=col;x.lineWidth=lw*devicePixelRatio;x.strokeRect(Math.min(a,e),Math.min(b,f),Math.abs(e-a),Math.abs(f-b))};
box(d.topHalf,'#c9a27a',2);box(d.frameHalf,'#8a8f98',3);
{const[a,b]=P(d.lidarAt.x,d.lidarAt.y);x.fillStyle='#3ddc84';x.beginPath();x.arc(a,b,7*devicePixelRatio,0,7);x.fill()}
x.fillStyle='#aaa';x.font=(13*devicePixelRatio)+'px system-ui';x.textAlign='center';{const[a,b]=P(-d.topHalf[0]-0.15,0);x.fillText('your side',a,b)}x.textAlign='left';
x.fillStyle='#888';for(const p of d.pts){const[a,b]=P(p.x,p.y);x.fillRect(a-1.5,b-1.5,3,3)}
for(const p of d.people){const[a,b]=P(p.x,p.y);const t=d.target&&d.target.id===p.id;x.fillStyle=t?'#ff8a2a':'#4aa3ff';x.beginPath();x.arc(a,b,t?14:10,0,7);x.fill();
x.fillStyle='#fff';x.font=(13*devicePixelRatio)+'px system-ui';x.fillText('#'+p.id,a+16,b+5)}
d.mods.forEach((m,i)=>{const w=d.wheels[i];const[a,b]=P(m.x,m.y);const L=(w.speed>0.01?40:18)*devicePixelRatio;
const ex=a-Math.sin(w.angle)*L,ey=b-Math.cos(w.angle)*L;x.strokeStyle=w.speed>0.01?'#ff8a2a':'#ddd';x.lineWidth=4*devicePixelRatio;
x.beginPath();x.moveTo(a,b);x.lineTo(ex,ey);x.stroke();x.fillStyle='#ddd';x.fillRect(a-5,b-5,10,10)});
const tx=d.target?('following #'+d.target.id+': '+d.dist.toFixed(2)+' m, '+Math.round(d.bearingDeg)+'°, wheels '+(d.speed>0?'rolling '+d.speed.toFixed(2)+' m/s':'pointing, not rolling')):'';
s.textContent=({looking:'Looking for someone (walk past within 3 m)',lost:'Lost you: holding still',pointing:'',driving:'',starting:'Starting…'}[d.state]||'')+tx+(d.lidarError?'  LiDAR: '+d.lidarError:'')}
tick()</script></body></html>`;

http.createServer((req, res) => {
  if (req.url === '/state') {
    const u = lidar.units()[0] || {};
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(JSON.stringify({ ...last, pts: pts.map(p => ({ x: +p.x.toFixed(3), y: +p.y.toFixed(3) })), mods: MODS, range: RANGE,
      lidarAt: { x: MOUNT.x, y: MOUNT.y }, frameHalf: [FRAME.wheelbase / 2 + 0.044, FRAME.trackWidth / 2 + 0.044], topHalf: [0.381, 0.61],
      near: +arg('--near', 1.5), lidarError: u.error || null }));
  } else { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(PAGE); }
}).listen(HTTP, () => console.log(`Bench follow-me, ${FRAME.label}, PRETEND wheels. Open http://<this Pi's address>:${HTTP}  (Ctrl+C stops)`));

const stop = () => { lidar.close(); process.exit(0); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);
