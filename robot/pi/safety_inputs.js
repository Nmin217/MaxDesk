'use strict';

/**
 * The desk's safety switches for pi_io.js (`inputs`): bumper chains, E-stop sense and the charging-cord switch, read
 * from the Pi's GPIO pins by safety_inputs.py.
 *
 *   const inputs = createSafetyInputs();            // DESK_PINS, or { sim: true }
 *   createPiIO({ bus, lidar, inputs })
 *   inputs.estopEngaged()  -> true while the E-stop is down
 *   inputs.readCord()      -> { plugged, interlock_on }
 *   inputs.readBumpers()   -> { front, back, left, right } (true = pressed), or null if no bumpers are fitted
 *
 * Fail closed: if the helper's readings stop for STALE_MS (it died, the Pi is overloaded), the E-stop reads as
 * engaged, the cord as plugged in and the bumpers throw, so the runtime stops the desk. Each input is a normally
 * closed chain, so a cut wire reads as tripped too.
 *
 * A switch that isn't fitted is left out of `pins` (set to null). Leaving out the E-stop is allowed only on purpose
 * (`noEstop: true`) and is printed as a warning: the hardware E-stop should cut motor power on its own anyway.
 */

const { spawn } = require('child_process');
const path = require('path');

const HELPER = path.join(__dirname, 'safety_inputs.py');
const STALE_MS = 300;
const nowMs = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());
// BCM pin numbers. Wire each chain from its pin to a GND pin. Chosen to stay clear of the CAN FD HAT (Waveshare 2-CH:
// SPI0 7-11, SPI1 16-21, interrupts 13/22/23/24/25), I2C (2, 3), the UART (14, 15) and the HAT EEPROM (0, 1).
const DESK_PINS = { front: 5, back: 6, left: 12, right: 26, estop: 27, cord: 4 };
const BUMPERS = ['front', 'back', 'left', 'right'];

function createSafetyInputs({ pins = DESK_PINS, sim = false, noEstop = false, python = 'python3', spawnImpl = spawn,
  onError = null, log = () => {} } = {}) {
  const fitted = Object.fromEntries(Object.entries(pins).filter(([, v]) => v !== null && v !== undefined));
  if (!('estop' in fitted) && !noEstop) throw new Error('safety_inputs: no E-stop pin. Wire one, or pass noEstop: true on purpose.');
  if (!('estop' in fitted)) log('WARNING: running with no E-stop sense input');
  let state = null, at = -Infinity, alive = true, buf = '', child = null;

  function line(text) {
    if (!text.trim()) return;
    let m; try { m = JSON.parse(text); } catch (_) { return; }
    if (m.error) { log(`safety inputs: ${m.error}`); if (onError) onError(m.error); return; }
    if (m.in && typeof m.in === 'object') { state = m.in; at = nowMs(); }
  }

  if (spawnImpl && Object.keys(fitted).length) {   // nothing fitted (bench, on purpose): no helper to run
    const args = ['-B', HELPER, ...(sim ? ['--sim'] : []), ...Object.entries(fitted).flatMap(([k, v]) => ['--pin', `${k}=${sim ? '' : v}`])];
    child = spawnImpl(python, args, { stdio: ['pipe', 'pipe', 'inherit'] });
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', chunk => { buf += chunk; let i; while ((i = buf.indexOf('\n')) >= 0) { line(buf.slice(0, i)); buf = buf.slice(i + 1); } });
    child.on('exit', code => { alive = false; log(`safety inputs helper stopped (exit ${code}): the desk will not move`); if (onError) onError('helper stopped'); });
    child.on('error', e => { alive = false; log(`cannot start the safety inputs helper: ${e.message}`); if (onError) onError(e.message); });
  }

  const fresh = () => alive && state && nowMs() - at <= STALE_MS;
  const tripped = name => !fresh() || state[name] !== 0;   // missing, stale or 1 = tripped

  return {
    estopEngaged() { return 'estop' in fitted ? tripped('estop') : false; },   // no E-stop input: only by explicit choice (noEstop)
    readCord() {
      if (!('cord' in fitted)) return { plugged: false, interlock_on: false };
      return { plugged: tripped('cord'), interlock_on: true };
    },
    readBumpers() {
      if (!BUMPERS.some(k => k in fitted)) return null;
      if (!fresh()) throw new Error('bumper readings stopped');
      return Object.fromEntries(BUMPERS.map(k => [k, k in fitted ? state[k] !== 0 : false]));
    },
    simSet(changes) { if (child && sim) child.stdin.write(JSON.stringify({ set: changes }) + '\n'); },   // --sim only
    close() { alive = false; if (child) { try { child.stdin.end(); } catch (_) { /* gone */ } } },
    get alive() { return alive; },
    get fresh() { return !!fresh(); },
    _line: line   // tests
  };
}

module.exports = { createSafetyInputs, DESK_PINS, STALE_MS, HELPER };
