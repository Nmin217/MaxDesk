#!/usr/bin/env node
'use strict';
/**
 * Replay a Follow recording (pi_bench --record) through the office-map builder (robot/pi/slam.js) and draw the map.
 *
 *   node tools/slam_replay.js run8.jsonl [--out map.svg] [--odom-only] [--lidar-at 0.216,0.216]
 *
 * Prints how well each LiDAR turn fitted the map (higher = crisper walls) and writes an SVG: grey = free floor,
 * black = walls/things, orange line = the path the robot drove. --odom-only draws the map from the wheels alone,
 * to compare (smeared, doubled walls = the wheels drifted).
 */
const fs = require('fs'), path = require('path');
const { createSlam } = require(path.join(__dirname, '..', 'robot', 'pi', 'slam.js'));

function replay(lines, { odomOnly = false, origin = { x: 0.216, y: 0.216 } } = {}) {
  const slam = createSlam(odomOnly ? { searchM: 0, searchDeg: 0, minScore: -1 } : {});
  const trail = [];
  let sum = 0, n = 0, bad = 0;
  const t0 = Date.now();
  for (const d of lines) {
    if (!d.pose || !d.pts) continue;
    const r = odomOnly ? slam.update(d.pts.map(([x, y]) => ({ x, y })), d.pose, d.t, origin)
      : slam.update(d.pts.map(([x, y]) => ({ x, y })), d.pose, d.t, origin);
    trail.push(r.pose);
    if (slam.turns > 20) { sum += r.score; n++; if (!r.matched) bad++; }
  }
  return { slam, trail, fit: n ? sum / n : 0, bad, n, msPerTurn: (Date.now() - t0) / Math.max(1, trail.length) };
}

function svg(slam, trail, scale = 60) {
  const im = slam.image();
  const W = im.w, H = im.h, px = scale * im.cell;
  let rects = '';
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const c = im.cells[j * W + i];
    if (c === '0') continue;
    // map +y up on screen
    rects += `<rect x="${(i * px).toFixed(1)}" y="${((H - 1 - j) * px).toFixed(1)}" width="${px.toFixed(1)}" height="${px.toFixed(1)}" fill="${c === '2' ? '#111' : '#ddd'}"/>`;
  }
  const P = p => [((p.x - im.x0) / im.cell * px).toFixed(1), ((H - (p.y - im.y0) / im.cell) * px).toFixed(1)];
  const line = trail.filter((_, k) => k % 3 === 0).map(p => P(p).join(',')).join(' ');
  const [sx, sy] = P(trail[0] || { x: 0, y: 0 });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W * px}" height="${H * px}" style="background:#9aa">${rects}` +
    `<polyline points="${line}" fill="none" stroke="#ff8a2a" stroke-width="3"/><circle cx="${sx}" cy="${sy}" r="7" fill="#2a8"/></svg>`;
}

if (require.main === module) {
  const argv = process.argv.slice(2);
  const file = argv.find(a => !a.startsWith('--'));
  const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
  if (!file) { console.error('usage: node tools/slam_replay.js recording.jsonl [--out map.svg] [--odom-only]'); process.exit(2); }
  const at = opt('--lidar-at', '0.216,0.216').split(',').map(Number);
  const lines = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
  const r = replay(lines, { odomOnly: argv.includes('--odom-only'), origin: { x: at[0], y: at[1] } });
  const out = opt('--out', file.replace(/\.jsonl$/, argv.includes('--odom-only') ? '-odom.svg' : '-map.svg'));
  fs.writeFileSync(out, svg(r.slam, r.trail));
  console.log(`${path.basename(file)}: ${r.trail.length} turns, fit ${(r.fit * 100).toFixed(0)}%, ${r.bad} not added, ` +
    `${r.msPerTurn.toFixed(1)} ms/turn here. Map: ${out}`);
}

module.exports = { replay, svg };
