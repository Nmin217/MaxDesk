'use strict';
/**
 * Where is the thing the owner carries? (2026-12-30) UWB radio boards on the robot (3 or more, NOT in one line) measure
 * the distance to a small tracker, or an iPhone app measures the distance to each board and sends them over the WiFi.
 * Both are the same thing here: distances to known spots on the robot.
 *
 *   const uwb = createUwb({ anchors: [{ name: 'A', x, y }, ...], now, pose });   x forward, y left, metres from the centre
 *   uwb.add('tracker' | 'phone', 'A', metres)     one distance
 *   uwb.choose('tracker' | 'phone' | 'off')       whom to follow (the drive page)
 *   uwb.where()  -> undefined = off; null = on but not heard; { x, y, dist, err } robot frame now
 *   uwb.status() -> for the page
 *   readBoards({ units: [{ name, port }], uwb, log })    the boards' USB ports (Linux)
 *   parseUnits('port@x,y;port@x,y;port@x,y')
 *
 * One board is good to ~10 cm in distance, but the boards sit under 1 m apart, so the DIRECTION is only good to 5-15
 * degrees. So UWB says WHO (bench_follow.js picks the LiDAR person who fits) and the LiDAR says exactly WHERE.
 * NOT TRIED ON REAL BOARDS YET. The line format is from people reading Qorvo's DWM3001CDK CLI source (forum.qorvo.com
 * 22984), and whether the board on the ROBOT prints the distance, or only the one carried, must be seen on the first pair.
 */
const WHO = ['tracker', 'phone'], KEEP_S = 0.6, FRESH_S = 1, MAX_M = 50;

function createUwb({ anchors, now, pose = () => null, dz = 0.7 }) {   // dz: the tag is carried about this much higher than the boards
  if (!Array.isArray(anchors) || anchors.length < 3) throw new Error('UWB: needs 3 boards on the robot (2 cannot tell left from right)');
  const a = anchors[0]; let spread = 0;
  for (const b of anchors) for (const c of anchors) spread = Math.max(spread, Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)));
  if (!(spread > 0.05)) throw new Error('UWB: the boards are in one line or too close together: spread them out in a triangle');
  const spot = new Map(anchors.map(q => [q.name, q])), got = { tracker: [], phone: [] };
  let who = 'tracker', cache = null, cacheT = -1;

  function add(src, name, m) {
    const q = spot.get(name), t = now();
    if (!got[src] || !q || typeof m !== 'number' || !(m > 0 && m < MAX_M)) return false;
    const P = pose() || { x: 0, y: 0, h: 0 }, c = Math.cos(P.h), s = Math.sin(P.h);
    // kept in the ROOM, so distances taken while the robot turns still fit together
    got[src].push({ t, name, X: P.x + q.x * c - q.y * s, Y: P.y + q.x * s + q.y * c, r: Math.sqrt(Math.max(0.01, m * m - dz * dz)) });
    while (got[src].length > 200 || (got[src].length && t - got[src][0].t > KEEP_S)) got[src].shift();
    cacheT = -1;
    return true;
  }

  function solve(L) {
    const cx = L.reduce((k, q) => k + q.X, 0) / L.length, cy = L.reduce((k, q) => k + q.Y, 0) / L.length, R = L.reduce((k, q) => k + q.r, 0) / L.length;
    let best = null;
    for (let k = 0; k < 8; k++) {
      let x = cx + R * Math.cos(k * Math.PI / 4), y = cy + R * Math.sin(k * Math.PI / 4), cost = 0;
      for (let i = 0; i < 12; i++) {
        let xx = 1e-6, xy = 0, yy = 1e-6, gx = 0, gy = 0; cost = 0;
        for (const q of L) {
          const dx = x - q.X, dy = y - q.Y, d = Math.hypot(dx, dy) || 1e-6, e = d - q.r, w = Math.abs(e) > 0.2 ? 0.2 / Math.abs(e) : 1, ux = dx / d, uy = dy / d;   // w: a bounced reading counts less
          xx += w * ux * ux; xy += w * ux * uy; yy += w * uy * uy; gx += w * e * ux; gy += w * e * uy; cost += w * e * e;
        }
        const D = xx * yy - xy * xy; if (!(Math.abs(D) > 1e-9)) break;
        let sx = (yy * gx - xy * gy) / D, sy = (xx * gy - xy * gx) / D; const n = Math.hypot(sx, sy), k2 = n > 1 ? 1 / n : 1;
        x -= sx * k2; y -= sy * k2; if (n < 1e-4) break;
      }
      if (!best || cost < best.cost) best = { x, y, cost };
    }
    return { x: best.x, y: best.y, err: Math.sqrt(best.cost / L.length) };
  }

  function fix(src) {
    const t = now(), L = got[src].filter(q => t - q.t <= KEEP_S);
    if (new Set(L.map(q => q.name)).size < 3) return null;
    const f = solve(L); if (!(f.err < 0.5)) return null;   // the distances do not fit one spot
    const P = pose() || { x: 0, y: 0, h: 0 }, c = Math.cos(P.h), s = Math.sin(P.h), dx = f.x - P.x, dy = f.y - P.y, x = dx * c + dy * s, y = -dx * s + dy * c;
    return { x, y, dist: Math.hypot(x, y), err: f.err };
  }

  return {
    add, fix,
    /** a phone's message: { A: 2.31, B: 2.5, C: 2.9 } */
    addAll(src, msg) { let n = 0; if (msg && typeof msg === 'object') for (const q of anchors) if (add(src, q.name, msg[q.name])) n++; return n; },
    choose(w) { if (w !== 'off' && !WHO.includes(w)) return false; who = w; cacheT = -1; return true; },
    get who() { return who; },
    where() { if (who === 'off') return undefined; if (cacheT !== now()) { cache = fix(who); cacheT = now(); } return cache; },
    status() {
      const t = now(), heard = {}; for (const w of WHO) heard[w] = [...new Set(got[w].filter(q => t - q.t < FRESH_S).map(q => q.name))].sort();
      const f = this.where(); return { who, heard, boards: anchors.map(q => q.name), at: f ? { x: +f.x.toFixed(2), y: +f.y.toFixed(2) } : null };
    }
  };
}

