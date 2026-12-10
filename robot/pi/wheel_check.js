'use strict';
/**
 * Wheel check (2026-12-10): one tap in the app runs a short routine on every module and reports per wheel, like the
 * bench program's Self test but from the phone. Meant for after any wiring change.
 *
 *   1. steer every wheel to 90, 180, 270 and back to 0 degrees (drive off): time to reach each, within 3 degrees
 *   2. drive all four slowly forward (0.25 m/s, 1.5 s), pause, then back: each wheel must turn the right way
 *   3. stop, straight ahead
 *
 * On the floor step 2 moves the desk about 35 cm forward and back, so it is only done with room around the desk
 * (roomOk) and the app asks first. Any stop (e-stop, Stop button, jam, bridge silent) ends the check: the runtime
 * just stops calling step() and calls abort().
 *
 *   const wc = createWheelCheck();
 *   wc.start(roomOk)            -> false if already running
 *   wc.step(io, dt)             each tick while running: commands the wheels (io.steerAll / io.driveStraight /
 *                               io.readModules / io.stopAll) -> true while it still has the wheels
 *   wc.abort(why)               stopped from outside
 *   wc.json()                   { state: 'idle'|'running'|'done'|'stopped', step, results: [...], summary }
 */
const STEER_TARGETS = [90, 180, 270, 0];
const STEER_TOL_DEG = 3, STEER_HOLD_S = 0.25, STEER_TIMEOUT_S = 2.5;
const DRIVE_MPS = 0.25, DRIVE_S = 1.5, DRIVE_SAMPLE_FROM_S = 0.8, DRIVE_MIN_MPS = 0.12, PAUSE_S = 0.5;

const wrapDeg = d => ((d % 360) + 540) % 360 - 180;

function createWheelCheck() {
  let state = 'idle', phase = null, t = 0, res = [], summary = '', stepText = '', roomForDrive = true;
  let target = 0, held = {}, drive = null;

  function begin(p) { phase = p; t = 0; held = {}; }
  function byName(mods) { return new Map((mods || []).map(m => [m.name, m])); }
  function finish(st, text) {
    state = st; phase = null;
    const bad = res.filter(r => !r.ok);
    summary = text || (bad.length ? `Problem with ${bad.map(r => r.name).join(', ')}: ${bad.map(r => `${r.name} ${r.why}`).join('; ')}.`
      : `All ${res.length} wheels OK.` + (roomForDrive ? '' : ' (Drive part skipped: not enough room around the desk.)'));
  }

  return {
    start(roomOk = true) {
      if (state === 'running') return false;
      state = 'running'; res = []; summary = ''; roomForDrive = !!roomOk; drive = null;
      target = 0; begin('steer'); stepText = `Steering to ${STEER_TARGETS[0]}°`;
      return true;
    },

    abort(why) { if (state === 'running') finish('stopped', 'Wheel check stopped: ' + (why || 'stop pressed') + '.'); },
    // Not started (the desk is busy, or this setup can't steer the wheels on its own): say why in the app.
    refuse(text) { if (state !== 'running') { state = 'stopped'; res = []; summary = text; } },

    step(io, dt) {
      if (state !== 'running') return false;
      const mods = io.readModules();
      if (!res.length) res = mods.map(m => ({ name: m.name, steer: [], fwdMps: null, backMps: null, ok: true, why: '' }));
      const r = new Map(res.map(x => [x.name, x])), now = byName(mods);
      const fail = (name, why) => { const x = r.get(name); if (x && x.ok) { x.ok = false; x.why = why; } };
      t += dt;

      if (phase === 'steer') {
        const deg = STEER_TARGETS[target];
        io.steerAll(deg * Math.PI / 180);
        let all = true;
        for (const x of res) {
          if (x.steer.length > target) continue;   // this wheel already reached this target (or failed it)
          const m = now.get(x.name), a = m ? +m.angleDeg : NaN;
          const err = Number.isFinite(a) ? Math.abs(wrapDeg(a - deg)) : Infinity;
          if (err <= STEER_TOL_DEG) {
            held[x.name] = (held[x.name] || 0) + dt;
            if (held[x.name] >= STEER_HOLD_S) { x.steer.push({ deg, s: +Math.max(0, t - STEER_HOLD_S).toFixed(2) }); continue; }
          } else held[x.name] = 0;
          if (t > STEER_TIMEOUT_S) {
            x.steer.push({ deg, s: null });
            fail(x.name, Number.isFinite(a) ? `steering did not reach ${deg}° (stuck at ${Math.round(wrapDeg(a))}°)` : 'no steering angle reading');
            continue;
          }
          all = false;
        }
        if (all) {
          target++;
          if (target < STEER_TARGETS.length) { begin('steer'); stepText = `Steering to ${STEER_TARGETS[target]}°`; }
          else if (roomForDrive) { begin('fwd'); drive = {}; stepText = 'Driving slowly forward'; }
          else { io.stopAll(); finish('done'); }
        }
        return true;
      }

      if (phase === 'fwd' || phase === 'back') {
        const sign = phase === 'fwd' ? 1 : -1;
        io.driveStraight(sign * DRIVE_MPS);
        if (t >= DRIVE_SAMPLE_FROM_S) for (const m of mods) {
          const v = +m.driveMps;
          if (Number.isFinite(v)) { const d = drive[m.name] || (drive[m.name] = { sum: 0, n: 0 }); d.sum += v; d.n++; }
        }
        if (t >= DRIVE_S) {
          for (const x of res) {
            const d = drive[x.name], avg = d && d.n ? d.sum / d.n : NaN;
            x[phase === 'fwd' ? 'fwdMps' : 'backMps'] = Number.isFinite(avg) ? +avg.toFixed(2) : null;
            if (!Number.isFinite(avg)) fail(x.name, 'no drive speed reading');
            else if (Math.sign(avg) !== sign && Math.abs(avg) >= DRIVE_MIN_MPS) fail(x.name, `drive turns the wrong way (${phase === 'fwd' ? 'forward' : 'back'} gave ${avg.toFixed(2)} m/s): motor wired or set inverted`);
            else if (Math.abs(avg) < DRIVE_MIN_MPS) fail(x.name, `drive barely turned (${Math.abs(avg).toFixed(2)} m/s of ${DRIVE_MPS}): jammed, brake, or motor not answering`);
          }
          drive = {};
          if (phase === 'fwd') { begin('pause'); stepText = 'Pause'; } else { io.stopAll(); finish('done'); }
        }
        return true;
      }

      if (phase === 'pause') {
        io.driveStraight(0);
        if (t >= PAUSE_S) { begin('back'); stepText = 'Driving slowly back'; }
        return true;
      }
      return false;
    },

    get running() { return state === 'running'; },
    json() {
      return { state, step: state === 'running' ? stepText : '', summary,
        results: res.map(x => ({ name: x.name, ok: x.ok, why: x.why, steer: x.steer, fwd_mps: x.fwdMps, back_mps: x.backMps })) };
    }
  };
}

module.exports = { createWheelCheck, STEER_TARGETS, DRIVE_MPS };
