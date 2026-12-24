#!/usr/bin/env node
'use strict';
/**
 * The real desk app on YOUR recorded office, with a pretend desk: nothing moves, no robot needed.
 *
 *   node tools/office_demo.js office-map.json        then open http://localhost:8787 and type the code it prints
 *   ... --port 8799    another port (a busy one, say an older demo, moves on to the next free one)        --tidy out.json    only write the tidied map and stop
 *
 * office-plan.json next to the map file (or --plan file) is drawn on top of it: robot/pi/office_plan.js.
 *
 * Everything but the hardware is the real thing: the phone app, the brain, "where am I?", the office map. The pretend desk
 * is put somewhere at random and has to find itself. Works on copies: the map file you give it is only read.
 */
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const { spawn } = require('child_process');
const root = path.join(__dirname, '..'), pi = f => require(path.join(root, 'robot/pi', f));

const argv = process.argv.slice(2), opt = (n, d) => { const i = argv.indexOf(n); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
const file = argv.find((a, i) => !a.startsWith('--') && !['--port', '--tidy', '--plan'].includes(argv[i - 1])), wanted = +opt('--port', '8787');
if (!file) { console.error('usage: node tools/office_demo.js office-map.json'); process.exit(2); }
const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
if (opt('--tidy', '')) { const c = pi('office_map').cleanMap(saved); fs.writeFileSync(opt('--tidy', ''), JSON.stringify(c.saved)); console.log(c.stats); process.exit(0); }

const { createFakeWorld, roomFromMap } = require(path.join(root, 'tests/pi/fake_world'));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maxdesk-demo-')), mapFile = path.join(dir, 'office-map.json');
fs.writeFileSync(mapFile, JSON.stringify(saved));
const planFile = opt('--plan', path.join(path.dirname(path.resolve(file)), 'office-plan.json'));   // the drawn floor plan, if there is one
if (fs.existsSync(planFile)) fs.copyFileSync(planFile, path.join(dir, 'office-plan.json'));
const isFree = p => new Promise(r => { const s = require('net').createServer(); s.once('error', () => r(false)); s.listen(p, '0.0.0.0', () => s.close(() => r(true))); });

(async () => {
  let port = wanted; while (port < wanted + 20 && !(await isFree(port))) port++;
  if (port !== wanted) console.log(`Port ${wanted} is taken (an older demo still running?), so this one is on http://localhost:${port}`);
  const env = { ...process.env, PORT: String(port), MAXDESK_ROOM: 'office', MAXDESK_DATA_DIR: dir };
  const bridge = spawn(process.execPath, [path.join(root, 'bridge/bridge_sim.js')], { env, stdio: 'inherit' });
  bridge.on('exit', c => process.exit(c || 0));
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { bridge.kill(); process.exit(0); });

  for (let k = 0; ; k++) {   // until the bridge answers
    if (await new Promise(r => http.get({ host: '127.0.0.1', port, path: '/v1/health' }, q => { q.resume(); r(true); }).on('error', () => r(false)))) break;
    if (k > 100) { console.error('the bridge did not start (is port ' + port + ' in use?)'); process.exit(1); }
    await new Promise(r => setTimeout(r, 100));
  }
  const world = roomFromMap(saved); let p;
  do p = { x: 1 + Math.random() * 30, y: -1 - Math.random() * 18 }; while (!world.free(p.x, p.y, 1));
  const { createPiIO, DEFAULT_MODULES } = pi('pi_io'), bus = pi('fake_spark_bus').createFakeSparkBus({ logLimit: 100 });
  const w = createFakeWorld({ bus, modules: DEFAULT_MODULES, room: world.room, start: { ...p, heading: Math.random() * 6.28 }, maxRange: 10 });
  const io = createPiIO({ bus, modules: DEFAULT_MODULES, lidar: w.lidar, inputs: { estopEngaged: () => false, readCord: () => ({ plugged: false, interlock_on: false }), readBumpers: () => null } });
  const rt = pi('runtime').createRuntime({ io, bridgeUrl: 'http://127.0.0.1:' + port, dataDir: dir, officeMap: mapFile });
  let last = performance.now();
  setInterval(() => { const n = performance.now(); for (let d = Math.min(0.1, (n - last) / 1000); d > 1e-6; d -= 1 / 60) w.step(Math.min(d, 1 / 60)); last = n; }, 1000 / 60);
  if (!(await rt.start())) { console.error('could not reach the bridge'); process.exit(1); }
  console.log(`\nPRETEND desk on your office map. Open http://localhost:${port} and type the code above. Ctrl+C stops it.`);
})();
