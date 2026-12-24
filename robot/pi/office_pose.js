'use strict';
/**
 * Office map for the real desk app (2026-12-24): loads the map tools/pi_bench.js recorded, finds the desk on it, tracks it
 * from there, and keeps the map up to date while it drives. It runs on its own processor core (office_link.js).
 *
 *   const o = createOfficePose({ file, room: { w, h, cell, gw, gh } });
 *   o.scan(rays, odom, t)      each new LiDAR turn (desk frame rays [ox, oy, ex, ey, hit]; odom {x, y, h})
 *                              -> { pose: {x, y, th} in the app's room | null while lost, justLost }
 *   o.work(ms, odom, t)        each control step: a slice of "where am I?" -> { found, newHome } | { help: text } | null
 *   o.takeCells()              [cell, kind, ...] of the app's 20 cm squares that changed since the last call
 *   o.surface()                the walls in 5 cm cells, for the app's floor plan
 *   o.saveIfDue(t) / o.save()
 *
 * Files, next to the map: office-map.json (the map, tidied the first time; the untouched one stays as
 * office-map.raw.json) and office-room.json (where the map sits in the app's room, and Home).
 * The desk refuses to drive to anyone until it has found itself. Home = where it first found itself, until it is set.
 */
const fs = require('fs');
const path = require('path');
const { createSlam } = require('./slam');
const { cleanMap, makeRoom, toRoom, createFinder } = require('./office_map');

const MAP_RANGE = 6;          // m: things further away help to find the position but are not drawn (slam.js)
const LOST_SCORE = 0.35, LOST_S = 2;   // the scan fits the map worse than this for this long = lost
const SAVE_S = 30;            // at most this often
const HELP_S = 12;            // still lost after this long: ask for help, and again every so often
const FREE_MIN = 6;           // of the 16 small cells in a 20 cm square

const { placePlan } = require('./office_plan');

