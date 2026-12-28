#!/usr/bin/env node
'use strict';
/**
 * One LiDAR and two, side by side, driving the same trips in a RECORDED office, as a page to watch (one HTML file, no server).
 *
 *   node tools/two_lidar_office.js office-map.json --route "7.6,-14.4 15.1,-14.9 ..." --out view.html
 *
 * --route: start, then each summon spot, metres in the app's room (x right, y NEGATIVE down). office-plan.json next to the map
 * is drawn too. The page holds the owner's floor plan: keep it off the public repo. What is pretend: see two_lidar_sim.js.
 */
const fs = require('fs'), os = require('os'), path = require('path'), { execFile } = require('child_process');
const sim = require('./two_lidar_sim'), { placePlan } = require('../robot/pi/office_plan'), { cleanMap } = require('../robot/pi/office_map');
const argv = process.argv.slice(2), opt = (n, d) => { const i = argv.indexOf(n); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };

function page(data) {
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>One LiDAR and two in the office</title>
<style>:root{color-scheme:dark}body{margin:0;background:#0f171c;color:#e6edf0;font:16px/1.45 system-ui,sans-serif;padding:16px}h1{font-size:20px;margin:0 0 4px}p{margin:0 0 12px;color:#a9b8bf}
.two{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr));gap:16px}h2{font-size:17px;margin:0 0 6px}canvas{width:100%;display:block;border-radius:8px;background:#121d23}
.say{min-height:26px;margin-top:6px;font-weight:600}.bad{color:#ff8a80}.good{color:#7fe0a3}.bar{display:flex;gap:12px;align-items:center;margin:14px 0;flex-wrap:wrap}
button,select{font:inherit;background:#22343d;color:inherit;border:1px solid #3c5560;border-radius:6px;padding:6px 14px}input{flex:1;min-width:160px}.key span{white-space:nowrap;margin-right:16px}.key i{display:inline-block;width:12px;height:12px;border-radius:50%;margin-right:6px;vertical-align:-1px}</style>
<h1>Your scanned office: one LiDAR and two, same trips</h1><p>Simulator. The person walks about 1.6 m (5 ft) behind the robot. Lighter floor = seen so far.</p>
<div class="two"><section><h2>One LiDAR (front-left)</h2><canvas id="c0" width="1000"></canvas><div class="say" id="s0"></div></section><section><h2>Two LiDARs (front-left and back-right)</h2><canvas id="c1" width="1000"></canvas><div class="say" id="s1"></div></section></div>
<div class="bar"><button id="play">Pause</button><select id="sp" aria-label="Speed"><option value="1">1x</option><option value="3" selected>3x</option><option value="8">8x</option></select><input id="t" type="range" min="0" value="0" step="1" aria-label="Time"><span id="clock"></span></div>
<p class="key"><span><i style="background:#4aa3ff"></i>front-left LiDAR</span><span><i style="background:#ff9d3c"></i>back-right LiDAR</span><span><i style="background:#7fe0a3"></i>person, seen</span><span><i style="background:#ff5b4d"></i>person, NOT seen</span><span><i style="background:#fff;border-radius:2px"></i>robot, line = front</span></p>
<script>const D=${JSON.stringify(data)};
const B=D.box,K=1000/(B[2]-B[0]),HH=Math.round((B[3]-B[1])*K),X=x=>(x-B[0])*K,Y=y=>(B[3]-y)*K,EY=[[.216,.216],[-.216,-.216]],COL=['74,163,255','255,157,60'],$=i=>document.getElementById(i);
const mk=()=>{const c=document.createElement('canvas');c.width=1000;c.height=HH;return c};
const base=mk();{const g=base.getContext('2d');g.fillStyle='#b9c7cd';for(const [i,j,n] of D.walls)g.fillRect(X(i*D.cell),Y((j+1)*D.cell-D.h),n*D.cell*K+.5,D.cell*K+.5)}
const names=mk();{const g=names.getContext('2d');g.font='600 17px system-ui';g.textAlign='center';for(const s of D.plan){if(!s.name)continue;const n=s.pts.length,x=X(s.pts.reduce((a,p)=>a+p[0],0)/n),y=Y(s.pts.reduce((a,p)=>a-p[1],0)/n),w=g.measureText(s.name).width;if(x-w/2<4||x+w/2>996||y<14||y>HH-14)continue;g.fillStyle='rgba(15,23,28,.6)';g.fillRect(x-w/2-5,y-13,w+10,20);g.fillStyle='#d3dfe4';g.fillText(s.name,x,y+3)}}
const V=D.runs.map((r,k)=>{$('c'+k).height=HH;return{r,g:$('c'+k).getContext('2d'),seen:mk(),upto:-1}});
function rays(f,u,fn){const [px,py,h]=f.p,c=Math.cos(h),s=Math.sin(h),[ex,ey]=EY[u],ox=px+ex*c-ey*s,oy=py+ex*s+ey*c;f.e[u].forEach((d,b)=>{if(d)fn(ox,oy,h+b*Math.PI/90,d/100)})}
function fan(g,f,u){g.beginPath();rays(f,u,(ox,oy,a,d)=>{g.moveTo(X(ox),Y(oy));g.lineTo(X(ox+d*Math.cos(a)),Y(oy+d*Math.sin(a)));g.lineTo(X(ox+d*Math.cos(a+.035)),Y(oy+d*Math.sin(a+.035)))});g.fill()}
function draw(v,k,n){const L=v.r.frames;n=Math.min(n,L.length-1);if(n<v.upto){v.seen.getContext('2d').clearRect(0,0,1000,HH);v.upto=-1}
 const sg=v.seen.getContext('2d');sg.fillStyle='#24404b';for(let i=v.upto+1;i<=n;i++)if(i%3===0||i===n)for(let u=0;u<L[i].e.length;u++)fan(sg,L[i],u);v.upto=n;
 const g=v.g,f=L[n];g.clearRect(0,0,1000,HH);g.drawImage(v.seen,0,0);
 for(let u=0;u<f.e.length;u++){g.fillStyle='rgba('+COL[u]+',.22)';fan(g,f,u)}g.drawImage(base,0,0);g.drawImage(names,0,0);
 for(let u=0;u<f.e.length;u++){g.fillStyle='rgb('+COL[u]+')';rays(f,u,(ox,oy,a,d)=>g.fillRect(X(ox+d*Math.cos(a+.017))-2,Y(oy+d*Math.sin(a+.017))-2,4,4))}
 const go=D.goals[f.g];g.strokeStyle='#fff';g.lineWidth=3;g.setLineDash([6,5]);g.beginPath();g.arc(X(go[0]),Y(go[1]),16,0,7);g.stroke();g.setLineDash([]);
 g.save();g.translate(X(f.p[0]),Y(f.p[1]));g.rotate(-f.p[2]);const h=.286*K;g.fillStyle='#fff';g.fillRect(-h,-h,2*h,2*h);g.strokeStyle='#fff';g.lineWidth=5;g.beginPath();g.moveTo(h,0);g.lineTo(h+16,0);g.stroke();for(let u=0;u<f.e.length;u++){g.fillStyle='rgb('+COL[u]+')';g.beginPath();g.arc(EY[u][0]*K,-EY[u][1]*K,6,0,7);g.fill()}g.restore();
 g.fillStyle=f.s?'#7fe0a3':'#ff5b4d';g.strokeStyle='#0f171c';g.lineWidth=3;g.beginPath();g.arc(X(f.w[0]),Y(f.w[1]),.22*K,0,7);g.fill();g.stroke();
 let lost=0;for(let i=0;i<=n;i++)if(!L[i].s)lost++;const e=$('s'+k);e.className='say '+(f.s?'good':'bad');e.textContent=(f.s?'Sees the person.':"CAN'T SEE the person.")+' Out of sight so far: '+(lost*D.dt).toFixed(0)+' s'}
let t=0,on=true,last=0;const N=Math.max(...D.runs.map(r=>r.frames.length)),bar=$('t');bar.max=N-1;
function show(){V.forEach((v,k)=>draw(v,k,Math.floor(t)));bar.value=Math.floor(t);$('clock').textContent=(t*D.dt).toFixed(0)+' s of '+((N-1)*D.dt).toFixed(0)+' s'}
$('play').onclick=()=>{on=!on;if(on&&t>=N-1)t=0;$('play').textContent=on?'Pause':'Play'};bar.oninput=()=>{t=+bar.value;on=false;$('play').textContent='Play';show()};
requestAnimationFrame(function loop(n){const d=Math.min(.1,(n-last)/1000);last=n;if(on){const b=Math.floor(t);t=Math.min(N-1,t+d/D.dt*+$('sp').value);if(Math.floor(t)!==b)show();if(t>=N-1){on=false;$('play').textContent='Play'}}requestAnimationFrame(loop)});show();</script></html>`;
}

function main() {
  const file = argv[0], stops = opt('--route', '').split(/\s+/).filter(Boolean).map(s => s.split(',').map(Number)), out = opt('--out', '');
  if (!file || stops.length < 2 || !stops.every(s => s.length === 2 && s.every(Number.isFinite))) { console.error('usage: node tools/two_lidar_office.js office-map.json --route "x,y x,y ..." --out view.html'); process.exit(2); }
  const units = { one: [sim.FIRST], two: [sim.FIRST, sim.SECOND] }, job = opt('--job', '');
  if (job) {   // one run, in its own process
    const [n, seed] = job.split(':'), o = sim.office(units[n], file, { stops, seed: +seed, keep: seed === '1' });
    fs.writeFileSync(out, JSON.stringify({ ...o, lines: undefined, grid: seed === '1' && n === 'one' ? { ...o.grid, wall: [...o.grid.wall] } : undefined })); return;
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maxdesk-two-')), jobs = ['one:1', 'two:1', 'one:2', 'two:2', 'one:3', 'two:3'], res = {}; let next = 0;
  const go = () => { if (next >= jobs.length) return; const j = jobs[next++], f = path.join(dir, j.replace(':', '-') + '.json');
    execFile(process.execPath, [__filename, file, '--route', opt('--route', ''), '--job', j, '--out', f], e => { if (e) { console.error(e.message); process.exit(1); } res[j] = JSON.parse(fs.readFileSync(f, 'utf8')); fs.unlinkSync(f); go(); if (Object.keys(res).length === jobs.length) done(); }); };
  for (let i = 0; i < Math.max(1, Math.min(4, os.cpus().length - 2)); i++) go();
  function done() {
    fs.rmdirSync(dir);
    for (const n of ['one', 'two']) { const R = [1, 2, 3].map(k => res[`${n}:${k}`]), f = (k, d = 1) => R.map(r => r[k].toFixed(d)).join(' / ');
      console.log(`${n} (3 tries): arrived ${f('arrived', 0)} of ${R[0].of}, contacts ${f('contacts', 0)}, person out of sight ${f('unseen')} s of ${R[0].total.toFixed(0)}, longest ${f('longest')} s, map off by at most ${f('worst', 2)} m, floor seen ${f('floor', 0)} m2`); }
    if (!out) return;
    const a = res['one:1'], g = a.grid, all = [...a.frames, ...res['two:1'].frames].map(f => f.p), walls = [];
    for (let j = 0; j < g.h; j++) for (let i = 0; i < g.w; i++) if (g.wall[j * g.w + i]) { let n = 1; while (i + n < g.w && g.wall[j * g.w + i + n]) n++; walls.push([i, j, n]); i += n; }
    const lim = (k, s) => (s < 0 ? Math.min(...all.map(p => p[k])) : Math.max(...all.map(p => p[k]))) + s * 4, box = [Math.max(0, lim(0, -1)), Math.max(-20, lim(1, -1)), Math.min(32, lim(0, 1)), Math.min(0, lim(1, 1))].map(v => +v.toFixed(2));
    let plan = []; const pf = path.join(path.dirname(path.resolve(file)), 'office-plan.json');
    if (fs.existsSync(pf)) try { plan = placePlan(JSON.parse(fs.readFileSync(pf, 'utf8')), cleanMap(JSON.parse(fs.readFileSync(file, 'utf8'))).saved, a.place).filter(s => s.name); } catch (e) { console.log('floor plan left out: ' + e.message); }
    fs.writeFileSync(out, page({ box, walls, cell: g.cell, h: 20, plan, goals: stops.slice(1), dt: 0.24, runs: [a, res['two:1']].map(r => ({ frames: r.frames })) }));
    console.log('Open ' + out);
  }
}
main();
