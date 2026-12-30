'use strict';
/**
 * A pretend room for end-to-end tests of the Pi stack (runtime -> brain in hardware mode -> pi_io -> SPARK bus).
 * The "true" desk moves by what the fake SPARKs ACTUALLY did (with wheel slip the encoders don't see), and two
 * fake LiDARs ray-cast from the true position. The software under test never sees the true position: only
 * encoder counts and LiDAR rays, as on the real desk.
 *
 * Frame: IO field (io.js), metres, x right, y up. The simulator's test room maps to x 0..16, y -10..0
 * (sim px * 0.02, y flipped). Desk frame: +x forward, +y left.
 */
const S = require('../../robot/pi/swerve');

const PX = 0.02;
const pxRect = (x, y, w, h) => ({ x0: x * PX, x1: (x + w) * PX, y0: -(y + h) * PX, y1: -y * PX });
// The simulator's test room (its RECTS0 and CIRCS0), so the same layout the scenarios use.
const ROOM = { w: 16, h: 10, rects: [pxRect(220, 170, 40, 150), pxRect(450, 60, 150, 40), pxRect(520, 300, 120, 70)], circs: [{ x: 400 * PX, y: -260 * PX, r: 18 * PX }] };
const HALF_FWD = 0.381, HALF_LEFT = 0.61;               // the desk's outline: 48 x 30 in top
const LOW_H = 0.25, DESK_TOP_H = 0.76;                   // low LiDARs' height; the desk top's height (m)
// The two low LiDARs (desk frame), from robot/pi/frames.js (default "new" frame); createFakeWorld({ sensors }) for another.
const SENSORS = require('../../robot/pi/frames').getFrame().lidars.filter(u => u.layer === 'low').map(u => [u.x, u.y]);

// room.ramps [{ x0, y0, x1, y1, axis, h, slope }]: driven over, not into. Up over `slope` metres, flat, down again. The desk tips on it,
// so the LiDARs' beams do too: they hit the slope from below and the floor ahead from the top.
const rampH = (r, x, y) => { if (x < r.x0 || x > r.x1 || y < r.y0 || y > r.y1) return 0;
  const a = r.axis === 'x' ? Math.min(x - r.x0, r.x1 - x) : Math.min(y - r.y0, r.y1 - y); return r.h * Math.min(1, a / r.slope); };

