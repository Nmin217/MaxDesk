'use strict';
/**
 * Power recorder: battery volts and amps as the SPARK MAXes report them, one CSV line a second, for every real drive.
 * tools/pi_bench.js and robot/pi/desk.js start it by themselves (files in ~/maxdesk-power, or MAXDESK_POWER_DIR).
 *
 *   const pl = createPowerLog({ bus, ids: [1..8], file, now, label: () => 'Follow' });
 *   every tick: pl.step();     at the end: pl.close()
 *
 * Columns
 *   local, t_s         clock time; seconds on the program's own clock (the same "t" as pi_bench's --record lines)
 *   volts, volts_min   average and lowest in that second: the best (highest) SPARK reading + offsetV. The SPARKs read about
 *                      1 V high on this robot (2026-12-09), so offsetV is -1 unless desk.json says otherwise
 *   amps, amps_max     battery amps, average and highest: sum over the SPARKs of motor amps x |duty|
 *   motor_amps         the motors' own amps, summed (higher than the battery's at low speed)
 *   wh                 energy used since the start
 *   speed_mps          fastest wheel in that second
 *   sparks, temp_max_c, mode
 * NOT counted: the Pi, LiDARs, USB hub, contactor coil and the SPARKs' own electronics. Peaks shorter than the SPARKs'
 * status interval can be missed. A write problem is reported once and never disturbs the driving.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { DRIVE_VELOCITY_FACTOR } = require('./swerve');

const HEADER = 'local,t_s,volts,volts_min,amps,amps_max,motor_amps,wh,speed_mps,sparks,temp_max_c,mode';
const STALE_MS = 250;
const avg = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
const f = (v, n) => (Number.isFinite(v) ? v.toFixed(n) : '');

function defaultFile(date = new Date()) {
  const p = n => String(n).padStart(2, '0');
  const dir = process.env.MAXDESK_POWER_DIR || path.join(os.homedir(), 'maxdesk-power');
  return path.join(dir, `power-${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}.csv`);
}

function createPowerLog({ bus, ids, file = defaultFile(), offsetV = -1, now = () => performance.now() / 1000, label = () => '',
  everyS = 1, log = () => {}, write = null, onRow = () => {} } = {}) {   // onRow({ volts, amps, speed }): the same second, for battery_life.js
  let out = null, dead = false;
  if (!write) {
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      out = fs.createWriteStream(file, { flags: 'a' });
      out.on('error', e => { if (!dead) { dead = true; log(`Power recorder stopped: ${e.message}`); } });
    } catch (e) { dead = true; log(`Power recorder not started: ${e.message}`); }
    write = s => { if (!dead) out.write(s); };
  }
  write(HEADER + '\n');
  if (!dead) log(`Recording battery volts and amps to ${file}`);
  let start = null, last = null, wh = 0, v = [], a = [], m = [], speed = 0, heard = new Set(), temp = -Infinity;
  const sum = { peakAmps: 0, lowVolts: Infinity, seconds: 0 };

  function flush(t) {
    const volts = avg(v), amps = avg(a), low = v.length ? Math.min(...v) : NaN, high = a.length ? Math.max(...a) : NaN;
    if (Number.isFinite(low)) sum.lowVolts = Math.min(sum.lowVolts, low);
    if (Number.isFinite(high)) sum.peakAmps = Math.max(sum.peakAmps, high);
    sum.seconds += t - start;
    let mode = ''; try { mode = String(label() || '').replace(/[,\r\n"]/g, ' '); } catch (_) { /* never disturb the driving */ }
    write([new Date().toLocaleTimeString('en-GB'), f(t, 1), f(volts, 2), f(low, 2), f(amps, 2), f(high, 1), f(avg(m), 1), f(wh, 3),
      f(speed, 2), heard.size, f(temp, 0), mode].join(',') + '\n');
    try { onRow({ volts, amps, speed }); } catch (_) { /* never disturb the driving */ }
    start = t; v = []; a = []; m = []; speed = 0; heard = new Set(); temp = -Infinity;
  }

  return {
    file,
    step() {
      const t = now();
      if (start === null) start = last = t;
      const live = ids.map(id => [id, bus.status(id)]).filter(([, s]) => s && s.ageMs < STALE_MS);
      const dt = Math.min(0.5, Math.max(0, t - last)); last = t;
      if (live.length) {
        const volts = Math.max(...live.map(([, s]) => s.busV).filter(Number.isFinite)) + offsetV;
        let amps = 0, motor = 0;
        for (const [id, s] of live) {
          heard.add(id);
          if (Number.isFinite(s.currentA)) { motor += Math.abs(s.currentA); if (Number.isFinite(s.duty)) amps += Math.abs(s.currentA) * Math.min(1, Math.abs(s.duty)); }
          if (Number.isFinite(s.tempC)) temp = Math.max(temp, s.tempC);
          if (id % 2 === 1 && Number.isFinite(s.velocityRpm)) speed = Math.max(speed, Math.abs(s.velocityRpm * DRIVE_VELOCITY_FACTOR));   // odd IDs drive
        }
        if (Number.isFinite(volts)) { v.push(volts); wh += volts * amps * dt / 3600; }
        a.push(amps); m.push(motor);
      }
      if (t - start >= everyS) flush(t);
    },
    summary() { return { wh, ...sum }; },
    close() {
      if (start !== null && last > start) flush(last);
      if (Number.isFinite(sum.lowVolts)) log(`Power used by the motors: ${wh.toFixed(2)} Wh in ${(sum.seconds / 60).toFixed(1)} min, highest ${sum.peakAmps.toFixed(1)} A, lowest ${sum.lowVolts.toFixed(2)} V (${file})`);
      if (out && !dead) out.end();
    }
  };
}

module.exports = { createPowerLog, defaultFile, HEADER };
