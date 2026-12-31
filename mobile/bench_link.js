/**
 * The phone app (mobile/index.html) on the BENCH ROBOT (tools/pi_bench.js). The app was written for the desk's own server
 * (bridge/, calls like /v1/state); the bench robot's page server (robot/pi/remote_pad.js) speaks its own way (/status, /map,
 * /pad ...). This file stands in between, in the phone: the app calls api('/v1/...') as always, this asks the robot and
 * turns the answer into what the app draws. Nothing about driving or stopping is decided here.
 *
 * Two pictures of the same floor: the robot's map has +y up and h counter-clockwise from +x; the app's room has its corner
 * top left, y down, and th clockwise from "front is up". toRoom / toMap / thOf turn one into the other.
 */
(function (root, make) { const m = make(); if (typeof module === 'object' && module.exports) module.exports = m; else root.MaxBench = m; })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const COARSE = 0.2;                       // m, the app's own map squares
  const r2 = v => Math.round(v * 100) / 100;
  const toRoom = (o, x, y) => [x - o.x, o.y - y];
  const toMap = (o, x, y) => [o.x + x, o.y - y];
  const thOf = h => Math.PI / 2 - h;

  /** The robot's map answer (/map with its picture) -> the app's map. The room is the drawn floor, or else the scan. */
  function roomMap(raw) {
    const im = raw.image; if (!im || !im.w || typeof im.rle !== 'string') return null;
    const plan = Array.isArray(raw.plan) ? raw.plan : [], floors = plan.filter(s => s.kind === 'floor');
    let x0 = im.x0, y0 = im.y0, x1 = im.x0 + im.w * im.cell, y1 = im.y0 + im.h * im.cell;
    if (floors.length) { const xs = floors.flatMap(s => s.pts.map(p => p[0])), ys = floors.flatMap(s => s.pts.map(p => p[1])); x0 = Math.min(...xs); x1 = Math.max(...xs); y0 = Math.min(...ys); y1 = Math.max(...ys); }
    x0 = Math.floor(x0 - 1); y0 = Math.floor(y0 - 1); x1 = Math.ceil(x1 + 1); y1 = Math.ceil(y1 + 1);
    const o = { x: x0, y: y1 }, W = x1 - x0, H = y1 - y0, gw = Math.round(W / COARSE), gh = Math.round(H / COARSE), fw = Math.round(W / im.cell), fh = Math.round(H / im.cell);
    const grid = new Uint8Array(gw * gh), cells = [];   // 0 not seen, 1 seen floor, 2 wall
    let i = 0;
    for (const run of im.rle.split(',')) { if (!run) continue; const v = run.charCodeAt(0) - 48, n = +run.slice(1), end = i + n;
      if (v) for (; i < end; i++) {
        const mx = im.x0 + (i % im.w + 0.5) * im.cell, my = im.y0 + (Math.floor(i / im.w) + 0.5) * im.cell, X = mx - o.x, Y = o.y - my;
        if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
        const k = Math.floor(Y / COARSE) * gw + Math.floor(X / COARSE); if (grid[k] < v) grid[k] = v;
        if (v === 2) { const a = Math.floor(X / im.cell), b = Math.floor(Y / im.cell); if (a < fw && b < fh) cells.push(a, b); }
      }
      i = end; }
    const rows = []; for (let y = 0; y < gh; y++) { let s = ''; for (let x = 0; x < gw; x++) s += '._#'[grid[y * gw + x]]; rows.push(s); }
    const pts = L => L.map(p => toRoom(o, p[0], p[1]).map(r2)), z = raw.zones;
    const out = { width_m: W, height_m: H, cell_m: COARSE, gw, gh, rows, surface: { cell_m: im.cell, cells }, origin: o,
      fast: (raw.fast || []).map(q => toRoom(o, q[0], q[1]).map(r2)),
      stay: z ? [...z.areas.map(a => ({ pts: pts(a.pts), solid: !!a.solid })), ...z.doors.map(d => ({ pts: pts(d.pts), door: true }))] : [] };
    // 'keep' areas are drawn from the stay-out list; 'solid' ones too, both keep their name
    if (plan.length) out.plan = plan.map(s => ({ kind: s.kind === 'keep' || s.kind === 'solid' ? 'note' : s.kind, area: s.kind === 'keep' || s.kind === 'solid' || undefined, name: s.kind === 'door' && !s.closed ? undefined : s.name, seen: s.seen, pts: pts(s.pts) }));
    return out;
  }

  /** What it is doing, in words: [text, 'warn' | '']. */
  function words(st, m, trip) {
    if (st.stopped && st.parked) return ['Parked at ' + st.parked, ''];
    if (st.stopped) return ['Stopped. Press Resume to let it move', 'warn'];
    if (m.looking !== null && m.looking !== undefined) return ['Working out where it is: drive it around', 'warn'];
    if (st.override) return ['PUSH: wall stop is off', 'warn'];
    if (st.summonMap) return [trip ? 'Going to ' + trip : 'Going to the spot you tapped', ''];
    if (st.mode !== 'Follow') return ['Waiting (' + st.mode + ')', ''];
    return st.targetId !== null && st.targetId !== undefined ? ['Following you', ''] : ['Looking for you: walk past it', ''];
  }

  /** /status + /map -> the app's state. o = the corner of the map the app is showing now (null: no map yet). */
  function stateOf(st, m, o, trip) {
    const P = m.pose, at = o && P ? toRoom(o, P.x, P.y) : null, [status, severity] = words(st, m, trip), b = st.battery, known = !(m.looking !== null && m.looking !== undefined);
    const th = P ? thOf(P.h) : 0, going = !!st.summonMap;
    const s = { simulator_connected: true, localization: { source: 'hardware', lost: false }, status, severity, active: !!st.enabled && (going || (st.targetId !== null && st.targetId !== undefined)), mode: going ? 'summon' : String(st.mode || '').toLowerCase(), estop: false,
      pose: at ? { x: at[0], y: at[1], theta: th } : null, footprint: [0.57, 0.57],
      battery: b ? { robot_pct: b.pct, robot_volts: b.volts } : {}, zones: [], unseen: [],
      wheels: (st.wheels || []).filter(w => w.deg !== null).map(w => ({ name: w.name, state: 'ok', angle_deg: w.deg > 180 ? w.deg - 360 : w.deg })),
      bench: { stopped: !!st.stopped, driver: st.driver, mode: st.mode, followSpeed: st.followSpeed, driveSpeed: st.driveSpeed, full: !!st.full, override: !!st.override, messages: (st.messages || []).filter(t => !/^Following #|^Laptop page (NOT )?connected|^=== /.test(t)).slice(-3),
        where: m.where || null, looking: known ? null : m.looking, fit: m.fit, hours: b ? b.hours : null, level: b ? b.level : null, lanCode: st.lanCode || null, lanUrls: st.lanUrls || [], path: null, goal: null } };
    if (!o) return s;
    s.follow = { on: st.mode === 'Follow' && !st.stopped && !going, state: 'following', text: '', people: (m.people || []).map(p => { const q = toRoom(o, p.x, p.y); return { id: p.id, x: q[0], y: q[1], me: p.id === m.targetId }; }) };
    if (known) s.places = (m.places || []).map(p => { const q = toRoom(o, p.x, p.y); return { name: p.name, x: q[0], y: q[1], th: Number.isFinite(p.h) ? thOf(p.h) : undefined }; });
    for (const u of m.bumps || []) for (let k = -2; k <= 2; k++) s.unseen.push(toRoom(o, u.x - Math.sin(u.a) * 0.22 * k, u.y + Math.cos(u.a) * 0.22 * k));   // the bar it bumped into
    if (st.summonMap) { s.bench.goal = toRoom(o, st.summonMap.x, st.summonMap.y); s.bench.path = (st.summonMap.path || []).map(p => toRoom(o, p.x, p.y)); if (trip) { s.active = true; s.mode = 'place'; s.trip = { place: trip }; } }
    if (Array.isArray(m.scan)) s.lidar = m.scan.map(q => ({ angle: Math.atan2(-q[0], -q[1]) * 180 / Math.PI, range: Math.hypot(q[0], q[1]), type: 'obstacle', layer: 'low', ox: 0, oy: 0 }));
    return s;
  }

  /** The app's joystick packet -> the controller message the robot knows (same strengths as the old page). */
  function padOf(b) {
    const one = (v, m) => Math.max(-m, Math.min(m, +v || 0));
    return { kb: true, car: !!b.car, buttons: { rb: true, lb: !!b.push }, axes: { lx: one(b.x * 0.7, 0.7), ly: one(-b.y * 0.7, 0.7), rx: one(b.turn * 0.6, 0.6), ry: 0 } };
  }

  function create({ fetch: f = (...a) => fetch(...a), later = setTimeout, now = () => Date.now(), onLocked = () => {}, wantScan = () => true, line = null } = {}) {
    let map = null, key = 0, last = null, trip = null, brakeTo = 0, braking = false, lastSt = null;
    const fail = (status, text) => { const e = new Error(text); e.statusCode = status; e.response = {}; throw e; };
    async function ask(path, opt = {}, ms = 4000) {
      const c = new AbortController(), t = setTimeout(() => c.abort(), ms); let r;
      try { r = await f(path, { cache: 'no-store', ...opt, signal: c.signal }); if (r.status === 403) { onLocked(); fail(401, 'This phone needs the 6-digit code again.'); }
        const body = r.status === 204 ? null : await r.json().catch(() => null); if (!r.ok) fail(r.status, body && body.why ? body.why : 'The robot said no (' + r.status + ').'); return body; }
      catch (e) { if (e.statusCode) throw e; fail(0, 'No answer from the robot. Check it is on and this phone is on the same Wi-Fi.'); }
      finally { clearTimeout(t); }
    }
    const post = (path, body, ms) => ask(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) }, ms);
    const ok = status => ({ accepted: true, status });
    const moving = () => { if (lastSt && lastSt.stopped) fail(409, 'It is stopped. Press Resume first, then try again.'); };
    // 'I am here', every 0.3 s and on its own: the robot stops when it hears nothing for 2 s, and one late map answer was enough for that.
    // Two may be under way at once; a third waits (a phone that is really gone must not pile them up).
    let beats = 0;
    function beat() { if (beats < 2) { beats++; ask('/alive', { method: 'POST' }, 1200).catch(() => {}).then(() => { beats--; }); } }
    // Best on a line of its own that stays open (line = a WebSocket to /here); the small requests only while that line is not answering.
    let sock = null, heard = 0, opened = 0;
    function onLine() {
      if (!line) return false;
      if (sock && sock.readyState === 1) { try { sock.send('here'); } catch (_) { /* closing */ } if (now() - heard < 900) return true; }
      if (!sock || sock.readyState > 1 || now() - Math.max(heard, opened) > 5000) { try { if (sock) sock.close(); } catch (_) { /* gone */ } opened = now(); try { sock = line(); sock.onopen = sock.onmessage = () => { heard = now(); }; } catch (_) { sock = null; } }
      return false;
    }
    function keepAlive() { if (!onLine()) beat(); later(keepAlive, 250); }
    async function state() {
      const [st, m] = await Promise.all([ask('/status', {}, 2500), ask('/map?app=1&' + (wantScan() ? 'scan=1&' : '') + 'have=' + key, {}, key ? 2500 : 8000)]);
      if (!st || !st.mode) fail(503, 'The robot is still starting.');
      if (m && m.image) { const n = roomMap(m); if (n) { map = n; map.key = m.imageKey; } key = m.imageKey || 0; }
      lastSt = st; if (!st.summonMap) { if (trip && now() - trip.at > 2500) trip = null; } else if (trip) trip.at = now();
      last = stateOf(st, m || {}, map && map.origin, trip && st.summonMap ? trip.name : null); return last;
    }
    // Let go: keep saying so for 1.3 s, so it brakes with the wheels under control (going silent = 0.3 s more at the old speed).
    async function brake() { if (braking) return; braking = true; try { while (now() < brakeTo) { try { await post('/pad', padOf({ x: 0, y: 0, turn: 0 }), 400); } catch (_) { /* the robot lets go by itself */ } await new Promise(r => later(r, 60)); } } finally { braking = false; } }
    async function api(path, method = 'GET', b = {}) {
      b = b || {};
      switch (path) {
        case '/v1/state': return state();
        case '/v1/map': if (!map) fail(503, 'No map yet.'); return map;
        case '/v1/lidar': return { source: 'lidar-view', points: last && last.lidar || [], age_ms: 0 };
        case '/v1/drive': {
          moving(); const still = !(b.x || b.y || b.turn);
          if (still) { brakeTo = now() + 1300; brake(); return ok('Let go: braking'); }
          brakeTo = 0; await post('/pad', padOf(b), 400); return ok(b.push ? 'PUSH: wall stop off, half speed' : 'Driving'); }
        case '/v1/stop': trip = null; brakeTo = 0; for (let k = 0; ; k++) try { await post('/stop', undefined, 900); return ok('Stopped'); } catch (e) { if (k >= 3) throw e; }   // four tries
        case '/v1/resume': await post('/resume'); return ok('It may move again');
        case '/v1/summon': { moving(); if (!map) fail(503, 'No map yet.'); const [x, y] = toMap(map.origin, b.x, b.y); await post('/goto?mx=' + x.toFixed(2) + '&my=' + y.toFixed(2)); return ok('Asked it to go there'); }
        case '/v1/place/go': moving(); await post('/place/go?name=' + encodeURIComponent(b.name)); trip = { name: b.name, at: now() }; return ok('On its way to ' + b.name);
        case '/v1/place/save': await post('/place/save?name=' + encodeURIComponent(b.name)); return ok('Saved ' + b.name + ' here');
        case '/v1/place/remove': await post('/place/del?name=' + encodeURIComponent(b.name)); return ok('Removed ' + b.name);
        case '/v1/follow':
          if (!b.on) { await post('/stop'); return ok('Stopped'); }
          moving(); for (let k = lastSt ? lastSt.modes - lastSt.modeNum : 0; k > 0; k--) { await post('/next'); await new Promise(r => later(r, 80)); }   // Follow is the last mode
          await post('/look'); return ok('Looking for you: walk past it');
        case '/v1/follow/pick': await post('/pick?id=' + b.id); return ok('Following you');
        case '/v1/bump/clear': { const [x, y] = toMap(map.origin, b.x, b.y); await post('/bumps/clear?x=' + x.toFixed(2) + '&y=' + y.toFixed(2)); return ok('Bump mark removed'); }
        case '/v1/unseen/clear': await post('/bumps/clear'); return ok('Bump marks removed');
        case '/v1/speed': await post({ drive: { 1: '/dfaster', '-1': '/dslower' }, follow: { 1: '/faster', '-1': '/slower' } }[b.what][b.step]); return ok('');
        case '/v1/full': await post('/full?on=' + (b.on ? 1 : 0)); return ok(b.on ? '100% speed on' : '100% speed off');
        case '/v1/where': await post('/where/' + b.act + (b.name ? '?name=' + encodeURIComponent(b.name) : '')); key = 0; map = null; return ok('');
        case '/v1/phone/motion': return ok('');
        default: fail(404, 'Not on this robot.');
      }
    }
    return { api, keepAlive, get map() { return map; } };
  }
  return { create, roomMap, stateOf, padOf, words, toRoom, toMap, thOf };
});
