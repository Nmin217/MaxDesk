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
 *   lidar.units()     -> per unit: { name, layer, ageMs, points, error }
 *
 * ageMs is the age of the OLDEST unit in that layer (Infinity until every unit has sent a scan), so one silent
 * LiDAR makes the runtime hold the wheels (scan older than 0.3 s) and then report a fault (2 s), as for one.
 *
 * Mounting, per unit: x, y = position in the desk frame (m); yaw = which way the unit's 0-degree mark points
 * (radians, counter-clockwise from desk forward); upsideDown = hung under the desk top (it then turns the other way
 * as seen from above). RPLIDAR angles go clockwise seen from the top of the unit.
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

/** One unit's [angle_deg (clockwise, unit), distance_m] points -> rays in the desk frame. */
function toDeskRays(u, pts) {
  const rays = [];
  const sgn = u.upsideDown ? 1 : -1;   // clockwise seen from above = negative angle; upside down it is reversed
  for (const p of pts) {
    const a = +p[0], d = +p[1];
    if (!Number.isFinite(a) || !(d > 0)) continue;
    const th = (u.yaw || 0) + sgn * a * Math.PI / 180;
    rays.push([u.x, u.y, u.x + d * Math.cos(th), u.y + d * Math.sin(th), 1]);
  }
  return rays;
}

function createLidarBus({ units = DESK_LIDARS, sim = false, baud = 460800, python = 'python3', spawnImpl = spawn,
  onError = null, log = () => {} } = {}) {
  const byName = new Map(units.map(u => [u.name, { ...u, scan: null, at: -Infinity, points: 0, error: null }]));
  const seqs = { low: 0, high: 0 };
  let alive = true, buf = '';

  function line(text) {
    if (!text.trim()) return;
    let m; try { m = JSON.parse(text); } catch (_) { return; }
    if (m.ready) return;
    const u = m.unit && byName.get(m.unit);
    if (m.error) { if (u) u.error = m.error; log(`LiDAR ${m.unit || ''}: ${m.error}`); if (onError) onError(m.unit, m.error); return; }
    if (!u || !Array.isArray(m.pts)) return;
    u.scan = toDeskRays(u, m.pts); u.points = m.pts.length; u.at = nowMs(); u.error = null;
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
    units() { const t = nowMs(); return [...byName.values()].map(u => ({ name: u.name, layer: u.layer, ageMs: t - u.at, points: u.points, error: u.error })); },
    close() { alive = false; if (child) { try { child.stdin.end(); } catch (_) { /* gone */ } } },
    get alive() { return alive; },
    _line: line   // tests
  };
}

module.exports = { createLidarBus, toDeskRays, DESK_LIDARS, HELPER };
