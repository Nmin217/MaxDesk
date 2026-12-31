'use strict';
/**
 * Xbox controller plugged into a LAPTOP instead of the Pi (2026-12-23). A web page on the laptop reads the controller
 * (the browser's Gamepad API) and posts it to the Pi 50 times a second. Same interface as xbox.js, so pi_bench.js
 * uses either.
 *
 *   const pad = createRemotePad({ port: 8792 });   pi_bench: --pad web
 *   On the laptop:  ssh -N -L 8792:127.0.0.1:8792 maxdesk@maxdesk5.local   then open http://localhost:8792 (Chrome/Edge)
 *
 * Only reachable through that SSH tunnel: the page listens on the Pi's 127.0.0.1, never on the Wi-Fi, so nobody else
 * on the network can drive. (http://localhost also counts as a secure page, which the browser's Gamepad API needs.)
 * DEADMAN: no update for `timeoutMs` (300 ms; Wi-Fi drop, tab hidden, laptop asleep, controller unplugged) = not
 * connected = every button released, every axis 0, so RB lets go by itself and the motors stop.
 */
const http = require('http'), fs = require('fs'), path = require('path'), zlib = require('zlib');

// The phone app (mobile/), with its translator for this robot. Read once at the start; missing = the old page at / as before.
const APP = (() => { try { const d = path.join(__dirname, '..', '..', 'mobile'), html = fs.readFileSync(path.join(d, 'index.html'), 'utf8'), link = fs.readFileSync(path.join(d, 'bench_link.js'), 'utf8');
  return { html: zlib.gzipSync(html.replace('<script>', () => '<script src="/bench_link.js"></script>\n<script>')), link: zlib.gzipSync(link), manifest: zlib.gzipSync(fs.readFileSync(path.join(d, 'manifest.webmanifest'))) }; } catch (_) { return null; } })();

const BUTTONS = ['a', 'b', 'x', 'y', 'lb', 'rb', 'lt', 'rt', 'back', 'start', 'ls', 'rs'];   // browser "standard" order
const AXES = ['lx', 'ly', 'rx', 'ry'];

