'use strict';
/**
 * Something caught in the wheels: the drive motors pull hard while the desk still rolls on.
 * 31 Dec 2026: a pool noodle got into the wheels on a summon and it kept going. The check for "stuck" looks at the distance covered,
 * and it did cover it: the other wheels pushed. The amps showed it at once: about 0 A cruising, 35 A (all four added up) with the noodle in.
 * In 100 minutes of recorded driving the hardest normal 0.8 s, over a gate ramp, was 23 A.
 *
 *   const d = createDragStop();  d.step(t, speed, direction, [amps x4])  -> null, or the wheels (0..3) that pull hard
 * Speed and direction are what it is told to drive; only while those stay the same (a start or a turn takes amps too).
 */
const DRAG = { amps: 25, forS: 0.8, steadyS: 1.0, minMS: 0.12, dv: 0.1, da: 0.35, wheelA: 5 };

function createDragStop(o = DRAG) {
  let log = [];
  return {
    reset() { log = []; },
    step(t, v, a, amps) {
      if (log.length && t - log[log.length - 1].t > 0.3) log = [];   // it stood still in between
      log.push({ t, v, a, amps: amps.map(x => (Number.isFinite(x) ? Math.abs(x) : 0)) });
      while (log[0].t < t - o.steadyS) log.shift();
      if (v < o.minMS || t - log[0].t < o.forS) return null;
      if (log.some(e => Math.abs(e.v - v) > o.dv || Math.abs(Math.atan2(Math.sin(e.a - a), Math.cos(e.a - a))) > o.da)) return null;
      const w = log.filter(e => e.t >= t - o.forS), mean = [0, 1, 2, 3].map(i => w.reduce((s, e) => s + (e.amps[i] || 0), 0) / w.length);
      // one short peak (it hits something) also lifts the mean: the pull must last
      if (w.filter(e => e.amps.reduce((s, x) => s + x, 0) >= 0.6 * o.amps).length < 0.8 * w.length) return null;
      return mean.reduce((s, x) => s + x, 0) >= o.amps ? mean.map((x, i) => (x >= o.wheelA ? i : -1)).filter(i => i >= 0) : null;
    },
  };
}
module.exports = { createDragStop, DRAG };