/** Good distances (metres) in one line of the board's output; a failed one has another status and no distance. */
function parseLine(line) {
  const out = [];
  for (const m of String(line).matchAll(/\[([^\[\]]*(?:\[(?:cm|dBm)\][^\[\]]*)*)\]/g)) {
    const d = /distance\[cm\]\s*=\s*(-?\d+(?:\.\d+)?)/.exec(m[1]);
    if (d && /status\s*=\s*"SUCCESS"/.test(m[1]) && +d[1] > 0) out.push(+d[1] / 100);
  }
  return out;
}

function parseUnits(text) {
  return String(text).split(';').filter(Boolean).map((u, i) => {
    const k = u.lastIndexOf('@'), at = u.slice(k + 1).split(',').map(Number);
    if (k < 1 || at.length !== 2 || !at.every(Number.isFinite)) throw new Error(`--uwb: "${u}" should be port@x,y`);
    return { name: String.fromCharCode(65 + i), port: u.slice(0, k), x: at[0], y: at[1] };
  });
}

/** Reads the boards. Each has its own small 'cat', so a dead USB port can not hold up the driving program. */
function readBoards({ units, uwb, log = () => {}, spawn = require('child_process').spawn, retryMs = 3000 }) {
  const kids = new Map(), said = new Set(); let closed = false;
  function open(u) {
    if (closed) return;
    const p = spawn('sh', ['-c', 'stty -F "$0" 115200 raw -echo && exec cat "$0"', u.port], { stdio: ['ignore', 'pipe', 'ignore'] });
    let buf = '', over = false; kids.set(u.name, p);
    p.stdout.on('data', d => {
      buf = (buf + d).slice(-4000); const L = buf.split(/[\r\n]+/); buf = L.pop();
      for (const l of L) for (const m of parseLine(l)) if (uwb.add('tracker', u.name, m) && said.delete(u.name)) log(`UWB board ${u.name} is back.`);
    });
    const end = () => { if (over || closed) return; over = true; if (!said.has(u.name)) { said.add(u.name); log(`UWB board ${u.name} (${u.port}) is not there: trying again.`); } setTimeout(() => open(u), retryMs); };
    p.on('error', end); p.on('close', end);
  }
  units.forEach(open);
  return { close() { closed = true; for (const p of kids.values()) try { p.kill(); } catch (_) { /* gone */ } } };
}

module.exports = { createUwb, parseLine, parseUnits, readBoards };
