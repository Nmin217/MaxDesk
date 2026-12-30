'use strict';
/**
 * Bench follow-me (2026-12-19): with the frame on blocks and one LiDAR on it, the wheels turn to point at a person
 * walking round, and roll toward them while they are farther than `near` (1.5 m). The frame doesn't move (it's on
 * blocks), so this is a check of "who is the person, which way are they, how far": the same tracking follow mode uses
 * (person_tracker.js), shown on the real wheels. tools/bench_follow.js runs it with the real LiDAR.
 *
 *   const bf = createBenchFollow({ modules })   modules: wheel spots [{x, y}] (swerve.rectModules(), desk frame)
 *   bf.step(points, t)   once per scan: points [{x, y}] in the desk frame (x forward, y left, m), t in seconds
 *                        -> { state, target, bearingDeg, dist, speed, wheels: [{ angle, speed }], people }
 *   bf.reset()
 *
 * Who it follows: the nearest confirmed person within `pickRange` (3 m) who is WALKING: over the last `walkS` (1 s)
 * they moved at least `walkM` (0.3 m) from where they were, never jumped more than `jumpM` (0.25 m) between two scans,
 * and went fairly straight (path no longer than twice the distance gained). A still thing is never picked: on the real
 * bench (2026-12-19) a bag 1 m away was taken for "you", and in an empty room two things 2 m out whose outlines merge
 * and split looked like a blob hopping 0.5 m back and forth (tracker speed and "moved" both fooled). It keeps that
 * person's track ID, so once picked you may stand still. pickMoving: false = pick still people too (tests).
 * Lost for `lostS` (1 s): wheels stop. Then for `reacquireS` (3 s) it only takes someone within `reacquireM` (0.8 m)
 * of where the person was last seen (walking or not: that's them coming back into view; 2026-12-23 floor test: it
 * jumped to whoever else was nearest). After that it looks again (nearest walking person). Nobody: wheels stop.
 * setTag(fn): follow whoever carries the UWB tracker / phone (uwb_tag.js). fn() -> undefined = off, null = on but not heard,
 * { x, y, dist } robot frame. While it is on nobody else is ever picked; the LiDAR still gives the exact spot.
 * Speed: 0 within `near`, then grows 0.5 m/s per metre past it, up to `maxSpeed` (0.3 m/s on the bench). The wheels
 * always point at the person (pure sideways/forward drive, no turning of the frame), so you can see them track you.
 */
const { createPersonTracker } = require('./person_tracker');
const { createKinematics, wrapAngle } = require('./swerve');

