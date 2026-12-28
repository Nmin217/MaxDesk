'use strict';
/**
 * "Why did it stop?" (2026-12-10): turns the control loop's reason for this tick (runtime.js `out`, e.g.
 * 'stop:e-stop') into one plain sentence for the app, so nobody has to guess why the desk is holding still.
 *
 *   stopReason(out, { hwText, jamText }) -> { kind, text, level } or null (driving normally, or idle with nothing wrong)
 *     level: 'stop' (red: something must be fixed), 'hold' (amber: waiting, clears by itself), 'info' (doing something)
 */
const TEXT = {
  'e-stop': ['stop', 'E-stop is pressed. Release it to drive again.'],
  'bridge silent': ['hold', 'Lost contact with the phone link: holding still until it is back.'],
  'cord': ['stop', 'The power cord is plugged in: unplug it to drive.'],
  'hardware': ['stop', 'Hardware problem'],
  'lidar old': ['hold', 'A LiDAR stopped sending: holding still (it never drives on an old picture of the room).'],
  'bumpers unreadable': ['stop', 'The bumper switches cannot be read: check their wiring.'],
  'push': ['hold', "Pushing against something the LiDAR can't see: stopped."],
  'bump': ['stop', 'A bumper was pressed: the desk stopped. Tap Summon or drive again when clear.'],
  'bumper held': ['hold', 'A bumper is still pressed: it will only drive away from it.'],
  'someone at desk': ['hold', 'Someone is at the desk: it will not move while a person is in front of it.'],
  'chair in bay (manual)': ['hold', 'A chair is in the desk bay: move it out to drive.'],
  'chair in bay': ['hold', 'A chair is in the desk bay: waiting for it to be moved.'],
  'error': ['stop', 'The control program hit an error: stopped. Saved to the black box.']
};
const JAMS = { drive: 'A wheel jammed', steer: 'A wheel’s steering jammed', reverse: 'A wheel turned the wrong way' };

function stopReason(out, { hwText = '', jamText = '' } = {}) {
  if (typeof out !== 'string') return null;
  if (out === 'straighten') return { kind: 'straighten', text: 'Turning the wheels straight first.', level: 'info' };
  if (out === 'wheel check') return { kind: 'wheel check', text: 'Wheel check running.', level: 'info' };
  if (out === 'backing away from chair') return { kind: 'chair', text: 'Backing away from the chair.', level: 'info' };
  if (!out.startsWith('stop:')) return null;
  const kind = out.slice(5);
  if (JAMS[kind]) return { kind, text: (jamText || JAMS[kind]) + ' Fix it, then tap "Fixed it: reset jam" on the wheel.', level: 'stop' };
  const t = TEXT[kind];
  if (!t) return { kind, text: 'Stopped: ' + kind + '.', level: 'stop' };
  return { kind, text: kind === 'hardware' ? (hwText ? 'Hardware problem: ' + hwText : t[1] + '.') : t[1], level: t[0] };
}

module.exports = { stopReason };
