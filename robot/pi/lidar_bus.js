'use strict';

/**
 * The desk's LiDARs (4x RPLIDAR C1) for pi_io.js: runs lidar_rplidar.py, which reads the USB serial ports, and turns
 * every point into the desk's frame (metres, +x forward, +y left) using where and which way round each unit is
 * mounted.
 *
 *   const lidar = createLidarBus();                 // the desk's four units (DESK_LIDARS), or { sim: true }
 *   createPiIO({ bus, lidar, ... })                 // pi_io calls lidar.read()
 *   lidar.read()      -> { rays: [[ox, oy, ex, ey, 1], ...], ageMs, seq }   the LOW pair: mapping and position
 *   lidar.readUpper() -> the same for the pair under the desk top (tables, counters): obstacles only, never mapping
 *   lidar.units()     -> per unit: { name, layer, ageMs, points, ignored, error } (the app shows it per LiDAR)
 *
 * ageMs is the age of the OLDEST unit in that layer (Infinity until every unit has sent a scan), so one silent
 * LiDAR makes the runtime hold the wheels (scan older than 0.3 s) and then report a fault (2 s), as for one.
 *
 * Mounting, per unit: x, y = position in the desk frame (m); yaw = which way the unit's 0-degree mark points
 * (radians, counter-clockwise from desk forward); upsideDown = hung under the desk top (it then turns the other way
 * as seen from above). RPLIDAR angles go clockwise seen from the top of the unit.
 *
 * ignore (optional, per unit): angle sectors where the unit sees the DESK ITSELF (legs, posts, a nearby motor), in
 * the unit's own degrees (as it reports them, 0-360 clockwise), e.g. "ignore": [[100, 160], [350, 15, 0.45]].
 * [from, to] drops every point between the two angles, going clockwise from `from` (so [350, 15] covers 0). An
 * optional third number is a range in metres: only points closer than it are dropped, so something further out
 * that shows through a gap is still seen (prefer this). Find the sectors with `node tools/lidar_check.js --find-ignore`
 * and nothing around the desk. Not by "inside the desk outline": bay watch needs the points inside the open bay.
 * A unit may not ignore half its turn or more (it would be blind there): that is refused when the bus starts.
 */

const { spawn } = require('child_process');
const path = require('path');

const HELPER = path.join(__dirname, 'lidar_rplidar.py');
const nowMs = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());

// The planned layout (docs/HANDOFF.md, 2026-11): low pair on the frame beside the modules, ~10 in up; upper pair hung
// under the desk top on the other two corners. MEASURE each one's centre and 0-degree direction when mounted.
const DESK_LIDARS = [
  { name: 'low_fl', port: '/dev/lidar_low_fl', layer: 'low', x: -0.254, y: 0.572, yaw: 0, upsideDown: false },
  { name: 'low_br', port: '/dev/lidar_low_br', layer: 'low', x: 0.254, y: -0.572, yaw: 0, upsideDown: false },
  { name: 'high_fr', port: '/dev/lidar_high_fr', layer: 'high', x: -0.300, y: -0.528, yaw: 0, upsideDown: true },
  { name: 'high_bl', port: '/dev/lidar_high_bl', layer: 'high', x: 0.300, y: 0.528, yaw: 0, upsideDown: true }
];

const MAX_IGNORE_DEG = 180;   // a unit ignoring this much of its turn is a settings mistake, not the desk's legs

/**
 * A unit's "ignore" setting -> [{ from, span, maxD }] (degrees, from in 0..360, span clockwise; maxD = Infinity when no
 * range is given). Throws on anything malformed, so a typo in desk.json stops the desk at start-up with a clear message
 * instead of hiding obstacles or silently filtering nothing.
 */