// room.low [{ x0, y0, x1, y1 }]: things too low for the LiDAR (gym weights, a base plate). The desk is held by them: with `lowGrip`
// 'slip' the wheels keep turning on the spot, with 'stall' they stop and draw a high current. Moving away is always possible.
function createFakeWorld({ bus, modules, room = ROOM, start = { x: 85 * PX, y: -95 * PX, heading: Math.PI / 2 },
  slip = { scale: 0.02, yawPerM: 0.01 }, rays = 180, maxRange = 6, scanHz = 10, noise = 0.01, seed = 1, units = null, sensors = SENSORS, lidarH = LOW_H, wheelbase = 0.55, lowGrip = 'slip', camera = null, blind = [], outline = [HALF_FWD, HALF_LEFT] } = {}) {
  const kin = S.createKinematics(modules.map(m => ({ x: m.x, y: m.y })));
  room = { ...room, circs: [...room.circs] };   // our own list, so a person can be added without changing ROOM
  let person = null;
  const pose = { ...start };
  let t = 0, scanT = -1, seq = 0, scan = null, contacts = 0, inContact = false, scansOn = true;
  let rnd = seed; const rand = () => { rnd = (rnd * 16807) % 2147483647; return rnd / 2147483647; };

  // Objects may have a height range z0..z1 (m); a LiDAR only sees what crosses its own height h. Walls are full height.
  const atH = (o, h) => (o.z0 || 0) <= h && h <= (o.z1 === undefined ? 9 : o.z1);
  function rayHit(ox, oy, dx, dy, h = LOW_H) {   // distance to the first wall/box along a field ray, or Infinity
    let best = Infinity;
    const slab = (x0, x1, y0, y1) => {
      let tn = -Infinity, tf = Infinity;
      for (const [o, d, a, b] of [[ox, dx, x0, x1], [oy, dy, y0, y1]]) {
        if (Math.abs(d) < 1e-12) { if (o < a || o > b) return; continue; }
        let t1 = (a - o) / d, t2 = (b - o) / d; if (t1 > t2) [t1, t2] = [t2, t1];
        tn = Math.max(tn, t1); tf = Math.min(tf, t2);
      }
      if (tn <= tf && tf > 0) best = Math.min(best, tn > 0 ? tn : tf);
    };
    for (const r of room.rects) if (atH(r, h)) slab(r.x0, r.x1, r.y0, r.y1);
    if (room.grid) {   // a recorded map as the room: { cell, w, h, wall: Uint8Array }, cell (0,0) at field (0, -room.h)
      const g = room.grid; let i = Math.floor(ox / g.cell), j = Math.floor((oy + room.h) / g.cell);
      const si = dx > 0 ? 1 : -1, sj = dy > 0 ? 1 : -1, ti = Math.abs(g.cell / dx), tj = Math.abs(g.cell / dy);
      let ni = Math.abs(((i + (dx > 0)) * g.cell - ox) / dx), nj = Math.abs(((j + (dy > 0)) * g.cell - oy - room.h) / dy), d = 0;
      while (i >= 0 && j >= 0 && i < g.w && j < g.h && d < maxRange) {
        if (g.wall[j * g.w + i]) { best = Math.min(best, d); break; }
        if (ni < nj) { d = ni; ni += ti; i += si; } else { d = nj; nj += tj; j += sj; }
      }
    }
    for (const c of room.circs) {
      if (!atH(c, h)) continue;
      const fx = ox - c.x, fy = oy - c.y, b = fx * dx + fy * dy, q = fx * fx + fy * fy - c.r * c.r, disc = b * b - q;
      if (disc >= 0) { const s = -b - Math.sqrt(disc); if (s > 0) best = Math.min(best, s); }
    }
    for (const [o, d, lim] of [[ox, dx, 0], [ox, dx, room.w], [oy, dy, -room.h], [oy, dy, 0]]) {   // room walls
      if (Math.abs(d) > 1e-12) { const s = (lim - o) / d; if (s > 0) best = Math.min(best, s); }
    }
    return best;
  }

  const ground = (x, y) => (room.ramps || []).reduce((m, r) => Math.max(m, rampH(r, x, y)), 0);
  function tip() {   // height of the desk's middle, and how much it tips forward and left (metres per metre)
    const c = Math.cos(pose.heading), s = Math.sin(pose.heading), b = wheelbase / 2, g = (f, l) => ground(pose.x + c * f - s * l, pose.y + s * f + c * l);
    const F = g(b, 0), B = g(-b, 0), L = g(0, b), R = g(0, -b); return { z: (F + B) / 2, f: (F - B) / wheelbase, l: (L - R) / wheelbase };
  }
  function slopeHit(ox, oy, dx, dy, z0, up, lim) {   // where a tipped beam meets a ramp or the floor
    for (let d = 0.05; d < Math.min(lim, maxRange); d += 0.02) if (z0 + up * d <= ground(ox + dx * d, oy + dy * d)) return d;
    return Infinity;
  }

  // Raw readings the way an RPLIDAR reports them, for each mounted unit (lidar_bus.js DESK_LIDARS): [angle in degrees,
  // CLOCKWISE seen from the top of the unit, distance m], misses left out. Lets tests run the real lidar_bus maths.
  function makeUnitScan(u) {
    const c = Math.cos(pose.heading), s = Math.sin(pose.heading), out = [];
    const ox = pose.x + c * u.x - s * u.y, oy = pose.y + s * u.x + c * u.y, sgn = u.upsideDown ? 1 : -1;
    for (let i = 0; i < rays; i++) {
      const a = (i + 0.5) / rays * 360, th = (u.yaw || 0) + sgn * a * Math.PI / 180;   // desk-frame direction
      const ldx = Math.cos(th), ldy = Math.sin(th), fdx = c * ldx - s * ldy, fdy = s * ldx + c * ldy;
      if (blind.some(q => { const fx = u.x - q.x, fy = u.y - q.y, b = fx * ldx + fy * ldy, e = b * b - fx * fx - fy * fy + q.r * q.r; return e >= 0 && -b + Math.sqrt(e) > 0; })) continue;   // the desk's own legs
      const d = rayHit(ox, oy, fdx, fdy, u.z === undefined ? LOW_H : u.z);
      if (d <= maxRange) out.push([+a.toFixed(2), +(d + (rand() - .5) * 2 * noise).toFixed(4)]);
    }
    return out;
  }
  let unitScans = null;
  const boxesFor = () => [...room.rects, ...(room.low || [])];
  // Depth picture as [x, y, z] points in the desk frame: floor, ramps, boxes, low things and walls, with a stereo camera's error
  // (grows with the distance squared, the same over small patches) and a mount that is not exactly where the software thinks.
  function makePicture(k) {
    const out = [], c = Math.cos(pose.heading), s = Math.sin(pose.heading), C = Math.cos(k.tilt + 0.01), D = Math.sin(k.tilt + 0.01), cy = Math.cos(k.yaw), sy = Math.sin(k.yaw), NX = 64, NY = 48;
    const ox = pose.x + c * k.x - s * k.y, oy = pose.y + s * k.x + c * k.y, near = boxesFor().filter(o => Math.hypot((o.x0 + o.x1) / 2 - ox, (o.y0 + o.y1) / 2 - oy) < 5), patch = Array.from({ length: 48 }, () => (rand() + rand() + rand() - 1.5) * 1.2);
    for (let i = 0; i < NX; i++) {
      const u = Math.tan(k.hfov / 2) * (2 * (i + 0.5) / NX - 1); let wallAt = null;
      for (let j = 0; j < NY; j++) {
        const v = Math.tan(k.vfov / 2) * (2 * (j + 0.5) / NY - 1), f = C - v * D, up = -D - v * C;   // camera ray: f forward, -u left, up
        const lx = cy * f + sy * u, ly = sy * f - cy * u, dx = c * lx - s * ly, dy = s * lx + c * ly, H = Math.hypot(dx, dy); if (H < 1e-6) continue;
        let d = up < 0 ? k.z / -up : Infinity;
        if (room.ramps && up < 0) for (let q = Math.max(0, (k.z - 0.08) / -up); q < d; q += 0.02) if (k.z + up * q <= ground(ox + dx * q, oy + dy * q)) { d = q; break; }
        for (const o of near) {
          let a = 0, b = d; for (const [p, e, l, h] of [[ox, dx, o.x0, o.x1], [oy, dy, o.y0, o.y1], [k.z, up, o.z0 || 0, o.z1 === undefined ? 2.5 : o.z1]]) {
            if (Math.abs(e) < 1e-9) { if (p < l || p > h) b = -1; continue; } let t1 = (l - p) / e, t2 = (h - p) / e; if (t1 > t2) [t1, t2] = [t2, t1]; a = Math.max(a, t1); b = Math.min(b, t2); }
          if (a <= b && a > 0) d = Math.min(d, a);
        }
        if (d * H > 0.3) { if (wallAt === null) wallAt = rayHit(ox, oy, dx / H, dy / H, 2); if (wallAt < d * H) d = wallAt / H; }
        for (const q of room.circs) { const fx = ox - q.x, fy = oy - q.y, b = (fx * dx + fy * dy) / H, e = b * b - fx * fx - fy * fy + q.r * q.r; if (e >= 0 && -b - Math.sqrt(e) > 0) d = Math.min(d, (-b - Math.sqrt(e)) / H); }
        if (!(d > k.minRange && d < 6) || rand() < 0.08) continue;   // z-depth d; some pixels are always missing
        const e = d * d / (432 * 0.075) * 0.2 * (patch[(i >> 3) + 8 * (j >> 3)] + (rand() - 0.5)), D2 = d + e, C0 = Math.cos(k.tilt), S0 = Math.sin(k.tilt), F = C0 - v * S0;   // what the software makes of it
        out.push([k.x + (cy * F + sy * u) * D2, k.y + (sy * F - cy * u) * D2, k.z + (-S0 - v * C0) * D2]);
      }
    }
    return out;
  }
  let picture = null, pictureT = 0, pictures = 0;

  function makeScan() {
    const c = Math.cos(pose.heading), s = Math.sin(pose.heading), out = [], k = room.ramps ? tip() : null;
    for (const [sx, sy] of sensors) {
      const ox = pose.x + c * sx - s * sy, oy = pose.y + s * sx + c * sy;
      for (let i = 0; i < rays; i++) {
        const a = i / rays * 2 * Math.PI, ldx = Math.cos(a), ldy = Math.sin(a);            // desk-frame direction
        const fdx = c * ldx - s * ldy, fdy = s * ldx + c * ldy;
        let d = rayHit(ox, oy, fdx, fdy);
        if (k) d = Math.min(d, slopeHit(ox, oy, fdx, fdy, k.z + lidarH + k.f * sx + k.l * sy, k.f * ldx + k.l * ldy, d));
        const hit = d <= maxRange, r = (hit ? d : maxRange) + (hit ? (rand() - .5) * 2 * noise : 0);
        out.push([sx, sy, sx + ldx * r, sy + ldy * r, hit]);
      }
    }
    return out;
  }

  function touching() {   // the true desk outline overlapping furniture (sampled along its edges)
    const c = Math.cos(pose.heading), s = Math.sin(pose.heading);
    for (let k = 0; k <= 20; k++) for (const [u, v] of [[-1, 2 * k / 20 - 1], [1, 2 * k / 20 - 1], [2 * k / 20 - 1, -1], [2 * k / 20 - 1, 1]]) {
      const lx = u * outline[0], ly = v * outline[1], x = pose.x + c * lx - s * ly, y = pose.y + s * lx + c * ly;
      if (room.grid) { const g = room.grid, i = Math.floor(x / g.cell), j = Math.floor((y + room.h) / g.cell); if (i >= 0 && j >= 0 && i < g.w && j < g.h && g.wall[j * g.w + i]) return true; }
      const hits = o => (o.z0 || 0) < DESK_TOP_H;   // the desk's body reaches from the floor to its top
      if (room.rects.some(r => hits(r) && x > r.x0 && x < r.x1 && y > r.y0 && y < r.y1) || room.circs.some(q => hits(q) && Math.hypot(x - q.x, y - q.y) < q.r)) return true;
    }
    return false;
  }

  const deepIn = (o, p) => {   // how far the desk's outline at pose p reaches into a low thing (m), 0 = clear
    const c = Math.cos(p.heading), s = Math.sin(p.heading); let d = 0;
    const x0 = Math.max(o.x0, pose.x - 0.9), x1 = Math.min(o.x1, pose.x + 0.9), y0 = Math.max(o.y0, pose.y - 0.9), y1 = Math.min(o.y1, pose.y + 0.9);   // only the part near the desk
    if (x0 > x1 || y0 > y1) return 0;
    for (let i = 0; i <= 12; i++) for (let j = 0; j <= 12; j++) {
      const X = x0 + (x1 - x0) * i / 12 - p.x, Y = y0 + (y1 - y0) * j / 12 - p.y;
      d = Math.max(d, Math.min(outline[0] - Math.abs(c * X + s * Y), outline[1] - Math.abs(-s * X + c * Y)));
    }
    return d;
  };
  const intoLow = (from, to) => (room.low || []).some(o => { const a = deepIn(o, from), b = deepIn(o, to); return b > 0 && b > a + 1e-9; });
  const moved = (speeds, dt) => {   // where the desk ends up if the wheels turn at these speeds (m/s) and grip
    const v = kin.toChassisSpeeds(modules.map((m, i) => ({ speed: speeds[i], angle: S.wrapAngle(bus.truth(m.turnId).angle - (m.angleOffset || 0)) })));
    const k = 1 + slip.scale, f = S.robotToField(v.vx * k * dt, v.vy * k * dt, pose.heading);
    return { x: pose.x + f.vx, y: pose.y + f.vy, heading: S.wrapAngle(pose.heading + v.omega * dt + slip.yawPerM * Math.hypot(v.vx, v.vy) * dt) };
  };
  let lowHits = 0, lowS = 0, freeS = 9;

  return {
    step(dt) {
      let held = false;
      if (room.low && lowGrip === 'stall') {   // told to push into it: the wheels stop dead
        held = intoLow(pose, moved(modules.map(m => bus.wanted(m.driveId) * S.DRIVE_VELOCITY_FACTOR), dt));
        for (const m of modules) bus.setFault(m.driveId, 'jammed', held);
      }
      bus.step(dt); t += dt;
      // What the wheels really did (truth from the fake controllers), then slip the encoders never see.
      const to = moved(modules.map(m => bus.truth(m.driveId).rpm * S.DRIVE_VELOCITY_FACTOR), dt);
      if (room.low && intoLow(pose, to)) held = true; else Object.assign(pose, to);
      if (held) { lowS += dt; if (freeS > 0.5) lowHits++; freeS = 0; } else freeS += dt;
      const now = touching(); if (now && !inContact) contacts++; inContact = now;
      if (scansOn && t - scanT >= 1 / scanHz - 1e-9) { scanT = t; seq++; scan = makeScan(); if (camera) { picture = makePicture(camera); pictureT = t; pictures++; } unitScans = units ? units.map(u => ({ unit: u.name, pts: makeUnitScan(u) })) : null; }
    },
    camera: camera ? { read: () => (picture ? { pts: picture, ageMs: (t - pictureT) * 1000, seq: pictures } : null) } : null,
    lidar: { read: () => (scan ? { rays: scan, ageMs: (t - scanT) * 1000, seq } : null) },
    takeUnitScans() { const u = unitScans; unitScans = null; return u; },   // new raw scans since the last call, or null
    stopScans() { scansOn = false; },   // the LiDAR "unplugged": no new scans, the last one ages
    // A person standing at (x, y) (field metres), seen by the LiDARs and counted as a contact like furniture. null = none.
    setPerson(p) {
      if (person) room.circs.splice(room.circs.indexOf(person), 1);
      person = p && Number.isFinite(p.x) && Number.isFinite(p.y) ? { x: p.x, y: p.y, r: 0.22, z1: 1.8, person: true } : null;
      if (person) room.circs.push(person);
    },
    // Other people (2026-12-11, follow-mode crowd tests): [{ x, y }] field metres, replaces the list.
    setStrangers(list) {
      room.circs = room.circs.filter(c => !c.stranger);
      for (const p of list || []) if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) room.circs.push({ x: p.x, y: p.y, r: p.r || 0.2, z1: 1.8, person: true, stranger: true });
    },
    setPose(p) { Object.assign(pose, p); },   // picked up and put down somewhere else
    get pose() { return { ...pose }; },
    get contacts() { return contacts; },
    addLow(o) { room.low = [...(room.low || []), o]; },
    get low() { return { hits: lowHits, seconds: lowS }; },   // pushes against a low thing, and for how long in all
    get time() { return t; }
  };
}

