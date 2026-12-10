'use strict';
/**
 * Wheel watch: what each swerve module is doing, for the app's Manual drive tab, and a saved list of wheel problems
 * (jammed, stalled, controller faults, gone missing) for its History tab. Asked for 2026-12-10.
 *
 *   const ww = createWheelWatch({ file: '~/.maxdesk/wheel-events.json' });
 *   ww.step(io.readModules())            each tick: notes new SPARK faults (edge only, not every tick)
 *   ww.jammed(name, kind, text)          when the jam detector (motion_guard.js) stops the desk
 *   ww.wheels(mods) -> [{ name, angle_deg, speed_mps, cmd_mps, drive_a, steer_a, temp_c, state, faults }]
 *   ww.events() -> newest first, at most KEEP: [{ at, wheel, kind, text }]
 *
 * state: 'ok' | 'jammed' (our jam stop; clears once the wheel turns freely again) | 'stalled' (the SPARK's own stall
 * warning) | 'fault' (any other SPARK fault) | 'missing' (not answering on CAN).
 * angle_deg: where the wheel points in the desk's frame, 0 = forward, +90 = left (counter-clockwise).
 */
const fs = require('fs');

const KEEP = 30;
const FREE_MPS = 0.1;      // a jammed wheel that turns this fast again is free
// Jams the module reports itself (the roboRIO bench program, relayed by mirror_link.py): fault name -> history kind.
const JAM_FAULTS = { 'drive jammed': 'jammed', 'steering jammed': 'steering jammed' };
const IGNORE = new Set(['not configured', 'has reset']);   // start-up noise, not a wheel problem

// At start-up the SPARKs take a moment to report: a module only counts as missing once it has answered before, or
// after this long without ever answering (otherwise every boot would log all four as missing).
const STARTUP_GRACE_MS = 3000;

function createWheelWatch({ file = null, wallClock = () => new Date(), nowMs = () => Date.now() } = {}) {
  let list = [];
  if (file) { try { const j = JSON.parse(fs.readFileSync(file, 'utf8')); if (Array.isArray(j)) list = j.slice(0, KEEP); } catch (_) {} }
  const jam = new Map();       // name -> kind, while a jam stop stands
  const seen = new Map();      // name -> Set of faults last tick
  const gone = new Map();      // name -> missing last tick (and logged)
  const answered = new Set();  // modules that have answered at least once
  let startMs = null;

  function add(wheel, kind, text) {
    list.unshift({ at: wallClock().toISOString(), wheel, kind, text });
    list = list.slice(0, KEEP);
    if (file) { try { fs.writeFileSync(file + '.tmp', JSON.stringify(list)); fs.renameSync(file + '.tmp', file); } catch (_) {} }
  }

  return {
    jammed(name, kind, text) {
      jam.set(name, kind);
      add(name, kind === 'reverse' ? 'wrong way' : kind === 'steer' ? 'steering jammed' : 'jammed', String(text || ''));
    },
    step(mods) {
      for (const m of mods || []) {
        if (jam.has(m.name) && Math.abs(+m.driveMps || 0) > FREE_MPS) jam.delete(m.name);
        const missing = m.present === false;
        if (startMs === null) startMs = nowMs();
        if (!missing) { answered.add(m.name); gone.set(m.name, false); }
        else if (!gone.get(m.name) && (answered.has(m.name) || nowMs() - startMs >= STARTUP_GRACE_MS)) {
          add(m.name, 'missing', `${m.name} module not answering on CAN: check its power and CAN wires.`);
          gone.set(m.name, true);
        }
        const now = new Set((m.faults || []).filter(f => !IGNORE.has(f)));
        const before = seen.get(m.name) || new Set();
        for (const f of now) {
          if (before.has(f)) continue;
          if (JAM_FAULTS[f]) add(m.name, JAM_FAULTS[f], `${m.name} ${f}: the controller shut it off (it goes loose). Disable and enable to reset.`);
          else if (f === 'stall') add(m.name, 'stalled', `${m.name} motor stalled (the SPARK MAX's own stall warning).`);
          else add(m.name, 'fault', `${m.name} controller fault: ${f}.`);
        }
        seen.set(m.name, now);
      }
    },
    wheels(mods) {
      const r = (v, d) => Number.isFinite(+v) ? +(+v).toFixed(d) : null;
      return (mods || []).map(m => {
        const faults = (m.faults || []).filter(f => !IGNORE.has(f));
        const state = m.present === false ? 'missing' : jam.has(m.name) || faults.some(f => JAM_FAULTS[f]) ? 'jammed'
          : faults.includes('stall') ? 'stalled' : faults.length ? 'fault' : 'ok';
        const temps = [m.driveTempC, m.turnTempC].map(Number).filter(Number.isFinite);
        return { name: m.name, angle_deg: r(m.angleDeg, 1), speed_mps: r(m.driveMps, 2), cmd_mps: r(m.driveCmdMps, 2),
          drive_a: r(m.driveAmps, 1), steer_a: r(m.steerAmps, 1), temp_c: temps.length ? Math.round(Math.max(...temps)) : null,
          state, faults };
      });
    },
    // The owner fixed a jammed wheel and pressed Reset in the app: drop our jam mark and note it in the history.
    reset(name) { jam.delete(name); add(name, 'reset', `${name} jam reset from the app.`); },
    note(wheel, kind, text) { add(wheel, kind, String(text || '')); },
    events() { return list.slice(); },
    clear() { list = []; if (file) { try { fs.writeFileSync(file, '[]'); } catch (_) {} } }
  };
}

module.exports = { createWheelWatch, KEEP };