function createRemotePad({ port = 8792, host = '127.0.0.1', timeoutMs = 300, now = () => Date.now(), listen = true,
  log = () => {}, lan = false, code = null } = {}) {
  // lan: also serve the page on the WiFi (a phone). The laptop (through the ssh tunnel = from the Pi itself) needs
  // nothing; anything else needs the 6-digit code shown on the laptop page, once (a cookie). STOP never needs it.
  const lanCode = lan ? (code || String(require('crypto').randomInt(0, 1e6)).padStart(6, '0')) : null;
  let badTries = 0, lockedUntil = 0;
  // driver: the device (its address) that pressed Resume last. Only that one counts as somebody at the STOP button: with the page open on the laptop
  // too, the robot drove on when the phone in the owner's hand lost it (31 Dec). null = nobody yet: any page.
  let driver = null; const seenAt = new Map(), whoIs = req => (req.socket && req.socket.remoteAddress) || '?';
  let state = null, at = -Infinity, prev = {}, status = null, stopped = false, pageAt = -Infinity, lookReq = false, modeStep = 0, pickReq = null, speedStep = 0, driveStep = 0, fullReq = null, gotoReq = null, mapProvider = null, scanFn = null, whereFn = null, bumpFn = null, places = null, uwbReq = null, uwbSink = null;
  const edges = new Set();
  let wasConnected = false;

  function feed(msg) {
    if (!msg || typeof msg !== 'object' || !msg.buttons || !msg.axes) return false;
    const b = {}, a = {};
    for (const n of BUTTONS) b[n] = !!msg.buttons[n];
    for (const n of AXES) { const v = +msg.axes[n]; a[n] = Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0; }
    for (const n of BUTTONS) if (b[n] && !prev[n]) edges.add(n);
    prev = b;
    state = { b, a, kb: !!msg.kb, car: !!msg.car };   // kb = arrow keys on the laptop, not a controller
    at = now();
    return true;
  }
  const live = () => state !== null && now() - at <= timeoutMs;

  const pad = {
    get connected() {
      const c = live();
      if (c !== wasConnected) { wasConnected = c; log(c ? 'Laptop controller connected.' : 'Laptop controller lost: released.'); }
      if (!c) { prev = {}; edges.clear(); }
      return c;
    },
    axis(n) { return pad.connected ? state.a[n] || 0 : 0; },
    button(n) { return pad.connected && !!state.b[n]; },
    pressed(n) { if (!pad.connected) return false; const w = edges.has(n); edges.delete(n); return w; },
    feed,
    get keyboard() { return pad.connected && !!state.kb; },
    get car() { return pad.connected && !!state.car; },   // 'steer like a car' ticked on the page: the direction turns with the robot
    setStatus(s) { status = s; },
    get stopped() { return stopped; },
    takeModeStep() { const v = modeStep; modeStep = 0; return v; },   // Tab / Shift+Tab on the page (once)
    modeKey(d) { modeStep = d; },
    takeSpeedStep() { const v = speedStep; speedStep = 0; return v; },   // Slower / Faster on the page
    takeDriveStep() { const v = driveStep; driveStep = 0; return v; },   // Drive slower / faster (hand driving)
    takeFull() { const v = fullReq; fullReq = null; return v; },   // the 100% speed button: true / false (once)
    full(on) { fullReq = !!on; },
    driveKey(d) { driveStep += d; },
    speedKey(d) { speedStep += d; },
    setMapProvider(fn) { mapProvider = fn; },
    setScan(fn) { scanFn = fn; },   // the last LiDAR turn, metres from the robot's centre: [[x, y], ...] (the app draws it)
    setWhere(fn) { whereFn = fn; },   // (act, name) -> { ok, why }: 'guess' = work out where it is, 'new' = call this place <name>, 'free' = just driving, keep nothing
    setPlaces(p) { places = p; },   // { list() -> [{name,x,y}], save(name), remove(name) }: named spots on the office map
    setBumps(fn) { bumpFn = fn; },   // (x, y) or (): take away the bump mark there, or all
    takeGoto() { const v = gotoReq; gotoReq = null; return v; },   // a tap on an empty spot of the map (once)
    goto(x, y) { gotoReq = { x, y }; },
    takeUwb() { const v = uwbReq; uwbReq = null; return v; },   // follow: 'tracker' | 'phone' | 'off' (once)
    setUwb(fn) { uwbSink = fn; },   // distances a phone app measured: { A: metres, ... }
    takePick() { const v = pickReq; pickReq = null; return v; },   // the page's map: 'that dot is me' (once)
    pick(id) { pickReq = id; },
    takeLook() { const v = lookReq; lookReq = false; return v; },   // the page's 'Find me again' button (once)
    look() { lookReq = true; },
    pageSeen() { pageAt = now(); },                               // (tests) as if the page asked
    get pageAlive() { return now() - (driver === null ? pageAt : seenAt.has(driver) ? seenAt.get(driver) : -Infinity) <= 2000; },
    get driverGone() { return driver !== null && !pad.pageAlive; },           // the page polls every 0.5 s   // the page's STOP button: nothing moves until Resume
    stop(why) { stopped = true; log(typeof why === 'string' ? why : 'STOP pressed on the laptop page.'); },
    resume(by = null) { driver = by; stopped = false; log('Resumed from the laptop page.'); },   // shown on the laptop page (pi_bench: mode, enabled, messages)
    close() { if (server) server.close(); }
  };

  const isLocal = req => { const a = req.socket.remoteAddress || ''; return a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1'; };
  function lanUrls() {
    const out = [];
    for (const [name, list] of Object.entries(require('os').networkInterfaces()))
      for (const a of list || []) if (a.family === 'IPv4' && !a.internal) out.push(`http://${a.address}:${port}  (${name})`);
    return out;
  }
  const cookieCode = req => { const m = /(?:^|;\s*)md=(\d{6})/.exec(req.headers.cookie || ''); return m ? m[1] : null; };
  function allowed(req, res) {
    if (!lanCode || isLocal(req)) return true;
    if (req.method === 'POST' && req.url === '/stop') return true;   // anyone may stop it
    if (cookieCode(req) === lanCode) return true;
    const m = /^\/\?code=(\d{6})$/.exec(req.url);
    if (m && now() >= lockedUntil) {
      if (m[1] === lanCode) {
        badTries = 0; log('Phone page: code accepted.');
        res.writeHead(302, { location: '/', 'set-cookie': `md=${lanCode}; Path=/; HttpOnly; SameSite=Strict; Max-Age=86400` }); res.end();
        return false;
      }
      if (++badTries >= 5) { lockedUntil = now() + 60000; badTries = 0; log('Phone page: 5 wrong codes, locked for 60 s.'); }
    }
    res.writeHead(req.url.startsWith('/status') || req.url.startsWith('/map') || req.method === 'POST' ? 403 : 200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    res.end(CODE_PAGE(m ? (now() < lockedUntil ? 'Too many wrong codes: wait a minute.' : 'Wrong code, try again.') : ''));
    return false;
  }

  let server = null;
  if (listen) {
    server = http.createServer((req, res) => {
      if (!allowed(req, res)) return;
      if (req.method === 'POST' && req.url === '/uwb') {   // from a phone APP. Before pageAt: it must not count as somebody at the STOP button
        let body = '';
        req.on('data', c => { body += c; if (body.length > 1024) req.destroy(); });
        req.on('end', () => { let n = 0; try { n = uwbSink ? uwbSink(JSON.parse(body)) : 0; } catch (_) { n = 0; } res.writeHead(n ? 204 : 400); res.end(); });
        return;
      }
      pageAt = now(); seenAt.set(whoIs(req), pageAt); if (seenAt.size > 50) for (const [k, t] of seenAt) if (pageAt - t > 60000) seenAt.delete(k);   // any other request = the laptop page is open and the link works
      if (req.url === '/alive') { res.writeHead(204, { 'cache-control': 'no-store' }); res.end(); return; }   // the phone app: 'I am here', nothing else, so a slow map answer never looks like a lost phone (31 Dec: 35 stops in 5 minutes)
      if (req.method === 'GET' && req.url === '/status') {   // the page asks this even with no controller
        res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
        const st = { ...(status || {}) };
        if (lanCode && isLocal(req)) { st.lanCode = lanCode; st.lanUrls = lanUrls(); }   // shown on the laptop only
        res.end(JSON.stringify(st));
      } else if (req.method === 'POST' && (req.url === '/next' || req.url === '/prev')) {
        modeStep = req.url === '/next' ? 1 : -1; res.writeHead(204); res.end();
      } else if (req.method === 'GET' && (req.url === '/map' || req.url.startsWith('/map?'))) {   // the office map (--map)
        // ?have=<imageKey>: the page already has that picture, so send only the robot/people/route (small: the big
        // picture on every poll held up the arrow-key messages enough to trip the 0.3 s dead-man, 2026-12-23)
        const ask = new URL(req.url, 'http://x').searchParams, have = +ask.get('have') || 0;
        let m = null; try { m = mapProvider ? mapProvider({ have }) : null; } catch (_) { m = null; }
        if (m && ask.has('app') && !m.image) { m = { ...m }; delete m.zones; }   // it got those with the picture
        if (m && ask.has('scan') && scanFn) try { m = { ...m, scan: scanFn() }; } catch (_) { /* no scan yet */ }
        const s = JSON.stringify(m || {}), head = { 'content-type': 'application/json', 'cache-control': 'no-store' };
        if (s.length > 9000 && /gzip/.test(req.headers['accept-encoding'] || '')) zlib.gzip(s, { level: 4 }, (e, z) => { res.writeHead(mapProvider ? 200 : 404, e ? head : { ...head, 'content-encoding': 'gzip' }); res.end(e ? s : z); });   // the picture: ~170 KB -> ~40; packed on another thread
        else { res.writeHead(mapProvider ? 200 : 404, head); res.end(s); }
      } else if (req.method === 'POST' && req.url.startsWith('/where/')) {
        const q = new URL(req.url, 'http://x'); let out = { ok: false, why: 'no office map' };
        try { if (whereFn) out = whereFn(q.pathname.slice(7), (q.searchParams.get('name') || '').trim()); } catch (e) { out = { ok: false, why: e.message }; }
        res.writeHead(out.ok ? 200 : 400, { 'content-type': 'application/json' }); res.end(JSON.stringify(out));
      } else if (req.method === 'POST' && req.url.startsWith('/place/')) {   // named spots: save / go / del
        const q = new URL(req.url, 'http://x'), act = q.pathname.slice(7), name = (q.searchParams.get('name') || '').trim().slice(0, 30);
        let out = { ok: false };
        if (places && name) {
          if (act === 'save') out = { ok: !!places.save(name) };
          else if (act === 'del') out = { ok: !!places.remove(name) };
          else if (act === 'go') { const p = places.list().find(v => v.name === name); if (p) { gotoReq = { x: p.x, y: p.y, h: p.h, frame: 'map', place: p.name }; out = { ok: true }; } }
        }
        res.writeHead(out.ok ? 200 : 400, { 'content-type': 'application/json' }); res.end(JSON.stringify(out));
      } else if (req.method === 'POST' && (req.url === '/bumps/clear' || req.url.startsWith('/bumps/clear?'))) {   // ?x=&y= = that one only
        const q = new URL(req.url, 'http://x').searchParams, x = parseFloat(q.get('x')), y = parseFloat(q.get('y')), one = q.has('x') || q.has('y');
        if (bumpFn && (!one || (Number.isFinite(x) && Number.isFinite(y)))) { if (one) bumpFn(x, y); else bumpFn(); }
        res.writeHead(204); res.end();
      } else if (req.method === 'POST' && req.url.startsWith('/follow?who=')) {
        const w = req.url.slice(12); if (['tracker', 'phone', 'off'].includes(w)) uwbReq = w; res.writeHead(204); res.end();
      } else if (req.method === 'POST' && req.url === '/come') {
        gotoReq = { tag: true }; res.writeHead(204); res.end();
      } else if (req.method === 'POST' && req.url.startsWith('/goto?')) {
        const q = new URL(req.url, 'http://x').searchParams, x = +q.get('x'), y = +q.get('y'), mx = +q.get('mx'), my = +q.get('my');
        if (q.has('mx') && Number.isFinite(mx) && Number.isFinite(my) && Math.hypot(mx, my) < 100) gotoReq = { x: mx, y: my, frame: 'map' };
        else if (Number.isFinite(x) && Number.isFinite(y) && Math.hypot(x, y) < 20) gotoReq = { x, y };
        res.writeHead(204); res.end();
      } else if (req.method === 'POST' && req.url.startsWith('/pick?id=')) {
        const id = parseInt(req.url.slice(9), 10);
        if (Number.isFinite(id)) pickReq = id;
        res.writeHead(204); res.end();
      } else if (req.method === 'POST' && (req.url === '/full?on=1' || req.url === '/full?on=0')) {
        fullReq = req.url.endsWith('1'); res.writeHead(204); res.end();
      } else if (req.method === 'POST' && (req.url === '/dfaster' || req.url === '/dslower')) {
        driveStep += req.url === '/dfaster' ? 1 : -1; res.writeHead(204); res.end();
      } else if (req.method === 'POST' && (req.url === '/faster' || req.url === '/slower')) {
        speedStep += req.url === '/faster' ? 1 : -1; res.writeHead(204); res.end();
      } else if (req.method === 'POST' && req.url === '/look') {
        lookReq = true; res.writeHead(204); res.end();
      } else if (req.method === 'POST' && (req.url === '/stop' || req.url === '/resume')) {
        if (req.url === '/stop') pad.stop(); else pad.resume(whoIs(req));
        res.writeHead(204); res.end();
      } else if (req.method === 'POST' && req.url === '/pad') {
        let body = '';
        req.on('data', c => { body += c; if (body.length > 4096) req.destroy(); });
        req.on('end', () => {
          let ok = false;
          try { ok = feed(JSON.parse(body)); } catch (_) { ok = false; }
          if (!ok) { res.writeHead(400); res.end(); return; }
          res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
          res.end(JSON.stringify(status || {}));
        });
      } else {
        const p = req.url.split('?')[0], a = APP && req.method === 'GET' && (p === '/' ? [APP.html, 'text/html'] : p === '/bench_link.js' ? [APP.link, 'text/javascript'] : p === '/manifest.webmanifest' ? [APP.manifest, 'application/manifest+json'] : null);
        if (a) { res.writeHead(200, { 'content-type': a[1] + '; charset=utf-8', 'content-encoding': 'gzip', 'cache-control': 'no-store' }); res.end(a[0]); return; }
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });   // /old (and anything unknown): the page from before the app
        res.end(PAGE);
      }
    });
    // The phone's 'I am here' line (WebSocket /here): one connection that stays open, so a busy page, a late map answer or a new connection's
    // handshake can't hold it up (31 Dec). Only 'here' counts; anything else said on it is ignored. Same code as the page, same site only.
    server.on('upgrade', (req, sock) => {
      sock.on('error', () => {}); const key = req.headers['sec-websocket-key'];
      if (req.url !== '/here' || !key || (lanCode && !isLocal(req) && cookieCode(req) !== lanCode) || (req.headers.origin && req.headers.origin.replace(/^https?:\/\//, '') !== req.headers.host)) { sock.end('HTTP/1.1 403 Forbidden\r\n\r\n'); return; }
      sock.setNoDelay(true); sock.setTimeout(15000, () => sock.destroy());
      sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + require('crypto').createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64') + '\r\n\r\n');
      const who = whoIs(req); let b = Buffer.alloc(0);
      sock.on('data', d => { b = Buffer.concat([b, d]); let told = false;
        while (b.length >= 6) { const n = b[1] & 127, op = b[0] & 15; if (!(b[1] & 128) || n > 100 || op === 8) { sock.destroy(); return; } if (b.length < 6 + n) break;   // the page only ever sends one short word
          if (op === 1 && n === 4 && 'here'.split('').every((c, i) => (b[6 + i] ^ b[2 + i]) === c.charCodeAt(0))) told = true; b = b.subarray(6 + n); }
        if (told) { pageAt = now(); seenAt.set(who, pageAt); sock.write(Buffer.from([0x81, 2, 111, 107])); } });   // 'ok' back: the page knows the line works
    });
    server.listen(port, lan ? '0.0.0.0' : host, () => {
      log(`Laptop controller page on the Pi's ${lan ? '0.0.0.0' : host}:${port}. On the laptop: ` +
        `ssh -N -L ${port}:127.0.0.1:${port} maxdesk@maxdesk5.local, then open http://localhost:${port}`);
      if (lan) log(`Phone page: open ${lanUrls().map(u => u.split(' ')[0]).join(' or ')} on a phone on the same WiFi; the code is on the laptop page.`);
    });
  }
  return pad;
}

const CODE_PAGE = msg => `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>MaxDesk</title></head><body style="margin:0;font:20px system-ui,sans-serif;background:#111;color:#eee;padding:24px">
<h2>MaxDesk phone page</h2><p>Type the 6-digit code shown on the laptop page.</p>
<form method="get" action="/"><input name="code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autofocus
 style="font-size:32px;width:7em;padding:8px;letter-spacing:4px"> <button style="font-size:24px;padding:8px 18px">Go</button></form>
<p style="color:#ff6b6b">${msg}</p>
<button onclick="fetch('/stop',{method:'POST'})" style="margin-top:30px;font-size:30px;font-weight:700;padding:14px 40px;background:#d1242f;color:#fff;border:0;border-radius:12px">STOP</button>
</body></html>`;

const PAGE = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>MaxDesk controller</title><style>body{margin:0;font:18px system-ui,sans-serif;background:#111;color:#eee;padding:20px}
#s{font-size:26px;margin:10px 0}.ok{color:#3ddc84}.bad{color:#ff6b6b}.rb{display:inline-block;padding:8px 14px;border-radius:8px;background:#333;margin-top:10px}
.rb.on{background:#ff8a2a;color:#000}small{color:#aaa}</style></head><body>
<h2>MaxDesk: drive with the controller on this computer</h2>
<div id="s">Press any button on the controller…</div>
<button id="stop" style="font-size:30px;font-weight:700;padding:14px 40px;background:#d1242f;color:#fff;border:0;border-radius:12px;cursor:pointer">STOP</button>
 <button id="look" style="font-size:18px;padding:10px 20px;margin-left:12px;border-radius:10px;cursor:pointer">Find me again</button>
 <button id="prevm" style="font-size:18px;padding:10px 16px;margin-left:12px;border-radius:10px">&#9664; Mode</button>
<button id="nextm" style="font-size:18px;padding:10px 16px;border-radius:10px">Mode &#9654;</button>
 <span style="margin-left:12px;white-space:nowrap"><button id="slower" style="font-size:18px;padding:10px 16px;border-radius:10px">Slower</button>
<span id="spd" style="font-size:18px;margin:0 6px">speed ?</span><button id="faster" style="font-size:18px;padding:10px 16px;border-radius:10px">Faster</button></span>
<button id="resume" style="font-size:18px;padding:10px 20px;margin-left:12px;border-radius:10px;cursor:pointer">Resume</button>
<div id="bat" style="font-size:20px;margin-top:12px"></div>
<div id="mode" style="font-size:34px;font-weight:700;margin-top:14px">Mode: ?</div><div id="en" style="font-size:22px;margin:6px 0"></div>
<div id="help" style="font-size:20px;color:#9ecbff;margin:8px 0"></div><div id="rb" class="rb">RB (hold to drive)</div>
 <div style="margin-top:12px"><button id="summon" style="font-size:26px;font-weight:700;padding:12px 34px;background:#ff8a2a;color:#000;border:0;border-radius:12px;cursor:pointer">SUMMON</button>
 <button id="view" style="font-size:18px;padding:10px 16px;margin-left:8px;border-radius:10px;display:none">Office map</button>
 <button id="dots" style="font-size:18px;padding:10px 16px;margin-left:8px;border-radius:10px;display:none">Show LiDAR dots</button>
 <button id="nobump" style="font-size:18px;padding:10px 16px;margin-left:8px;border-radius:10px;display:none">Clear bump marks</button>
 <div id="uwb" style="margin-top:10px;display:none;font-size:18px"><button id="come" style="font-size:24px;font-weight:700;padding:12px 28px;background:#3ddc84;color:#000;border:0;border-radius:12px">COME TO ME</button>
 <span style="color:#9ecbff;margin-left:10px">Follow:</span> <button data-w="tracker" style="font-size:18px;padding:10px 14px;border-radius:10px">Tracker</button>
 <button data-w="phone" style="font-size:18px;padding:10px 14px;border-radius:10px">iPhone</button> <button data-w="off" style="font-size:18px;padding:10px 14px;border-radius:10px">Anyone</button>
 <div id="uwbs" style="color:#aaa;font-size:15px;margin-top:4px"></div></div>
 <div id="where" style="margin-top:10px;font-size:18px;display:none"><span style="color:#9ecbff">Where it is:</span> <b id="wname"></b><br>
 <button id="wguess" style="font-size:16px;padding:8px 12px;border-radius:10px;margin-top:6px">Work it out again</button>
 <button id="wnew" style="font-size:16px;padding:8px 12px;border-radius:10px">This is a new place</button>
 <button id="wfree" style="font-size:16px;padding:8px 12px;border-radius:10px">Just driving (save no map)</button> <span id="wmsg" style="color:#ff8a2a"></span></div>
 <div id="places" style="margin-top:10px;display:none"><span style="color:#9ecbff;font-size:18px">Places:</span> <span id="plist"></span>
 <button id="psave" style="font-size:16px;padding:8px 12px;border-radius:10px">+ Save where the robot is</button>
 <button id="pdel" style="font-size:16px;padding:8px 12px;border-radius:10px">Remove a place</button>
 <div style="color:#aaa;font-size:14px">Park the robot at a spot you use (your desk), tap "+ Save", name it. Then tap the name from anywhere = it drives there and finds you.</div></div>
<span id="sumhint" style="margin-left:12px;font-size:20px;color:#ff8a2a"></span><br><canvas id="map" width="420" height="420" style="max-width:100%;background:#1b1b1b;border-radius:10px;cursor:crosshair"></canvas>
<div style="color:#9ecbff;font-size:16px">People the LiDAR sees (robot in the middle, its front at the top). <b>Click the dot that is you</b> to follow you. <b>SUMMON</b>, then tap a spot = it drives there (orange X), then follows you. Green = the one it follows.</div></div>
<div id="pad" style="margin-top:12px;user-select:none;-webkit-user-select:none">
 <div style="margin-bottom:8px"><span style="font-size:18px">Drive speed:</span> <button id="dslower" style="font-size:18px;padding:8px 14px;border-radius:10px">Slower</button>
 <b id="dspd" style="font-size:20px;margin:0 8px">?</b><button id="dfaster" style="font-size:18px;padding:8px 14px;border-radius:10px">Faster</button>
 <button id="full" style="font-size:18px;padding:8px 14px;border-radius:10px;margin-left:6px">100% speed</button>
 <span style="color:#aaa;font-size:14px">for driving by hand (arrows, buttons, controller). Follow and Summon are not changed by this.</span></div>
 <div id="stick" style="position:relative;width:200px;height:200px;border-radius:50%;background:#1b1b1b;border:2px solid #555;touch-action:none;display:inline-block;vertical-align:middle;margin:4px 18px 10px 0"><div id="knob" style="position:absolute;width:64px;height:64px;border-radius:50%;background:#ff8a2a;left:68px;top:68px;pointer-events:none"></div></div>
 <div style="display:inline-block;vertical-align:middle"><button data-d="tl" style="font-size:26px;padding:26px 24px;border-radius:14px">&#8634; Turn</button>
 <button data-d="tr" style="font-size:26px;padding:26px 24px;border-radius:14px">Turn &#8635;</button><br>
 <label style="font-size:16px;color:#ddd;display:inline-block;margin-top:10px"><input type="checkbox" id="car"> Steer like a car (direction turns with the robot)</label></div>
 <div style="color:#aaa;font-size:15px;margin-bottom:8px">Thumb on the circle = drive any way, other thumb on Turn = turn at the same time. It keeps going the same way across the room while it turns.</div>
 <button data-d="fw" style="font-size:22px;padding:12px 22px;border-radius:10px">&#9650; Forward</button>
 <button data-d="bk" style="font-size:22px;padding:12px 22px;border-radius:10px">&#9660; Back</button>
 <button data-d="sl" style="font-size:22px;padding:12px 18px;border-radius:10px">&#9664; Slide left</button>
 <button data-d="sr" style="font-size:22px;padding:12px 18px;border-radius:10px">Slide right &#9654;</button>
 <button id="pushm" style="font-size:22px;padding:12px 18px;border-radius:10px;background:#7a3b00;color:#fff">PUSH: off</button>
 <div style="color:#aaa;font-size:15px">Hold a button to drive (let go = stop). Tap PUSH to turn it on: then the buttons drive with the wall stop OFF at
 half speed, for ramps and tight spots the LiDAR blocks: watch it. Several at once is fine. Keyboard: arrow keys or W A S D = slide any way without turning, Q / E = turn (tap = 15 degrees, hold = keep turning; it goes on following you), hold Shift too to push.</div></div>
 <div id="lan" style="margin-top:10px;font-size:18px;color:#ffd27a"></div>
<div id="msgs" style="margin-top:14px;font-size:17px;color:#ffd27a;white-space:pre-line"></div><div id="wh" style="margin-top:8px;color:#aaa"></div>
<p><small>Keep this tab in front: if it's hidden, the computer sleeps or the connection drops, the Pi lets go of RB by
itself within 0.3 s and the motors stop. Start / Back change the mode (with RB released).</small></p><pre id="d"></pre>
<script>
const B=['a','b','x','y','lb','rb','lt','rt','back','start','ls','rs'],A=['lx','ly','rx','ry'];
const s=document.getElementById('s'),rb=document.getElementById('rb'),d=document.getElementById('d');let fails=0;
const $=id=>document.getElementById(id);
let goal=null,tagAt=null;
function showBat(b){const e=$('bat');if(!b){e.textContent='';return}const [x,y]=b.hours;
 e.textContent='Battery about '+b.pct+'% ('+b.volts.toFixed(2)+' V). '+(b.level==='empty'?'CHARGE IT NOW.':(b.level==='low'?'Charge it soon: ':'')+(x===y?'about '+x:x+' to '+y)+' h left switched on'+(b.rough?' (rough, needs 45 min of data)':'')+'. Driving has used '+b.driveWh.toFixed(1)+' Wh.');
 e.style.color=b.level==='ok'?'#3ddc84':b.level==='low'?'#ffd27a':'#ff6b6b'}
function showUwb(u){$('uwb').style.display=u?'':'none';tagAt=u&&u.at;if(!u)return;$('come').disabled=!u.at;$('come').style.opacity=u.at?1:0.4;
 document.querySelectorAll('#uwb button[data-w]').forEach(b=>{b.style.outline=b.dataset.w===u.who?'4px solid #3ddc84':''});const h=u.heard[u.who]||[];
 $('uwbs').textContent=u.who==='off'?'Follows whoever walks past.':u.at?'Heard '+Math.hypot(u.at.x,u.at.y).toFixed(1)+' m away (green ring).':'Not found: '+h.length+' of '+u.boards.length+' boards hear it.'}
function show(st){if(!st||!st.mode)return;goal=st.summon||null;showUwb(st.uwb);showBat(st.battery);if(st.followSpeed)$('spd').textContent='Follow '+st.followSpeed.toFixed(2)+' m/s';fullOn=!!st.full;$('full').textContent=fullOn?'100% speed: ON':'100% speed';$('full').style.background=fullOn?'#d1242f':'';$('full').style.color=fullOn?'#fff':'';if(st.driveSpeed){$('dspd').textContent=st.driveSpeed.toFixed(2)+' m/s'+(st.driveSpeed>=4.4?' FULL':'');$('dspd').style.color=st.driveSpeed>1.6?'#ff6b6b':''};if(st.lanCode)$('lan').textContent='Phone page: open '+(st.lanUrls||[]).join(' or ')+' on your phone (same WiFi), code '+st.lanCode;people=st.people||[];tid=st.targetId;drawMap();$('mode').textContent='Mode '+st.modeNum+'/'+st.modes+': '+st.mode+(st.handsFree?' (hands-free)':'');
 $('en').textContent=st.stopped?'STOPPED from this page: press Resume to allow moving again':st.enabled?'ENABLED: wheels can move':'Disabled (hold RB to run; Start / Back = change mode with RB released)';$('en').style.color=st.enabled?'#ff8a2a':'#aaa';
 $('help').textContent=st.help+(st.wallStop?(st.override?'':'  Wall stop is ON.'):'');if(st.override){$('en').textContent='OVERRIDE: wall stop OFF, half speed (let go of LB to end)';$('en').style.color='#ff3b3b'}$('msgs').textContent=(st.messages||[]).slice(-3).join('\\n');
 $('wh').textContent='Wheels: '+(st.wheels||[]).map(w=>w.name+' '+(w.deg===null?'--':w.deg+'°')).join('   ')}
const MAP=$('map'),MX=MAP.getContext('2d'),SC=70;let people=[],tid=null;
const toPx=p=>[210-p.y*SC,210-p.x*SC];
function drawMap(){if(office)return drawOffice();mapSize();MX.clearRect(0,0,420,420);MX.strokeStyle='#333';for(let r=1;r<=3;r++){MX.beginPath();MX.arc(210,210,r*SC,0,7);MX.stroke()}
 MX.fillStyle='#666';MX.font='12px system-ui';for(let r=1;r<=3;r++)MX.fillText(r+' m',214,210-r*SC-3);
 MX.fillStyle='#ff8a2a';MX.fillRect(210-15,210-15,30,30);MX.fillStyle='#000';MX.fillRect(210-4,210-15,8,6);
 if(goal){const [gx,gy]=toPx(goal);MX.strokeStyle='#ff8a2a';MX.lineWidth=4;MX.beginPath();MX.moveTo(gx-10,gy-10);MX.lineTo(gx+10,gy+10);MX.moveTo(gx+10,gy-10);MX.lineTo(gx-10,gy+10);MX.stroke();MX.lineWidth=1}
 if(M&&M.pose&&M.bumps){const P=M.pose,c=Math.cos(P.h),s=Math.sin(P.h);drawBumps(b=>toPx({x:(b.x-P.x)*c+(b.y-P.y)*s,y:-(b.x-P.x)*s+(b.y-P.y)*c}))}
 if(tagAt){const [x,y]=toPx(tagAt);MX.strokeStyle='#3ddc84';MX.lineWidth=3;MX.beginPath();MX.arc(x,y,20,0,7);MX.stroke();MX.lineWidth=1}
 for(const p of people){const [x,y]=toPx(p);MX.beginPath();MX.arc(x,y,p.id===tid?13:10,0,7);MX.fillStyle=p.id===tid?'#3ddc84':'#9ecbff';MX.fill();
  MX.fillStyle='#000';MX.font='bold 11px system-ui';MX.textAlign='center';MX.fillText(p.id,x,y+4);MX.textAlign='start'}}
let armed=false,office=false,M=null,mapImg=null,mapKey='',plKey='';
function drawPlaces(){const L=(M&&M.places)||[],k=JSON.stringify(L);$('places').style.display='';if(k===plKey)return;plKey=k;const el=$('plist');el.innerHTML='';
 if(!L.length){el.textContent='(none yet) ';return}
 for(const p of L){const b=document.createElement('button');b.textContent='Go to: '+p.name;b.style.cssText='font-size:20px;font-weight:700;padding:10px 16px;margin:4px;border-radius:10px;background:#ff8a2a;color:#000;border:0';
  b.onclick=()=>fetch('/place/go?name='+encodeURIComponent(p.name),{method:'POST'});el.appendChild(b)}}
$('psave').onclick=()=>{const n=prompt('Name for the spot where the robot is now (e.g. My desk):');if(n&&n.trim())fetch('/place/save?name='+encodeURIComponent(n.trim()),{method:'POST'}).then(()=>{plKey='';pollMap()})};
$('pdel').onclick=()=>{const n=prompt('Name of the place to remove:');if(n&&n.trim())fetch('/place/del?name='+encodeURIComponent(n.trim()),{method:'POST'}).then(()=>{plKey='';pollMap()})};
const whereTo=async(a,n)=>{const r=await fetch('/where/'+a+(n?'?name='+encodeURIComponent(n):''),{method:'POST'}),o=await r.json().catch(()=>({}));$('wmsg').textContent=o.ok?'':(o.why||'Did not work');mapKey='';pollMap()};
$('wguess').onclick=()=>whereTo('guess');$('wfree').onclick=()=>whereTo('free');$('wnew').onclick=()=>{const n=prompt('Name of this place (e.g. MIE):');if(n&&n.trim())whereTo('new',n.trim())};
$('view').onclick=()=>{office=!office;$('dots').style.display=office&&PLAN?'':'none';$('view').textContent=office?'Near me':'Office map';drawMap()};
let FUR=null,IM=null,FAST=[],PLAN=null,dots=false,shown=false;   // shown: it knows where it is = the drawn map comes up by itself, once
$('dots').onclick=()=>{dots=!dots;$('dots').textContent=dots?'Hide LiDAR dots':'Show LiDAR dots';drawMap()};
$('nobump').onclick=()=>{if(confirm('Remove all red bump marks? The robot will drive there again.'))fetch('/bumps/clear',{method:'POST'})};
// red bar = it bumped into something there that the LiDAR can't see
function drawBumps(px){for(const b of M&&M.bumps||[]){const u=-Math.sin(b.a)*0.49,v=Math.cos(b.a)*0.49,[x0,y0]=px({x:b.x-u,y:b.y-v}),[x1,y1]=px({x:b.x+u,y:b.y+v}),[x,y]=px(b);MX.strokeStyle='#ff3b3b';MX.lineWidth=5;MX.beginPath();MX.moveTo(x0,y0);MX.lineTo(x1,y1);MX.stroke();MX.lineWidth=1;MX.fillStyle='#ff3b3b';MX.beginPath();MX.arc(x,y,6,0,7);MX.fill();MX.font='bold 13px system-ui';MX.fillText('bump',x+9,y-7)}}
async function pollMap(){try{const r=await fetch('/map?have='+(mapKey||0),{cache:'no-store'});if(!r.ok)return;const m=await r.json();
 if(m.image&&m.image.rle!==undefined){let cells='';for(const run of m.image.rle.split(',')){if(run)cells+=run[0].repeat(+run.slice(1))}m.image.cells=cells}
 if(m.fast)FAST=m.fast;if(m.image){IM=m.image;PLAN=m.plan||null;if(!PLAN)shown=false;else if(!shown){shown=true;if(!office)$('view').click()}}$('dots').style.display=office&&PLAN?'':'none';M=m;M.image=IM;$('nobump').style.display=(m.bumps||[]).length?'':'none';$('view').style.display='';$('where').style.display='';$('wname').textContent=m.where?m.where:m.looking!==null&&m.looking!==undefined?(m.stopped?'not known yet. Press Resume, then drive it around: it has to move to find out':'working it out, drive or lead it around')+' ('+m.looking+' m so far)':'just driving, no map saved';drawPlaces();
 if(M.image&&M.image.w){const k=m.imageKey;
  if(m.image&&k!==mapKey){mapKey=k;const c=document.createElement('canvas');c.width=M.image.w;c.height=M.image.h;const g=c.getContext('2d'),d=g.createImageData(M.image.w,M.image.h);
   for(let j=0;j<M.image.h;j++)for(let i=0;i<M.image.w;i++){const v=M.image.cells[j*M.image.w+i],o=((M.image.h-1-j)*M.image.w+i)*4;
    const col=v==='2'?[230,230,230]:v==='1'?[60,60,60]:[27,27,27];d.data[o]=col[0];d.data[o+1]=col[1];d.data[o+2]=col[2];d.data[o+3]=255}
   g.putImageData(d,0,0);mapImg=c;
   for(let k=0;k<d.data.length;k+=4)if(d.data[k]===230){d.data[k]=176;d.data[k+1]=148;d.data[k+2]=112}else d.data[k+3]=0;FUR=document.createElement('canvas');FUR.width=c.width;FUR.height=c.height;FUR.getContext('2d').putImageData(d,0,0)}}
 if(office)drawMap()}catch(e){}}
setInterval(pollMap,1500);pollMap();
// office view: map coords -> canvas (fit the map, +y up)
function ofit(){const im=M.image,w=im.w*im.cell,h=im.h*im.cell,s=Math.min((MAP.width-20)/w,(MAP.height-20)/h);return {s,ox:MAP.width/2-(im.x0+w/2)*s,oy:MAP.height/2+(im.y0+h/2)*s}}
// near me: 420 x 420. The whole building needs more room: 1000 wide, as high as its shape asks
function mapSize(){const im=office&&M&&M.image&&M.image.w?M.image:null,w=im?1000:420,h=im?Math.max(300,Math.min(1000,Math.round(980*im.h/im.w)+40)):420;if(MAP.width!==w||MAP.height!==h){MAP.width=w;MAP.height=h}}
const PL={wall:['#f2f2f2',4],clear:['#6cc6ff',3],rail:['#c9a26b',3],door:['#8bd17c',3]};
function drawPlan(F){const path=(s,shut)=>{MX.beginPath();s.pts.forEach((q,k)=>{const [x,y]=oPx({x:q[0],y:q[1]},F);k?MX.lineTo(x,y):MX.moveTo(x,y)});if(shut)MX.closePath()},of=k=>PLAN.filter(s=>k.includes(s.kind));
 MX.lineCap='round';if(!dots)for(const s of of(['floor'])){path(s,1);MX.fillStyle='#39424f';MX.fill()}
 // what the LiDARs see standing on the floor, new things too: brown, inside the drawn floor only
 if(!dots&&FUR){const im=M.image,[ax,ay]=oPx({x:im.x0,y:im.y0+im.h*im.cell},F);MX.save();MX.beginPath();for(const s of of(['floor']))s.pts.forEach((q,k)=>{const [x,y]=oPx({x:q[0],y:q[1]},F);k?MX.lineTo(x,y):MX.moveTo(x,y)});MX.clip();MX.drawImage(FUR,ax,ay,im.w*im.cell*F.s,im.h*im.cell*F.s);MX.restore()}
 for(const s of of(['item','low','ramp'])){path(s,1);MX.fillStyle=s.kind==='ramp'?'#3f7d4a':s.kind==='low'?'#6a5a3a':'#6d7684';MX.globalAlpha=dots?0.45:1;MX.fill();MX.globalAlpha=1}
 for(const s of of(['door','rail','wall','clear'])){path(s);MX.strokeStyle=PL[s.kind][0];MX.lineWidth=PL[s.kind][1];MX.stroke()}
 MX.lineWidth=1;MX.lineCap='butt'}
function planNames(F){MX.font='12px system-ui';MX.textAlign='center';for(const s of PLAN){if(!s.name||s.kind==='wall'||s.kind==='door'&&!s.closed)continue;const xs=s.pts.map(q=>q[0]),ys=s.pts.map(q=>q[1]),a=Math.min(...xs),b=Math.max(...xs),[x,y]=oPx({x:(a+b)/2,y:(Math.min(...ys)+Math.max(...ys))/2},F),w=MX.measureText(s.name).width;if(s.kind!=='note'&&s.kind!=='keep'&&w>(b-a)*F.s+30)continue;MX.fillStyle='#fff';MX.fillText(s.name,x,y+4)}MX.textAlign='start'}
const oPx=(p,F)=>[F.ox+p.x*F.s,F.oy-p.y*F.s];
function drawOffice(){mapSize();MX.clearRect(0,0,MAP.width,MAP.height);if(!M||!M.image||!M.image.w){MX.fillStyle='#aaa';MX.fillText('No office map yet: drive around a bit.',20,200);return}
 const F=ofit(),im=M.image;MX.imageSmoothingEnabled=false;
 const [ax,ay]=oPx({x:im.x0,y:im.y0+im.h*im.cell},F);MX.drawImage(mapImg,ax,ay,im.w*im.cell*F.s,im.h*im.cell*F.s);
 if(PLAN)drawPlan(F);
 if(M.zones){for(const a of M.zones.areas){MX.beginPath();a.pts.forEach((q,k)=>{const [x,y]=oPx({x:q[0],y:q[1]},F);k?MX.lineTo(x,y):MX.moveTo(x,y)});MX.closePath();MX.fillStyle=a.solid?'rgba(255,150,40,.45)':'rgba(255,70,70,.45)';MX.fill()}
  MX.strokeStyle='#ff4646';MX.lineWidth=3;for(const d of M.zones.doors){MX.beginPath();d.pts.forEach((q,k)=>{const [x,y]=oPx({x:q[0],y:q[1]},F);k?MX.lineTo(x,y):MX.moveTo(x,y)});MX.stroke()}MX.lineWidth=1}
 if(PLAN)planNames(F);
 MX.fillStyle='rgba(61,220,132,.35)';for(const q of FAST){const [x,y]=oPx({x:q[0]-0.2,y:q[1]+0.2},F);MX.fillRect(x,y,0.4*F.s,0.4*F.s)}   // green = driven clean 3 times or more: faster there
 drawBumps(p=>oPx(p,F));
 MX.font='bold 13px system-ui';for(const p of M.places||[]){const [x,y]=oPx(p,F);MX.fillStyle='#ffd34d';MX.beginPath();MX.arc(x,y,5,0,7);MX.fill();MX.fillText(p.name,x+7,y-6)}
 if(M.summon&&M.summon.path){MX.strokeStyle='#ff8a2a';MX.lineWidth=2;MX.beginPath();M.summon.path.forEach((p,k)=>{const [x,y]=oPx(p,F);k?MX.lineTo(x,y):MX.moveTo(x,y)});MX.stroke();MX.lineWidth=1}
 if(M.summon){const [gx,gy]=oPx(M.summon,F);MX.strokeStyle='#ff8a2a';MX.lineWidth=4;MX.beginPath();MX.moveTo(gx-9,gy-9);MX.lineTo(gx+9,gy+9);MX.moveTo(gx+9,gy-9);MX.lineTo(gx-9,gy+9);MX.stroke();MX.lineWidth=1}
 for(const p of M.people||[]){const [x,y]=oPx(p,F);MX.beginPath();MX.arc(x,y,p.id===M.targetId?8:6,0,7);MX.fillStyle=p.id===M.targetId?'#3ddc84':'#9ecbff';MX.fill()}
 const P=M.pose,[rx,ry]=oPx(P,F),r=Math.max(5,0.3*F.s);MX.save();MX.translate(rx,ry);MX.rotate(-P.h);MX.fillStyle='#ff8a2a';MX.fillRect(-r,-r,2*r,2*r);MX.fillStyle='#000';MX.fillRect(r-6,-3,6,6);MX.restore();
 MX.fillStyle='#aaa';MX.font='12px system-ui';MX.fillText((M.where?M.where:M.looking!==null&&M.looking!==undefined?'Working out where I am ('+M.looking+' m driven)':'Office map')+'. Fit '+(M.fit===null?'?':Math.round(M.fit*100)+'%')+'. Orange = the robot (black mark = its front).',8,MAP.height-6)}
$('summon').onclick=()=>{armed=!armed;$('sumhint').textContent=armed?'Now tap the map where you want it to go (next to your dot).':'';$('summon').style.outline=armed?'4px solid #fff':''};
MAP.onclick=e=>{const b=MAP.getBoundingClientRect(),cx=(e.clientX-b.left)*MAP.width/b.width,cy=(e.clientY-b.top)*MAP.height/b.height;
 let best=null,bd=30;if(!armed)for(const p of people){const [x,y]=toPx(p),dd=Math.hypot(x-cx,y-cy);if(dd<bd){bd=dd;best=p}}
 if(office){if(!M||!M.image||!M.image.w)return;const F=ofit(),mx=(cx-F.ox)/F.s,my=(F.oy-cy)/F.s;
  if(!armed){for(const b of M.bumps||[]){const [x,y]=oPx(b,F);if(Math.hypot(x-cx,y-cy)<22){if(confirm('Remove this bump mark? The robot will drive there again.'))fetch('/bumps/clear?x='+b.x+'&y='+b.y,{method:'POST'});return}}return}
  armed=false;$('sumhint').textContent='';$('summon').style.outline='';fetch('/goto?mx='+mx.toFixed(2)+'&my='+my.toFixed(2),{method:'POST'});return}
 armed=false;$('sumhint').textContent='';$('summon').style.outline='';
 if(best)fetch('/pick?id='+best.id,{method:'POST'});
 else{const x=(210-cy)/SC,y=(210-cx)/SC;fetch('/goto?x='+x.toFixed(2)+'&y='+y.toFixed(2),{method:'POST'})}};
let piOk=false;
async function poll(){try{const r=await fetch('/status',{cache:'no-store'});if(!r.ok)throw 0;piOk=true;show(await r.json())}
 catch(e){piOk=false;$('mode').textContent='Mode: ? (no link to the Pi)';$('en').textContent='Is the ssh window still running? If it stopped, run the ssh command again, then refresh this page.';$('en').style.color='#ff6b6b'}}
setInterval(poll,500);poll();
$('come').onclick=()=>fetch('/come',{method:'POST'});document.querySelectorAll('#uwb button[data-w]').forEach(b=>{b.onclick=()=>fetch('/follow?who='+b.dataset.w,{method:'POST'})});
document.getElementById('stop').onclick=()=>fetch('/stop',{method:'POST'});
$('slower').onclick=()=>fetch('/slower',{method:'POST'});$('faster').onclick=()=>fetch('/faster',{method:'POST'});
let pushMode=false;$('pushm').onclick=()=>{pushMode=!pushMode;$('pushm').textContent='PUSH: '+(pushMode?'ON (wall stop off)':'off');$('pushm').style.background=pushMode?'#d1242f':'#7a3b00'};
// Everything held counts together: the circle, the buttons and the keys, so it can drive any way and turn at once.
const TD={fw:{ly:-0.5},bk:{ly:0.5},sl:{lx:-0.5},sr:{lx:0.5},tl:{rx:-0.6},tr:{rx:0.6}},held={};let stick=null,stickId=null;
const one=(v,m)=>Math.max(-m,Math.min(m,v)),touching=()=>!!stick||Object.values(held).some(Boolean);
function stickAt(e){const q=$('stick').getBoundingClientRect(),R=q.width*0.34;let x=(e.clientX-q.left-q.width/2)/R,y=(e.clientY-q.top-q.height/2)/R;const d=Math.max(1,Math.hypot(x,y));stick={x:x/d,y:y/d};$('knob').style.left=(68+stick.x*66)+'px';$('knob').style.top=(68+stick.y*66)+'px'}
function stickOff(e){if(e&&e.pointerId!==stickId)return;stick=null;stickId=null;$('knob').style.left=$('knob').style.top='68px'}
$('stick').addEventListener('pointerdown',e=>{e.preventDefault();if(stickId!==null)return;stickId=e.pointerId;try{$('stick').setPointerCapture(e.pointerId)}catch(_){}stickAt(e)});
$('stick').addEventListener('pointermove',e=>{if(e.pointerId===stickId)stickAt(e)});for(const n of ['pointerup','pointercancel','lostpointercapture'])$('stick').addEventListener(n,stickOff);
document.querySelectorAll('#pad button[data-d]').forEach(b=>{const on=e=>{e.preventDefault();held[b.dataset.d]=true},off=e=>{e.preventDefault();held[b.dataset.d]=false};
 b.addEventListener('pointerdown',on);b.addEventListener('pointerup',off);b.addEventListener('pointerleave',off);b.addEventListener('pointercancel',off);b.addEventListener('contextmenu',e=>e.preventDefault())});
let fullOn=false;$('full').onclick=()=>{if(fullOn||confirm('100% speed: up to 4.46 m/s (10 mph) when you drive by hand. It needs a long, clear way and nobody near it. Slower brings it down, STOP switches it off.'))fetch('/full?on='+(fullOn?0:1),{method:'POST'})};
$('dslower').onclick=()=>fetch('/dslower',{method:'POST'});$('dfaster').onclick=()=>fetch('/dfaster',{method:'POST'});
$('prevm').onclick=()=>fetch('/prev',{method:'POST'});$('nextm').onclick=()=>fetch('/next',{method:'POST'});
document.getElementById('look').onclick=()=>fetch('/look',{method:'POST'});
document.getElementById('resume').onclick=()=>fetch('/resume',{method:'POST'});
document.addEventListener('keydown',e=>{if(e.code==='Space'){e.preventDefault();fetch('/stop',{method:'POST'})}
 if(e.key==='Tab'){e.preventDefault();if(!e.repeat)fetch(e.shiftKey?'/prev':'/next',{method:'POST'})}});
// Keys drive (Cart, gentle): Up/Down or W/S = forward/back, Left/Right or A/D = slide, only Q/E turn, any together. Let go = stop.
const K={};const AK=['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','a','d','w','s','q','e'];let shift=false;
document.addEventListener('keydown',e=>{if(e.key==='Shift')shift=true});document.addEventListener('keyup',e=>{if(e.key==='Shift')shift=false});
const kn=e=>e.key.length===1?e.key.toLowerCase():e.key;
document.addEventListener('keydown',e=>{if(AK.includes(kn(e))){e.preventDefault();K[kn(e)]=true}});
document.addEventListener('keyup',e=>{if(AK.includes(kn(e))){e.preventDefault();K[kn(e)]=false}});
window.addEventListener('blur',()=>{AK.forEach(k=>K[k]=false);shift=false;for(const k in held)held[k]=false;stickOff()});
// Let go: say so at once and for 1.3 s more, so the robot brakes with the wheels under control. Going silent meant 0.3 s more
// at the old speed until the dead-man noticed: over a metre at full speed (2026-12-30).
let goneAt=-1e9;
async function keyTick(){const on=AK.some(k=>K[k])||touching(),tn=performance.now();if(on)goneAt=tn;else if(tn-goneAt>1300)return false;
 let ly=(K.ArrowDown||K.s?0.5:0)-(K.ArrowUp||K.w?0.5:0),rx=(K.e?0.6:0)-(K.q?0.6:0),lx=(K.d||K.ArrowRight?0.5:0)-(K.a||K.ArrowLeft?0.5:0),push=shift||(touching()&&pushMode);
 for(const k in held)if(held[k]){lx+=TD[k].lx||0;ly+=TD[k].ly||0;rx+=TD[k].rx||0}
 if(stick){lx+=stick.x*0.7;ly+=stick.y*0.7}
 lx=one(lx,0.7);ly=one(ly,0.7);rx=one(rx,0.6);
 const msg={kb:true,car:$('car').checked,buttons:{rb:true,lb:push},axes:{lx,ly,rx,ry:0}};
 d.textContent=(touching()?'Phone: '+lx.toFixed(2)+', '+(-ly).toFixed(2)+', turn '+rx.toFixed(2):'Arrow keys: '+AK.filter(k=>K[k]).map(k=>k.replace('Arrow','')).join('+'))+(push?'  + PUSH (wall stop off, half speed)':'');
 try{const r=await fetch('/pad',{method:'POST',body:JSON.stringify(msg)});if(r.ok){try{show(await r.json())}catch(_){}s.textContent=on?(lx||ly?'Driving with the arrow keys':'Turning'):'Let go: braking';s.className='ok'}}catch(_){}
 return true}
async function tick(){if(await keyTick())return;const g=[...navigator.getGamepads()].find(p=>p&&p.connected);
 if(!g){s.textContent=piOk?'Pi link OK. Controller not seen yet: click on this page, then press A on the controller (or hold the arrow keys to drive).':'No link to the Pi and no controller seen.';s.className='bad';rb.className='rb';return}
 const msg={car:$('car').checked,buttons:{},axes:{}};B.forEach((n,i)=>msg.buttons[n]=!!(g.buttons[i]&&g.buttons[i].pressed));A.forEach((n,i)=>msg.axes[n]=g.axes[i]||0);
 rb.className='rb'+(msg.buttons.rb?' on':'');d.textContent='left stick '+msg.axes.lx.toFixed(2)+', '+msg.axes.ly.toFixed(2)+'   right stick '+msg.axes.rx.toFixed(2);
 try{const r=await fetch('/pad',{method:'POST',body:JSON.stringify(msg)});if(!r.ok)throw 0;fails=0;try{show(await r.json())}catch(_){}s.textContent='Connected to the Pi: '+g.id.slice(0,40);s.className='ok'}
 catch(e){fails++;s.textContent='No connection to the Pi (is the ssh tunnel running?)';s.className='bad'}}
setInterval(tick,20);
</script></body></html>`;

module.exports = { createRemotePad, BUTTONS, AXES, PAGE };
