'use strict';
/**
 * Battery log (2026-12-10): one reading a minute for the last 3 hours, for the app's battery graph, and an estimate of
 * the time left at the current rate of use. Saved to a file (if given) so a restart keeps the graph.
 *
 *   const bl = createBatteryLog({ file });
 *   bl.add(pct, volts)      call often: keeps at most one point a minute (the latest reading in that minute)
 *   bl.json()               { step_s: 60, pct: [...oldest..newest], volts: [...], time_left_min, reserve_pct }
 *
 * Time left = straight line through the last 30 minutes of % down to RESERVE_PCT (about 11.8 V at rest, where a lead-acid
 * battery should be charged). null when it isn't going down, or there isn't 10 minutes of data yet.
 */
const fs = require('fs');
const STEP_MS = 60000, KEEP = 180, FIT_POINTS = 30, MIN_FIT_POINTS = 10, RESERVE_PCT = 30;

function createBatteryLog({ file = null, nowMs = () => Date.now() } = {}) {
  let pts = [];   // [tMs, pct, volts]
  if (file) {
    try {
      const j = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (Array.isArray(j)) pts = j.filter(p => Array.isArray(p) && p.length === 3 && Number.isFinite(p[0])).slice(-KEEP);
    } catch (_) {}
  }
  let lastSave = 0;
  function save() {
    if (!file) return;
    try { fs.writeFileSync(file + '.tmp', JSON.stringify(pts)); fs.renameSync(file + '.tmp', file); } catch (_) {}
  }

  function timeLeft() {
    const now = nowMs();
    const fit = pts.filter(p => now - p[0] <= FIT_POINTS * STEP_MS + STEP_MS / 2 && Number.isFinite(p[1]));
    if (fit.length < MIN_FIT_POINTS) return null;
    const t0 = fit[0][0], xs = fit.map(p => (p[0] - t0) / 60000), ys = fit.map(p => p[1]);
    const n = xs.length, mx = xs.reduce((a, b) => a + b) / n, my = ys.reduce((a, b) => a + b) / n;
    let sxy = 0, sxx = 0;
    for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; }
    if (!sxx) return null;
    const slope = sxy / sxx;   // % per minute
    if (!(slope < -0.005)) return null;   // not going down (or barely): no estimate
    const nowPct = ys[n - 1];
    return Math.max(0, Math.round((nowPct - RESERVE_PCT) / -slope));
  }

  return {
    add(pct, volts) {
      if (!Number.isFinite(pct)) return;
      const now = nowMs(), p = [now, +(+pct).toFixed(1), Number.isFinite(volts) ? +(+volts).toFixed(2) : null];
      const last = pts[pts.length - 1];
      if (last && Math.floor(last[0] / STEP_MS) === Math.floor(now / STEP_MS)) pts[pts.length - 1] = p;
      else { pts.push(p); if (pts.length > KEEP) pts = pts.slice(-KEEP); }
      if (now - lastSave >= STEP_MS) { lastSave = now; save(); }
    },
    json() {
      const now = nowMs(), live = pts.filter(p => now - p[0] <= KEEP * STEP_MS);
      return { step_s: STEP_MS / 1000, pct: live.map(p => p[1]), volts: live.map(p => p[2]),
        age_min: live.length ? Math.round((now - live[0][0]) / 60000) : 0, time_left_min: timeLeft(), reserve_pct: RESERVE_PCT };
    }
  };
}

module.exports = { createBatteryLog, RESERVE_PCT };
