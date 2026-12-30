'use strict';
/**
 * How full is the battery and how long will it last? (2026-12-30) From power_log.js's readings, now and from today's earlier files
 * in ~/maxdesk-power, so restarting the program does not start over.
 *
 *   const life = createBatteryLife({ history: loadHistory(dir) });
 *   life.add({ tMs, volts, amps, speed })    about once a second (power_log.js onRow)
 *   life.json()  -> { pct, volts, hours: [low, high] | null, rough, onW, driveWh, metres, level: 'ok' | 'low' | 'empty' } or null
 *
 * Two ways to guess, and the answer is the range between them:
 *   by use:    what is left above RESERVE_PCT / (watts for being on + what the motors really took in the last 30 min)
 *   by trend:  how fast the resting volts really went down while on (from 45 min of data)
 * The watts for being on (Pi, LiDARs, SPARKs) are NOT measured by anything on the robot: ON_W is an estimate, desk.json battery.onW
 * replaces it. The volts are the SPARKs' minus 1 (desk.json battery.offsetV): 0.1 V wrong is about 8 %. A lead-acid battery should be
 * charged at RESERVE_PCT (about 11.8 V at rest): below that wears it out.
 */
const fs = require('fs'), path = require('path');
const { restVoltsToPercent: restPct } = require('./pi_io');
const CAP_WH = 200, ON_W = 18, RESERVE_PCT = 30, OHMS = 0.026, REST_S = 15, TREND_MIN = 45, GAP_MS = 5 * 60000, CHARGED_V = 0.2;

function createBatteryLife({ capWh = CAP_WH, onW = ON_W, history = [] } = {}) {
  let pts = [], onMin = 0, last = null, quiet = 0, rest = [], driveWh = 0, metres = 0, recent = [];   // pts: one a minute { m: minutes on, pct }
  function reset() { pts = []; onMin = 0; driveWh = metres = 0; rest = []; recent = []; }

  function add({ tMs, volts, amps, speed = 0 }) {
    if (![tMs, volts, amps].every(Number.isFinite) || volts < 5) return;
    const gap = last === null ? 0 : tMs - last; if (gap < 0) return;
    last = tMs;
    if (gap < GAP_MS) onMin += gap / 60000; else { quiet = 0; rest = []; }   // a short gap = only the program restarted
    const s = Math.min(2, gap / 1000), wh = volts * amps * s / 3600;
    driveWh += wh; metres += Math.abs(speed || 0) * s; recent.push([onMin, wh]); while (recent.length && onMin - recent[0][0] > 30) recent.shift();
    quiet = amps < 0.3 ? quiet + s : 0;
    if (quiet < REST_S) return;   // still recovering from a drive
    const v = volts + onW / volts * OHMS;
    rest.push(v); if (rest.length > 30) rest.shift();
    if (rest.length < 5) return;
    const now = [...rest].sort((a, b) => a - b)[rest.length >> 1];
    if (pts.length && now > pts[pts.length - 1].v + CHARGED_V) { reset(); rest = [v]; return; }   // charged, or another battery
    const p = { m: onMin, v: now, pct: restPct(now) }, l = pts[pts.length - 1];
    if (l && Math.floor(l.m) === Math.floor(onMin)) pts[pts.length - 1] = p; else pts.push(p);
    if (pts.length > 600) pts.shift();
  }

  function trend() {   // % an hour, from the last 3 hours of being on
    const L = pts.filter(p => onMin - p.m <= 180); if (L.length < 10 || L[L.length - 1].m - L[0].m < TREND_MIN) return null;
    const mx = L.reduce((a, p) => a + p.m, 0) / L.length, my = L.reduce((a, p) => a + p.pct, 0) / L.length;
    let xy = 0, xx = 0; for (const p of L) { xy += (p.m - mx) * (p.pct - my); xx += (p.m - mx) ** 2; }
    const k = -xy / xx * 60; return k > 0.5 ? k : null;
  }

  for (const h of history) add(h);
  return {
    add,
    json() {
      const p = pts[pts.length - 1]; if (!p) return null;
      const left = Math.max(0, p.pct - RESERVE_PCT), span = recent.length ? onMin - recent[0][0] : 0;
      const w = onW + (span > 1 ? recent.reduce((a, r) => a + r[1], 0) / (span / 60) : 0), k = trend();
      const byUse = left / 100 * capWh / w, byTrend = k ? left / k : null, r = x => Math.round(x * 2) / 2;
      return { pct: Math.round(p.pct), volts: +p.v.toFixed(2), hours: byTrend === null ? [r(byUse), r(byUse)] : [r(Math.min(byUse, byTrend)), r(Math.max(byUse, byTrend))],
        rough: byTrend === null, onW, driveWh: +driveWh.toFixed(2), metres: Math.round(metres), onMin: Math.round(onMin), level: p.pct <= RESERVE_PCT ? 'empty' : p.pct <= 45 ? 'low' : 'ok' };
    }
  };
}

/** The readings of the last `hours` from power_log.js files, oldest first. */
function loadHistory(dir, { hours = 16, nowMs = Date.now() } = {}) {
  const out = [];
  let files = []; try { files = fs.readdirSync(dir).filter(f => /^power-\d{4}-\d\d-\d\d-\d{6}\.csv$/.test(f)).sort(); } catch (_) { return out; }
  for (const f of files) {
    const [, Y, M, D, h, m, s] = /^power-(\d{4})-(\d\d)-(\d\d)-(\d\d)(\d\d)(\d\d)/.exec(f), t0 = new Date(+Y, M - 1, +D, +h, +m, +s).getTime();
    if (!(nowMs - t0 < hours * 3600000 && t0 <= nowMs)) continue;
    let L; try { L = fs.readFileSync(path.join(dir, f), 'utf8').split('\n'); } catch (_) { continue; }
    const col = L[0].split(','), at = n => col.indexOf(n), [T, V, A, S] = [at('t_s'), at('volts'), at('amps'), at('speed_mps')];
    for (const l of L.slice(1)) { const c = l.split(','); if (c.length === col.length && c[V] !== '' && c[A] !== '') out.push({ tMs: t0 + c[T] * 1000, volts: +c[V], amps: +c[A], speed: +c[S] }); }
  }
  return out;
}

module.exports = { createBatteryLife, loadHistory, RESERVE_PCT };
