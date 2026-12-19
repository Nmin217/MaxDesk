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
 * Who it follows: the nearest confirmed person within `pickRange` (3 m) who is WALKING (moved 30 cm since first seen, and over `pickSpeed`, 0.25 m/s):
 * a still thing is never picked (on the real bench a bag 1 m away was taken for "you", 2026-12-19). It keeps that
 * person's track ID, so once picked you may stand still. pickMoving: false = pick still people too (tests).
 * Lost for `lostS` (1 s): wheels stop and it looks again (nearest person). Nobody: wheels stop, keep their angle.
 * Speed: 0 within `near`, then grows 0.5 m/s per metre past it, up to `maxSpeed` (0.3 m/s on the bench). The wheels
 * always point at the person (pure sideways/forward drive, no turning of the frame), so you can see them track you.
 */
const { createPersonTracker } = require('./person_tracker');
const { createKinematics, wrapAngle } = require('./swerve');

function createBenchFollow({ modules, near = 1.5, maxSpeed = 0.3, gain = 0.5, pickRange = 3, lostS = 1, maxRange = 6,
  pickMoving = true, pickSpeed = 0.25 } = {}) {
  if (!Array.isArray(modules) || modules.length < 2) throw new Error('bench follow: need the wheel spots (modules)');
  const kin = createKinematics(modules);
  let tracker = createPersonTracker({ maxRange }), targetId = null, lastSeen = -Infinity, angles = modules.map(() => 0);
  const ORIGIN = { x: 0, y: 0 };

  function step(points, t) {
    tracker.update(points, t, ORIGIN);
    const people = tracker.tracks(t).filter(p => p.seenAgo < 0.5);
    let tgt = people.find(p => p.id === targetId) || null;
    if (tgt) lastSeen = t;
    else if (targetId !== null && t - lastSeen < lostS) {
      // briefly hidden (behind a chair leg, out of the scan): hold still, wait for them
      return out('lost', null, people);
    } else {
      targetId = null;
      const cands = people.map(p => ({ p, d: Math.hypot(p.x, p.y) })).filter(c => c.d <= pickRange && (!pickMoving || (c.p.moved && c.p.speed >= pickSpeed))).sort((a, b) => a.d - b.d);
      if (cands.length) { tgt = cands[0].p; targetId = tgt.id; lastSeen = t; }
    }
    if (!tgt) return out('looking', null, people);
    const dist = Math.hypot(tgt.x, tgt.y), bearing = Math.atan2(tgt.y, tgt.x);
    const speed = dist > near ? Math.min(maxSpeed, gain * (dist - near)) : 0;
    let wheels;
    if (speed > 0) {
      wheels = kin.toModuleStates(speed * Math.cos(bearing), speed * Math.sin(bearing), 0, { maxSpeed, currentAngles: angles });
    } else {
      wheels = modules.map(() => ({ speed: 0, angle: wrapAngle(bearing) }));   // point at them, don't roll
    }
    angles = wheels.map(w => w.angle);
    return { state: speed > 0 ? 'driving' : 'pointing', target: { id: tgt.id, x: tgt.x, y: tgt.y }, bearingDeg: bearing * 180 / Math.PI,
      dist, speed, wheels, people };
  }

  function out(state, target, people) {
    const wheels = angles.map(a => ({ speed: 0, angle: a }));
    return { state, target, bearingDeg: null, dist: null, speed: 0, wheels, people };
  }

  return {
    step,
    get targetId() { return targetId; },
    reset() { tracker = createPersonTracker({ maxRange }); targetId = null; lastSeen = -Infinity; }
  };
}

module.exports = { createBenchFollow };