function createBenchFollow({ modules, near = 1.5, maxSpeed = 0.3, gain = 0.5, pickRange = 3, lostS = 1, maxRange = 6,
  pickMoving = true, walkS = 1, walkM = 0.3, jumpM = 0.25, reacquireS = 3, reacquireM = 1.0, stillS = 30, stillM = 0.25 } = {}) {
  if (!Array.isArray(modules) || modules.length < 2) throw new Error('bench follow: need the wheel spots (modules)');
  const kin = createKinematics(modules);
  let tracker = createPersonTracker({ maxRange }), targetId = null, lastSeen = -Infinity, angles = modules.map(() => 0);
  let lastPos = null;   // where the followed person was last seen
  let lastVel = { x: 0, y: 0 };   // and how they were moving (room frame, m/s)
  let anchor = null;
  let pickReq = null, manual = false;   // the laptop page: 'that dot is me'
  let relFn = q => q;                   // room -> robot frame, for the people list    // where the target was when it last moved; still for stillS = probably not a person: let go
  let tagFn = null, fits = new Map();   // track id -> { c, n }: how badly this person fits the tag (smoothed), scans seen
  // Things: a spot (10 cm cells, room frame) with points in it for 6 s was there already. The target swapped onto one while the owner walked
  // past it and the robot stood in front of it for 50 s (2026-12-30). A 'person' made of points that were there before they came is a thing.
  const cells = new Map(), CELL = 0.1, OLD_S = 6, FORGET_S = 5;   // key -> { n: seconds seen, sec, last, old: when it became old }
  let nowPts = [], sweptAt = 0;
  const cellOf = (x, y) => Math.round(x / CELL) * 100003 + Math.round(y / CELL);
  // mine: it became old where the followed person stood. Empty once they left = it was them, forget it fast; still there = a thing.
  function learnThings(pts, t) {
    nowPts = pts; const sec = Math.floor(t);
    for (const q of pts) { const k = cellOf(q.x, q.y); let e = cells.get(k); if (!e || t - e.last > (e.mine ? 1 : FORGET_S)) cells.set(k, e = { n: 0, sec: -1, last: t, old: Infinity });
      e.last = t;
      if (e.sec !== sec) { e.sec = sec; if (++e.n === OLD_S) { e.old = t; e.mine = targetId !== null && !!lastPos && Math.hypot(q.x - lastPos.x, q.y - lastPos.y) < 0.4; } } }
    if (t - sweptAt > 5) { sweptAt = t; for (const [k, e] of cells) if (t - e.last > FORGET_S) cells.delete(k); }
  }
  function isThing(p, before) {   // nearly all its points were there already before that moment
    let n = 0, was = 0;
    for (const q of nowPts) { if (Math.hypot(q.x - p.x, q.y - p.y) > 0.3) continue; n++;
      let o = false; for (let i = -1; i <= 1 && !o; i++) for (let j = -1; j <= 1 && !o; j++) { const e = cells.get(cellOf(q.x + i * CELL, q.y + j * CELL)); o = !!e && e.old < before; } if (o) was++; }
    return n >= 2 && was >= 0.8 * n;
  }
  // Last seen further off than fromM: they walked on out of sight. Looks for them for waitS, also further along the way they went.
  const FAR = { fromM: 2.5, waitS: 20, onM: 5, stopM: 1.2, walkMS: 1.5 }; let farOff = false, walkV = { x: 0, y: 0 };
  const ahead = (p, gone) => { const dx = p.x - lastPos.x, dy = p.y - lastPos.y, d = Math.hypot(dx, dy), v = Math.hypot(walkV.x, walkV.y);
    return d < Math.min(6, 1 + FAR.walkMS * gone) && v > 0.2 && (dx * walkV.x + dy * walkV.y) / (d * v || 1) > 0.7; };   // within 45 deg of the way they walked
  // Walking past a post, a table leg or the frame between two windows, the target can swap onto it: it 'stops' dead there, and they walk on as somebody
  // new (30 Dec, a glass hallway: it drove to the window posts, twice). Someone who came into being right there just then and goes on the same way = them.
  // A passer-by was there before, or comes from elsewhere.
  const SWAP = { stillS: 0.5, forS: 5, bornM: 1.3, bornS: 0.7, onM: 0.6, walkMS: 0.4, topMS: 2.5 };
  function walkedOn(tgt, people, t) {
    if (!anchor || !anchor.v || t - anchor.t < SWAP.stillS || t - anchor.t > SWAP.forS) return null;
    const v = Math.hypot(anchor.v.x, anchor.v.y); if (v < SWAP.walkMS) return null;
    let best = null;
    for (const p of people) {
      if (p.id === tgt.id || p.seenAgo > 0.3 || p.bornAt < anchor.t - SWAP.bornS || Math.hypot(p.x0 - anchor.x, p.y0 - anchor.y) > SWAP.bornM) continue;
      const dx = p.x - p.x0, dy = p.y - p.y0, d = Math.hypot(dx, dy), on = (dx * anchor.v.x + dy * anchor.v.y) / v, age = Math.max(0.1, t - p.bornAt);
      if (on > SWAP.onM && on > 0.7 * d && d / age > SWAP.walkMS && d / age < SWAP.topMS + 0.3 / age && (!best || on > best.on)) best = { p, on };
    }
    return best && best.p;
  }
  let hist = new Map();   // track id -> [{t, x, y}] for the last walkS + a bit

  function walking(id, t) {
    const h = hist.get(id);
    if (!h || h.length < 3 || t - h[0].t < walkS * 0.8) return false;
    let path = 0;
    for (let i = 1; i < h.length; i++) {
      const s = Math.hypot(h[i].x - h[i - 1].x, h[i].y - h[i - 1].y);
      if (s > jumpM) return false;
      path += s;
    }
    const net = Math.hypot(h[h.length - 1].x - h[0].x, h[h.length - 1].y - h[0].y);
    return net >= walkM && path <= 2 * net;
  }

  // pose = where the robot is in a fixed room frame (wheel odometry: {x, y, h}), so the tracker works in the ROOM and
  // a person doesn't seem to jump when the robot turns (2026-12-23 floor test: it lost you every time it turned).
  // Points come in robot frame; people are tracked in room frame; the answer (dist, bearing) is in robot frame.
  function step(points, t, pose = null) {
    const P = pose || { x: 0, y: 0, h: 0 }, c = Math.cos(P.h), sn = Math.sin(P.h);
    const toRoom = q => ({ x: P.x + q.x * c - q.y * sn, y: P.y + q.x * sn + q.y * c });
    const toRobot = q => { const dx = q.x - P.x, dy = q.y - P.y; return { x: dx * c + dy * sn, y: -dx * sn + dy * c }; };
    relFn = toRobot;
    const roomPts = pose ? points.map(toRoom) : points;
    if (pickMoving) learnThings(roomPts, t);
    tracker.update(roomPts, t, { x: P.x, y: P.y }, null, null, targetId);
    const people = tracker.tracks(t).filter(p => p.seenAgo < 0.5);
    const live = new Set();
    for (const p of people) {
      live.add(p.id);
      if (p.seenAgo > 0) continue;   // coasting: no new sighting this scan
      const h = hist.get(p.id) || []; h.push({ t, x: p.x, y: p.y });
      while (h.length && t - h[0].t > walkS) h.shift();
      hist.set(p.id, h);
    }
    for (const id of hist.keys()) if (!live.has(id)) hist.delete(id);
    const tag = tagFn ? tagFn() : undefined;
    if (tag !== undefined) return withTag(tag, people, t, toRobot);
    if (pickReq !== null) {
      const want = people.find(p => p.id === pickReq);
      if (want) { targetId = want.id; manual = true; anchor = null; lastSeen = t; lastPos = { x: want.x, y: want.y }; }
      pickReq = null;
    }
    let tgt = people.find(p => p.id === targetId) || null;
    if (!tgt && targetId === null) manual = false;
    const onward = tgt ? walkedOn(tgt, people, t) : null;
    if (onward) { tgt = onward; targetId = tgt.id; anchor = null; }
    if (tgt) {
      if (tgt.seenAgo < 0.05 || !lastPos) farOff = Math.hypot(tgt.x - P.x, tgt.y - P.y) > FAR.fromM;
      lastSeen = t; lastPos = { x: tgt.x, y: tgt.y };
      if (tgt.seenAgo < 0.05) { const w = 0.05; walkV = { x: walkV.x + w * ((tgt.vx || 0) - walkV.x), y: walkV.y + w * ((tgt.vy || 0) - walkV.y) }; }   // over ~2 s: steps swing to and fro
      const sp = Math.hypot(tgt.vx || 0, tgt.vy || 0), k = sp > 1.5 ? 1.5 / sp : 1;
      lastVel = { x: (tgt.vx || 0) * k, y: (tgt.vy || 0) * k };
      if (!anchor || Math.hypot(tgt.x - anchor.x, tgt.y - anchor.y) > stillM) anchor = { id: tgt.id, x: tgt.x, y: tgt.y, t, v: { ...walkV } };
      else if (pickMoving && !manual && (t - anchor.t > stillS || (t - anchor.t > 1.5 && isThing(tgt, anchor.t - 0.3)))) {
        // 2026-12-23 floor test: it swapped onto chair/table legs and sat on them. Let go; a real person is re-picked
        // as soon as they walk.
        targetId = null; lastPos = null; anchor = null;
        return out('looking', null, people);
      }
    }
    else if (lastPos && t - lastSeen < (farOff ? FAR.waitS : lostS + reacquireS)) {
      // Lost (2026-12-23 replay: mostly the tracker splitting you into a 'new' person right where you were): take
      // back straight away anyone where you were or where you were heading, never whoever else is nearest. Meanwhile
      // say which way you went, so the robot turns that way (the LiDAR sees you again; behind it is hard to see).
      const gone = t - lastSeen, dt = Math.min(1, gone), pred = { x: lastPos.x + lastVel.x * dt, y: lastPos.y + lastVel.y * dt };
      const back = people.map(p => ({ p, d: Math.min(Math.hypot(p.x - lastPos.x, p.y - lastPos.y), Math.hypot(p.x - pred.x, p.y - pred.y)) }))
        .filter(c => (c.d <= reacquireM || (farOff && gone > 0.5 && ahead(c.p, gone) && (c.p.moved || walking(c.p.id, t)))) && !(pickMoving && isThing(c.p, anchor && Math.hypot(c.p.x - anchor.x, c.p.y - anchor.y) < 0.5 ? anchor.t - 0.3 : t - 0.5))).sort((a, b) => a.d - b.d);
      if (!back.length) { const o = out('lost', null, people); const q = relFn(pred); o.lostBearingDeg = Math.atan2(q.y, q.x) * 180 / Math.PI;
        // Walked out of sight ahead (30 Dec: they walk twice as fast as it drives, it stood still and they had to come back): go on to where they were last seen, and up to onM further the way they went.
        if (farOff) { const v = Math.hypot(walkV.x, walkV.y), on = v > 0.3 ? Math.min(FAR.onM, v * gone) / v : 0, g = relFn({ x: lastPos.x + walkV.x * on, y: lastPos.y + walkV.y * on }), d = Math.hypot(g.x, g.y); if (d > FAR.stopM) o.go = { x: g.x, y: g.y, speed: Math.min(maxSpeed, gain * (d - FAR.stopM) + 0.1) }; }
        return o; }
      tgt = back[0].p; targetId = tgt.id; lastSeen = t; lastPos = { x: tgt.x, y: tgt.y };
    } else {
      lastPos = null;
      targetId = null;
      const cands = people.map(p => ({ p, d: Math.hypot(p.x - P.x, p.y - P.y) })).filter(c => c.d <= pickRange && (!pickMoving || walking(c.p.id, t))).sort((a, b) => a.d - b.d);
      if (cands.length) { tgt = cands[0].p; targetId = tgt.id; lastSeen = t; anchor = null; }
    }
    if (!tgt) return out('looking', null, people);
    return toward(tgt, people, toRobot);
  }

  function toward(tgt, people, toRobot) {
    const rel = toRobot(tgt);
    const dist = Math.hypot(rel.x, rel.y), bearing = Math.atan2(rel.y, rel.x);
    const speed = dist > near ? Math.min(maxSpeed, gain * (dist - near)) : 0;
    let wheels;
    if (speed > 0) {
      wheels = kin.toModuleStates(speed * Math.cos(bearing), speed * Math.sin(bearing), 0, { maxSpeed, currentAngles: angles });
    } else {
      wheels = modules.map(() => ({ speed: 0, angle: wrapAngle(bearing) }));   // point at them, don't roll
    }
    angles = wheels.map(w => w.angle);
    return { state: speed > 0 ? 'driving' : 'pointing', target: { id: tgt.id, x: rel.x, y: rel.y }, bearingDeg: bearing * 180 / Math.PI,
      dist, speed, wheels, people: seen(people), manual };
  }

  // Whose dot is the tag? The distance is good, the direction rough, so judge over ~1 s and switch only when clearly better.
  function withTag(tag, people, t, toRobot) {
    pickReq = null; manual = false; anchor = null; lastPos = null;
    if (tag) {
      const tb = Math.atan2(tag.y, tag.x);
      for (const p of people) {
        if (p.seenAgo > 0) continue;
        const q = toRobot(p), c = Math.min(8, Math.hypot((Math.hypot(q.x, q.y) - tag.dist) / 0.35, wrapAngle(Math.atan2(q.y, q.x) - tb) / 0.3)), f = fits.get(p.id);
        fits.set(p.id, f ? { c: f.c + 0.12 * (c - f.c), n: f.n + 1 } : { c, n: 1 });
      }
    }
    for (const id of fits.keys()) if (!people.some(p => p.id === id)) fits.delete(id);
    const fit = id => { const f = fits.get(id); return f && f.n >= 5 ? f.c : Infinity; };
    if (tag) {
      let best = null; for (const p of people) if (fit(p.id) < 2 && (!best || fit(p.id) < fit(best.id))) best = p;
      if (best && best.id !== targetId && fit(best.id) < fit(targetId) - 0.7) targetId = best.id;
      if (targetId !== null && !(fit(targetId) < 3)) targetId = null;   // that is not who carries it
    }
    const tgt = people.find(p => p.id === targetId);
    if (tgt && tag) lastSeen = t;
    if (tgt && t - lastSeen < 3) return toward(tgt, people, toRobot);   // the tag may be quiet for a moment (your body blocks it)
    targetId = null;
    const o = out(tag ? 'lost' : 'looking', null, people);
    if (tag) o.lostBearingDeg = Math.atan2(tag.y, tag.x) * 180 / Math.PI;   // heard but not seen: turn that way, do not drive
    return o;
  }

  // people for the laptop map: robot frame, metres (+x forward, +y left)
  const seen = people => people.map(p => { const q = relFn(p); return { id: p.id, x: +q.x.toFixed(2), y: +q.y.toFixed(2) }; });
  function out(state, target, people) {
    const wheels = angles.map(a => ({ speed: 0, angle: a }));
    return { state, target, bearingDeg: null, dist: null, speed: 0, wheels, people: seen(people), manual };
  }

  return {
    step,
    get targetId() { return targetId; },
    pick(id) { pickReq = id; },
    setTag(fn) { tagFn = fn; fits = new Map(); },
    get maxSpeed() { return maxSpeed; },
    setMaxSpeed(v) { if (Number.isFinite(v) && v > 0) maxSpeed = v; },   // the page's Slower / Faster   // follow this person (from the laptop map) from the next scan
    reset() { tracker = createPersonTracker({ maxRange }); targetId = null; lastSeen = -Infinity; hist = new Map(); fits = new Map(); lastPos = null; anchor = null; manual = false; pickReq = null; }
  };
}

module.exports = { createBenchFollow };