function writeSafe(file, text) {   // power can go at any moment: never leave a half-written file
  const fd = fs.openSync(file + '.tmp', 'w');
  try { fs.writeSync(fd, text); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  fs.renameSync(file + '.tmp', file);
}

function createOfficePose({ file, room, log = m => console.log(m) }) {
  const roomFile = path.join(path.dirname(file), 'office-room.json'), rawFile = file.replace(/\.json$/, '') + '.raw.json';
  let saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  let R = null; try { R = JSON.parse(fs.readFileSync(roomFile, 'utf8')); } catch (_) { /* first time */ }
  if (!saved.id || !R || R.id !== saved.id || R.w !== room.w || R.h !== room.h) {   // a map this app has not used before
    fs.copyFileSync(file, rawFile);
    const c = cleanMap(saved);
    saved = { ...c.saved, id: saved.id || Date.now().toString(36) + 'o' };
    R = { id: saved.id, ...makeRoom(saved, room), home: null };
    writeSafe(file, JSON.stringify(saved)); writeSafe(roomFile, JSON.stringify(R));
    log(`Office map: ${R.officeW} x ${R.officeH} m, tidied (${c.stats.wallsDropped} stray wall cells and ${(c.stats.floorDropped * saved.cell * saved.cell).toFixed(0)} m2 of see-through floor dropped). The original is ${rawFile}`);
    if (R.officeW > room.w || R.officeH > room.h) log(`Office map: bigger than the app's ${room.w} x ${room.h} m room: the edges are cut off.`);
    const z = path.join(path.dirname(file), encodeURIComponent('summonZones:office') + '.txt');   // keep-out zones belong to the old map
    if (fs.existsSync(z)) { fs.renameSync(z, z + '.old'); log('Office map: new map, so draw the keep-out zones again.'); }
  }
  let plan = null;                     // the drawn floor plan, only for the phone (office_plan.js)
  const planFile = path.join(path.dirname(file), 'office-plan.json');
  if (fs.existsSync(planFile)) try { plan = placePlan(JSON.parse(fs.readFileSync(planFile, 'utf8')), saved, R); } catch (e) { log('Office map: the drawn floor plan is not shown: ' + e.message); }
  const slam = createSlam({ saved, mapRange: MAP_RANGE, minScore: 0.5, matchPoints: 240 }), N = slam.n, cell = saved.cell;
  let lost = true, hint = { ...saved.pose }, finder = null, lastScan = null, badSince = null, lostSince = null, helpAt = 0, searchOdom = null, why = '';
  let savedTurns = slam.turns, savedAt = null, foundOdom = null;

  // The app's squares: how many small cells of each kind lie in every 20 cm square.
  const kinds = new Uint8Array(N * N), nWall = new Uint16Array(room.gw * room.gh), nFree = new Uint16Array(room.gw * room.gh);
  const told = new Uint8Array(room.gw * room.gh), dirty = new Set(), walls = new Map();
  function put(k) {
    const v = slam.kindAt(k), was = kinds[k]; if (v === was) return;
    kinds[k] = v;
    const i = k % N, p = toRoom(R, { x: (i - N / 2 + 0.5) * cell, y: ((k - i) / N - N / 2 + 0.5) * cell });
    const gx = Math.floor(p.x / room.cell), gy = Math.floor(p.y / room.cell);
    if (gx < 0 || gy < 0 || gx >= room.gw || gy >= room.gh) return;
    const g = gy * room.gw + gx;
    if (was === 2) { nWall[g]--; walls.delete(k); } else if (was === 1) nFree[g]--;
    if (v === 2) { nWall[g]++; walls.set(k, [Math.floor(p.x / cell), Math.floor(p.y / cell)]); } else if (v === 1) nFree[g]++;
    dirty.add(g);
  }
  for (let k = 0; k < N * N; k++) if (slam.kindAt(k)) put(k);

  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  function carry(p, o0, o1) {   // pose p was right at wheel reading o0: where is it at o1?
    if (!o0 || !o1) return p;
    const c0 = Math.cos(o0.h), s0 = Math.sin(o0.h), dx = o1.x - o0.x, dy = o1.y - o0.y, fx = dx * c0 + dy * s0, fy = -dx * s0 + dy * c0;
    const c = Math.cos(p.h), s = Math.sin(p.h);
    return { x: p.x + fx * c - fy * s, y: p.y + fx * s + fy * c, h: wrap(p.h + o1.h - o0.h) };
  }

  return {
    scan(rays, odom, t) {
      const pts = [];
      for (const r of rays) if (r[4]) pts.push({ x: r[2], y: r[3], ox: r[0], oy: r[1] });
      lastScan = { pts, odom: { ...odom } };
      if (lost) return { pose: null, justLost: false };
      const u = slam.update(pts, odom, t);
      if (pts.length >= 40 && u.score < LOST_SCORE) { if (badSince === null) badSince = t; } else badSince = null;
      if (badSince !== null && t - badSince >= LOST_S) {
        lost = true; badSince = null; finder = null; lostSince = null; hint = u.pose; why = '';
        log('Office map: lost (the LiDAR does not match the map here). Looking for the desk on the whole map.');
        return { pose: null, justLost: true };
      }
      return { pose: toRoom(R, u.pose), justLost: false };
    },
    work(ms, odom, t) {
      if (!lost || !lastScan) return null;
      if (lostSince === null) { lostSince = t; helpAt = t + HELP_S; }
      if (!finder) { finder = createFinder(slam.toJSON()); return null; }
      if (!finder.busy) { searchOdom = lastScan.odom; finder.start(lastScan.pts, hint); hint = null; return null; }
      const r = finder.step(ms);
      if (r && r.ok) {
        const now = carry(r.pose, searchOdom, odom || lastScan.odom);
        foundOdom = odom || lastScan.odom; slam.setPose(now, foundOdom);
        lost = false; finder = null; lostSince = null;
        const p = toRoom(R, now); let newHome = null;
        if (!R.home) { newHome = R.home = { x: +p.x.toFixed(2), y: +p.y.toFixed(2) }; writeSafe(roomFile, JSON.stringify(R)); }
        log(`Office map: found the desk at ${p.x.toFixed(1)}, ${p.y.toFixed(1)} m (fit ${(r.fit * 100).toFixed(0)} %${r.near ? ', where it was last' : ''}).`);
        return { found: p, newHome };
      }
      if (r) why = r.why;
      if (t >= helpAt) { helpAt = t + 20; return { help: `Can't tell where I am on the office map (${why || 'still looking'}). Drive me a few metres by hand into the open, away from people.` }; }
      return null;
    },
    takeCells() {
      for (const k of slam.takeChanges()) put(k);
      const out = [];
      for (const g of dirty) { const v = nWall[g] ? 2 : nFree[g] >= FREE_MIN ? 1 : 0; if (v !== told[g]) { told[g] = v; out.push(g, v); } }
      dirty.clear();
      return out;
    },
    surface() { const out = []; for (const [i, j] of walls.values()) { out.push(i, j); if (out.length >= 24000) break; } return { cell_m: cell, cells: out }; },
    save() {
      if (slam.turns === savedTurns && !lost) return;
      if (lost) return;   // the position is unknown: keep the last good file
      writeSafe(file, JSON.stringify(slam.toJSON())); savedTurns = slam.turns;
    },
    saveIfDue(t) { if (savedAt === null) savedAt = t; if (t - savedAt >= SAVE_S && !lost && slam.turns !== savedTurns) { savedAt = t; try { this.save(); } catch (e) { log('Office map: not saved: ' + e.message); } } },
    setHome(p) { R.home = p ? { x: p.x, y: p.y } : null; writeSafe(roomFile, JSON.stringify(R)); },
    get home() { return R.home; },
    get foundOdom() { return foundOdom; },   // the wheel reading the found position belongs to
    get lost() { return lost; },
    get room() { return { ...R }; },
    get plan() { return plan; },
    get slam() { return slam; }
  };
}

module.exports = { createOfficePose };
