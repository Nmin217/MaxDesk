'use strict';
/**
 * Saved places ("My desk"): spots the desk drives back onto by name, facing the way it stood there when it was saved.
 *
 *   const p = openMapPlaces(officeMapFile);    places.json next to the office map: the same file tools/pi_bench.js uses, so
 *                                              each space (spaces.js) has its own, and a new map starts with none
 *   const p = createPlaces({ file });          without an office map: the app's own room (file null = memory only)
 *
 *   p.list()                  [{ name, x, y, th }] in the app's room: metres, y down, th clockwise (null = not known)
 *   p.get(name)               one of them (big or small letters don't matter) or null
 *   p.save(name, {x, y, th})  adds it, or moves the one with that name; throws when it can't be written
 *   p.remove(name)            false = there is no such place
 *
 * On disk: [{ name, x, y, h }] in the map's own metres (y up, h anticlockwise from x; places saved by an older bench page
 * have no h). A file that can't be read is kept as places.json.bad, never overwritten.
 */
const fs = require('fs');
const path = require('path');
const { toRoom, toMap } = require('./office_map');

const MAX = 20, NAME_MAX = 30;
const same = { toRoom: p => ({ x: p.x, y: p.y, th: p.h }), toMap: q => ({ x: q.x, y: q.y, h: q.th }) };
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const cleanName = n => String(n || '').replace(/\s+/g, ' ').trim();
const key = n => cleanName(n).toLowerCase();

function createPlaces({ file = null, frame = same, log = m => console.log(m) } = {}) {
  let saved = [], shown = [];
  if (file) {
    let text = null; try { text = fs.readFileSync(file, 'utf8'); } catch (_) { /* none yet */ }
    if (text !== null) try {
      const L = JSON.parse(text); if (!Array.isArray(L)) throw new Error('not a list');
      saved = L.filter(p => p && key(p.name) && Number.isFinite(p.x) && Number.isFinite(p.y));
    } catch (e) { try { fs.renameSync(file, file + '.bad'); } catch (_) { /* read only */ } log(`Places: ${file} can't be read (${e.message}); kept as ${file}.bad`); }
  }
  const show = () => { shown = saved.map(p => { const hasH = Number.isFinite(p.h), q = frame.toRoom({ x: p.x, y: p.y, h: hasH ? p.h : 0 }); return { name: cleanName(p.name), x: +q.x.toFixed(3), y: +q.y.toFixed(3), th: hasH ? +wrap(q.th).toFixed(4) : null }; }); };
  function write(next) {   // power can go at any moment: never leave a half-written file
    if (file) {
      const fd = fs.openSync(file + '.tmp', 'w');
      try { fs.writeSync(fd, JSON.stringify(next, null, 1)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
      fs.renameSync(file + '.tmp', file);
    }
    saved = next; show();
  }
  show();
  return {
    list: () => shown,
    get: name => shown.find(p => key(p.name) === key(name)) || null,
    save(name, pose) {
      name = cleanName(name);
      if (!name || name.length > NAME_MAX) throw new Error(`a name of 1 to ${NAME_MAX} letters, please`);
      if (![pose.x, pose.y, pose.th].every(Number.isFinite)) throw new Error('the position is not known');
      const i = saved.findIndex(p => key(p.name) === key(name)); if (i < 0 && saved.length >= MAX) throw new Error(`${MAX} places is the most`);
      const m = frame.toMap(pose), p = { name, x: +m.x.toFixed(3), y: +m.y.toFixed(3), h: +wrap(m.h).toFixed(4) };
      write(i < 0 ? [...saved, p] : saved.map((q, k) => k === i ? p : q));
    },
    remove(name) { const next = saved.filter(p => key(p.name) !== key(name)); if (next.length === saved.length) return false; write(next); return true; }
  };
}

/** The places of an office map. Call it once the map is loaded: office-room.json says where the map sits in the app's room. */
function openMapPlaces(mapFile, log = m => console.log(m)) {
  const dir = path.dirname(mapFile);
  let R; try { R = JSON.parse(fs.readFileSync(path.join(dir, 'office-room.json'), 'utf8')); } catch (e) { log('Places: not available (' + e.message + ')'); return null; }
  return createPlaces({ file: path.join(dir, 'places.json'), frame: { toRoom: p => toRoom(R, p), toMap: q => toMap(R, q) }, log });
}

module.exports = { createPlaces, openMapPlaces, MAX, NAME_MAX };