function parseIgnore(name, list) {
  if (list === undefined || list === null) return [];
  const bad = msg => new Error(`LiDAR ${name}: "ignore" ${msg}. Expected e.g. [[100, 160], [350, 15, 0.45]] (degrees clockwise, optional range in m).`);
  if (!Array.isArray(list)) throw bad('must be a list of sectors');
  const out = list.map((s, i) => {
    if (!Array.isArray(s) || (s.length !== 2 && s.length !== 3) || !s.every(v => typeof v === 'number' && Number.isFinite(v))) {
      throw bad(`sector ${i + 1} (${JSON.stringify(s)}) is not [from, to] or [from, to, range]`);
    }
    if (s.length === 3 && !(s[2] > 0)) throw bad(`sector ${i + 1}: the range must be more than 0 m`);
    const from = ((s[0] % 360) + 360) % 360, to = ((s[1] % 360) + 360) % 360;
    const span = ((to - from) + 360) % 360;
    if (span === 0) throw bad(`sector ${i + 1}: from and to are the same angle`);
    return { from, span, maxD: s.length === 3 ? s[2] : Infinity };
  });
  const total = out.reduce((t, s) => t + s.span, 0);
  if (total >= MAX_IGNORE_DEG) throw bad(`covers ${Math.round(total)} degrees in total: a unit may ignore less than ${MAX_IGNORE_DEG}`);
  return out;
}

/** True if a point at unit angle a (degrees) and distance d (m) falls in one of the parsed ignore sectors. */
function ignored(sectors, a, d) {
  if (!sectors.length) return false;
  const n = ((a % 360) + 360) % 360;
  for (const s of sectors) if (d < s.maxD && ((n - s.from) + 360) % 360 <= s.span) return true;
  return false;
}

/**
 * One unit's [angle_deg (clockwise, unit), distance_m] points -> rays in the desk frame, without the points in its
 * ignore sectors (pass sectors from parseIgnore; omitted = parse u.ignore).
 */
function toDeskRays(u, pts, sectors = parseIgnore(u.name, u.ignore)) {
  const rays = [];
  const sgn = u.upsideDown ? 1 : -1;   // clockwise seen from above = negative angle; upside down it is reversed
  for (const p of pts) {
    const a = +p[0], d = +p[1];
    if (!Number.isFinite(a) || !(d > 0)) continue;
    if (ignored(sectors, a, d)) continue;
    const th = (u.yaw || 0) + sgn * a * Math.PI / 180;
    rays.push([u.x, u.y, u.x + d * Math.cos(th), u.y + d * Math.sin(th), 1]);
  }
  return rays;
}

/**
 * Suggest a unit's ignore sectors from scans taken with NOTHING around the desk (tools/lidar_check.js --find-ignore):
 * whatever is closer than `near` metres is then the desk itself. scans = raw scans ([[angle_deg, distance_m], ...]).
 * A 1-degree slot counts if something was that close in at least `minFrac` of the scans (one stray point does not);
 * slots up to `gap` degrees apart join into one sector; each sector is widened by `pad` degrees on both sides and gets
 * a range of the farthest close point + `margin`, rounded up to the cm. Returns [[from, to, range], ...] in degrees.
 */
function findIgnoreSectors(scans, { near = 0.4, minFrac = 0.3, gap = 3, pad = 2, margin = 0.05 } = {}) {
  const counts = new Array(360).fill(0), far = new Array(360).fill(0);
  let n = 0;
  for (const pts of scans) {
    if (!Array.isArray(pts)) continue;
    n++;
    const seen = new Set();
    for (const p of pts) {
      const a = +p[0], d = +p[1];
      if (!Number.isFinite(a) || !(d > 0) || d >= near) continue;
      const b = Math.floor(((a % 360) + 360) % 360) % 360;
      seen.add(b); far[b] = Math.max(far[b], d);
    }
    for (const b of seen) counts[b]++;
  }
  if (!n) return [];
  const need = Math.max(1, Math.ceil(minFrac * n));
  const hit = counts.map(c => c >= need);
  if (!hit.some(Boolean)) return [];
  const cm = m => Math.ceil(m * 100 - 1e-6) / 100;   // round up to the cm (minus float noise: 0.35 stays 0.35)
  if (hit.every(Boolean)) return [[0, 359.9, cm(Math.max(...far) + margin)]];
  // Runs of hit slots around the circle, starting just after an empty slot so a run across 0 stays whole.
  const start = hit.indexOf(false);
  const runs = [];
  for (let k = 1; k <= 360; k++) {
    const b = (start + k) % 360;
    if (!hit[b]) continue;
    const last = runs[runs.length - 1];
    const prev = (b + 359) % 360;
    if (last && (hit[prev] || ((b - last.end + 360) % 360) <= gap + 1)) last.end = b;
    else runs.push({ begin: b, end: b });
  }
  if (runs.length > 1) {   // the last run may come within `gap` of the first one across the start
    const first = runs[0], last = runs[runs.length - 1];
    if (((first.begin - last.end + 360) % 360) <= gap + 1) { first.begin = last.begin; runs.pop(); }
  }
  return runs.map(r => {
    let d = 0;
    for (let b = r.begin; ; b = (b + 1) % 360) { d = Math.max(d, far[b]); if (b === r.end) break; }
    const from = ((r.begin - pad) % 360 + 360) % 360, to = (r.end + 1 + pad) % 360;
    return [from, to, cm(d + margin)];
  }).sort((p, q) => p[0] - q[0]);
}

