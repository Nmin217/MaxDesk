'use strict';
/**
 * More than one place to drive in (owner, 2026-12-24): people move the desk between them by hand, so each space is its own
 * map and somebody says in the app which one the desk is in now.
 *
 *   ~/.maxdesk/spaces/<name>/office-map.json   recorded with: tools/pi_bench.js --map --space <name>
 *                            office-plan.json, office-room.json (Home), keep-out zones, places: all kept per space
 *   ~/.maxdesk/office-map.json                 the first map, from before there were spaces; listed as "Main"
 *   ~/.maxdesk/space.txt                       the space picked last
 *
 * Picking the wrong one is safe: every start is "lost" until the LiDAR fits the map, and a lost desk drives to nobody.
 */
const fs = require('fs');
const path = require('path');

const NAME = /^[A-Za-z0-9][A-Za-z0-9 _-]{0,23}$/, MAIN = 'Main';
const goodName = n => typeof n === 'string' && NAME.test(n) && n.trim() === n && n.toLowerCase() !== 'main';

function spaceDir(dataDir, name) {
  if (name === MAIN) return dataDir;
  if (!goodName(name)) throw new Error('a space name is 1 to 24 letters, digits, spaces, - or _ (and not "Main")');
  return path.join(dataDir, 'spaces', name);
}

function createSpaces(dataDir) {
  const has = name => fs.existsSync(path.join(spaceDir(dataDir, name), 'office-map.json')), file = path.join(dataDir, 'space.txt');
  function list() {
    let dirs = []; try { dirs = fs.readdirSync(path.join(dataDir, 'spaces')).filter(n => goodName(n) && has(n)).sort(); } catch (_) { /* none yet */ }
    return has(MAIN) ? [MAIN, ...dirs] : dirs;
  }
  function current() {
    const all = list(); let n = ''; try { n = fs.readFileSync(file, 'utf8').trim(); } catch (_) { /* never picked */ }
    return all.includes(n) ? n : all[0] || null;
  }
  return {
    list, current,
    dir: name => spaceDir(dataDir, name),
    pick(name) {
      if (!list().includes(name)) return false;
      fs.writeFileSync(file + '.tmp', name + '\n'); fs.renameSync(file + '.tmp', file);
      return true;
    }
  };
}

const RESTART = 75;   // desk.js stops with this when another space was picked: start it again (systemd does by itself)
module.exports = { createSpaces, spaceDir, goodName, MAIN, RESTART };