/** A recorded office map (slam.js file) as the pretend room, placed as the desk app places it. free(x, y, r): open floor there? */
function roomFromMap(saved, { w = 32, h = 20 } = {}) {
  const M = require('../../robot/pi/office_map'), map = M.cleanMap(saved).saved, R = M.makeRoom(map, { w, h }), lo = M.decode(map), n = map.n;
  const grid = { cell: map.cell, w: Math.round(w / map.cell), h: Math.round(h / map.cell) }, floor = new Uint8Array(grid.w * grid.h);
  grid.wall = new Uint8Array(grid.w * grid.h);
  const at = (x, y) => { const i = Math.floor(x / grid.cell), j = Math.floor((y + h) / grid.cell); return i < 0 || j < 0 || i >= grid.w || j >= grid.h ? -1 : j * grid.w + i; };
  for (let k = 0; k < n * n; k++) if (lo[k]) {
    const p = M.toRoom(R, { x: (k % n - n / 2 + 0.5) * map.cell, y: (Math.floor(k / n) - n / 2 + 0.5) * map.cell }), q = at(p.x, -p.y);
    if (q >= 0) { if (lo[k] > 18) grid.wall[q] = 1; else floor[q] = 1; }
  }
  const free = (x, y, r) => { for (let a = -r; a <= r; a += grid.cell) for (let b = -r; b <= r; b += grid.cell) { if (a * a + b * b > r * r) continue; const q = at(x + a, y + b); if (q < 0 || !floor[q] || grid.wall[q]) return false; } return true; };
  return { room: { w, h, rects: [], circs: [], grid }, free, place: R };
}

module.exports = { createFakeWorld, roomFromMap, ROOM, PX };