function createLidarBus({ units = DESK_LIDARS, sim = false, baud = 460800, python = 'python3', spawnImpl = spawn,
  onError = null, log = () => {} } = {}) {
  const byName = new Map(units.map(u => [u.name, { ...u, sectors: parseIgnore(u.name, u.ignore), scan: null, raw: null,
    at: -Infinity, points: 0, ignoredPts: 0, error: null }]));
  const seqs = { low: 0, high: 0 };
  let alive = true, buf = '';

  function line(text) {
    if (!text.trim()) return;
    let m; try { m = JSON.parse(text); } catch (_) { return; }
    if (m.ready) return;
    const u = m.unit && byName.get(m.unit);
    if (m.error) { if (u) u.error = m.error; log(`LiDAR ${m.unit || ''}: ${m.error}`); if (onError) onError(m.unit, m.error); return; }
    if (!u || !Array.isArray(m.pts)) return;
    u.scan = toDeskRays(u, m.pts, u.sectors); u.raw = m.pts; u.points = m.pts.length; u.at = nowMs(); u.error = null;
    u.ignoredPts = u.sectors.length ? m.pts.filter(p => +p[1] > 0 && ignored(u.sectors, +p[0], +p[1])).length : 0;
    seqs[u.layer] = (seqs[u.layer] || 0) + 1;
  }

  let child = null;
  if (spawnImpl) {
    const args = ['-B', HELPER, '--baud', String(baud), ...(sim ? ['--sim'] : []),
      ...units.flatMap(u => ['--unit', `${u.name}=${sim ? '' : u.port}`])];
    child = spawnImpl(python, args, { stdio: ['pipe', 'pipe', 'inherit'] });
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', chunk => { buf += chunk; let i; while ((i = buf.indexOf('\n')) >= 0) { line(buf.slice(0, i)); buf = buf.slice(i + 1); } });
    child.on('exit', code => { alive = false; log(`LiDAR helper stopped (exit ${code})`); if (onError) onError(null, 'LiDAR helper stopped'); });
    child.on('error', e => { alive = false; log(`cannot start the LiDAR helper: ${e.message}`); if (onError) onError(null, e.message); });
  }

  function layer(name) {
    const us = [...byName.values()].filter(u => u.layer === name);
    if (!us.length) return null;
    const t = nowMs(), age = alive ? Math.max(...us.map(u => t - u.at)) : Infinity;
    return { rays: us.flatMap(u => u.scan || []), ageMs: age, seq: seqs[name] };
  }

  return {
    read() { return layer('low'); },
    readUpper() { return layer('high'); },
    units() { const t = nowMs(); return [...byName.values()].map(u => ({ name: u.name, layer: u.layer, ageMs: t - u.at, points: u.points, ignored: u.ignoredPts, error: u.error })); },
    /** A unit's last scan as it came from the LiDAR (unit angles, before mounting and ignore sectors), or null. */
    rawScan(name) { const u = byName.get(name); return u ? u.raw : null; },
    /** A unit's last scan in the desk frame (after its ignore sectors), or null. */
    unitRays(name) { const u = byName.get(name); return u ? u.scan : null; },
    close() { alive = false; if (child) { try { child.stdin.end(); } catch (_) { /* gone */ } } },
    get alive() { return alive; },
    _line: line   // tests
  };
}

module.exports = { createLidarBus, toDeskRays, parseIgnore, ignored, findIgnoreSectors, DESK_LIDARS, HELPER, MAX_IGNORE_DEG };
