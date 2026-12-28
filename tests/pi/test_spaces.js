'use strict';
// More than one recorded map: one folder per space, picked in the app, the desk software restarts onto it.
//   node tests/pi/test_spaces.js
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), net = require('net');
const { spawn } = require('child_process');
const { createSpaces, spaceDir, RESTART } = require('../../robot/pi/spaces'), { mapFromImage } = require('../../robot/pi/office_map');
const root = path.join(__dirname, '../..');
let failed = 0;
const { execFileSync } = require('child_process');
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
// Windows ends a program without telling it, so the phone-app server it started would live on: end the whole tree there.
const end = c => { try { if (process.platform === 'win32') execFileSync('taskkill', ['/pid', String(c.pid), '/T', '/F'], { stdio: 'ignore' }); else c.kill(); } catch (_) { /* gone */ } };
const test = async (n, fn) => { try { await fn(); console.log('PASS ' + n); } catch (e) { failed++; console.log('FAIL ' + n + ': ' + e.message); } };
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'maxdesk-spaces-')), sleep = ms => new Promise(r => setTimeout(r, ms));
const map = (w, h) => { const g = new Uint8Array(w * h).fill(1); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (i < 2 || j < 2 || i > w - 3 || j > h - 3) g[j * w + i] = 2; return JSON.stringify(mapFromImage({ cell: 0.05, w, h, cells: g.join('') })); };
const add = (dir, name, text) => { fs.mkdirSync(spaceDir(dir, name), { recursive: true }); fs.writeFileSync(path.join(spaceDir(dir, name), 'office-map.json'), text); };

const caller = (d, port) => (method, url, body) => new Promise(res => {
  let tok = ''; try { tok = fs.readFileSync(path.join(d, 'bridge-token.txt'), 'utf8').trim(); } catch (_) { /* not yet */ }
  const q = http.request({ host: '127.0.0.1', port, path: url, method, headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' } }, r => { let b = ''; r.on('data', c => b += c).on('end', () => { let j = {}; try { j = JSON.parse(b); } catch (_) { /* no JSON */ } res({ status: r.statusCode, j }); }); });
  q.on('error', () => res({ status: 0, j: {} })); q.end(body ? JSON.stringify(body) : undefined);
});

(async () => {
  await test('the first map is "Main", each other space has its own folder; the pick is remembered; odd names and missing maps are refused', () => {
    const d = tmp(), s = createSpaces(d);
    assert.deepEqual([s.list(), s.current()], [[], null]);
    add(d, 'Main', '{}'); assert.equal(spaceDir(d, 'Main'), d); assert.deepEqual([s.list(), s.current()], [['Main'], 'Main']);
    add(d, 'Workshop 2', '{}'); fs.mkdirSync(path.join(d, 'spaces', 'empty'));
    assert.deepEqual([s.list(), s.current()], [['Main', 'Workshop 2'], 'Main']);
    assert.equal(s.pick('empty'), false); assert.equal(s.pick('../..'), false); assert.equal(s.pick('Workshop 2'), true);
    assert.equal(createSpaces(d).current(), 'Workshop 2');
    for (const bad of ['../x', '', 'a/b', '.hid', 'main', 'x'.repeat(25), 'end ']) assert.throws(() => spaceDir(d, bad), /space name/, JSON.stringify(bad));
    fs.unlinkSync(path.join(spaceDir(d, 'Workshop 2'), 'office-map.json')); assert.equal(s.current(), 'Main', 'a picked map that is gone');
  });

  await test('real desk software (pretend hardware): the app lists the spaces, refuses an unknown one, changes over with a restart, and each map stays in its folder', async () => {
    const port = await freePort(), d = tmp(); fs.writeFileSync(path.join(d, 'desk.json'), JSON.stringify({ port, officeMap: true }));
    add(d, 'Main', map(200, 160)); add(d, 'Workshop', map(300, 120));
    const call = caller(d, port);
    let out = '', child;
    const run = () => new Promise(res => {
      child = spawn(process.execPath, [path.join(root, 'robot/pi/desk.js'), '--sim'], { env: { ...process.env, MAXDESK_DATA_DIR: d, MAXDESK_SIM_SPACES: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
      child.stdout.on('data', c => out += c); child.stderr.on('data', c => out += c);
      child.on('exit', code => res(code));
    });
    const sees = async name => { for (let k = 0; k < 200; k++) { const m = await call('GET', '/v1/map'); if (m.j.spaces && m.j.spaces.current === name) return m.j; await sleep(100); } throw new Error(`the app never showed ${name}\n` + out.slice(-600)); };
    try {
      const first = run(), m1 = await sees('Main'); assert.deepEqual(m1.spaces.list, ['Main', 'Workshop']);
      assert.equal((await call('POST', '/v1/space', { name: 'Moon' })).status, 422);
      const r = await call('POST', '/v1/space', { name: 'Workshop' }); assert.ok(r.status < 300, 'accepted: ' + JSON.stringify(r.j));
      const code = await Promise.race([first, sleep(8000).then(() => 'still running')]);
      assert.equal(code, RESTART);
      const second = run(); await sees('Workshop');
      for (let k = 0; k < 50 && !fs.existsSync(path.join(d, 'spaces', 'Workshop', 'office-room.json')); k++) await sleep(100);   // written just after the app shows the space
      const one = JSON.parse(fs.readFileSync(path.join(d, 'office-map.json'))), two = JSON.parse(fs.readFileSync(path.join(d, 'spaces', 'Workshop', 'office-map.json')));
      assert.ok(one.id && two.id && fs.existsSync(path.join(d, 'office-room.json')) && fs.existsSync(path.join(d, 'spaces', 'Workshop', 'office-room.json')), 'each has its own room file');
      assert.notEqual(one.lo8, two.lo8);
      end(child); await Promise.race([second, sleep(4000)]);
    } finally { end(child); }
  });
  await test('never while it drives: refused on a trip, while following, or with a wheel turning', async () => {
    const port = await freePort(), d = tmp(), call = caller(d, port);
    const b = spawn(process.execPath, [path.join(root, 'bridge/bridge_sim.js')], { env: { ...process.env, PORT: String(port), MAXDESK_DATA_DIR: d }, stdio: 'ignore' });
    try {
      for (let k = 0; k < 100 && (await call('GET', '/v1/health')).status !== 200; k++) await sleep(50);
      await call('POST', '/v1/sim/map', { rows: [], spaces: { list: ['Main', 'Workshop'], current: 'Main' } });
      const still = { active: false, wheels: [{ speed_mps: 0 }] }, ask = async st => { await call('POST', '/v1/sim/state', st); return (await call('POST', '/v1/space', { name: 'Workshop' })).status; };
      assert.equal(await ask({ ...still, active: true }), 409); assert.equal(await ask({ ...still, follow: { on: true } }), 409); assert.equal(await ask({ ...still, wheels: [{ speed_mps: -0.2 }] }), 409);
      assert.ok(await ask(still) < 300);
      assert.deepEqual((await call('GET', '/v1/sim/poll')).j.commands.filter(c => c.type === 'space').map(c => c.name), ['Workshop']);
    } finally { end(b); }
  });
  console.log(failed ? failed + ' failed' : 'all passed'); process.exit(failed ? 1 : 0);
})();
