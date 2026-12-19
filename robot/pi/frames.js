'use strict';
/**
 * The two drive-frame versions the desk software knows. Pick one in ~/.maxdesk/desk.json with "frame": "new" (the
 * default) or "frame": "current"; tools/pi_dry_run.js takes --frame new|current.
 *
 *   new      43-3/8 x 30 in frame under the 48 x 30 in top (chosen 2026-12-18, docs/ASSEMBLY-GUIDE.md section 3): the
 *            desk legs stand on the side rails, wheels 39-7/8 in apart left-right and 26-1/2 in front-back, the two low
 *            LiDARs on towers on the front-left and back-right module corner caps.
 *   current  the earlier 48 x 30 in plan (2026-11): the numbers the software used until 2026-12-19.
 *
 * Desk frame axes (as everywhere in robot/pi): x = forward (the monitor back; you sit at -x), y = left, metres.
 * Every number here is from the drawings: MEASURE on the built desk and put the real ones in desk.json.
 */
const IN = 0.0254;
const MODULE = 3.96;          // in, MAXSwerve body, square (REV-21-3005)
const WHEEL_IN = 1.75;        // in, wheel centre in from the module's outer faces

function lowLidars(fwd, left) {
  return [
    { name: 'low_fl', port: '/dev/lidar_low_fl', layer: 'low', x: -fwd, y: left, yaw: 0, upsideDown: false },
    { name: 'low_br', port: '/dev/lidar_low_br', layer: 'low', x: fwd, y: -left, yaw: 0, upsideDown: false }
  ];
}
// The upper pair hangs under the desk top, which is the same 48 x 30 in on both frames.
const HIGH_LIDARS = [
  { name: 'high_fr', port: '/dev/lidar_high_fr', layer: 'high', x: -0.300, y: -0.528, yaw: 0, upsideDown: true },
  { name: 'high_bl', port: '/dev/lidar_high_bl', layer: 'high', x: 0.300, y: 0.528, yaw: 0, upsideDown: true }
];

const NEW_W = 43.375, NEW_D = 30;   // in, outside of the frame
const FRAMES = {
  new: {
    label: '43-3/8 x 30 in frame (2026-12-18)',
    wheelbase: (NEW_D - 2 * WHEEL_IN) * IN,          // 26-1/2 in = 0.673 m, front-back between wheel centres
    trackWidth: (NEW_W - 2 * WHEEL_IN) * IN,         // 39-7/8 in = 1.013 m, left-right
    // LiDAR towers stand on the module corner caps: the scan centre is over the module's centre.
    lidars: [...lowLidars((NEW_D / 2 - MODULE / 2) * IN, (NEW_W / 2 - MODULE / 2) * IN), ...HIGH_LIDARS],
    // Bay watch: the open bay runs from the front edge back to the cross brace (its front face 19 in in), between the
    // side rails (41-3/8 in apart inside: half 0.526 m, less a 3 cm margin as before).
    bay: { bayDepth: 19 * IN, bayHalfWidth: 0.49 }
  },
  current: {
    label: '48 x 30 in frame (earlier plan, 2026-11)',
    wheelbase: 0.665,
    trackWidth: 1.123,
    lidars: [...lowLidars(0.254, 0.572), ...HIGH_LIDARS],
    bay: { bayDepth: 0.46, bayHalfWidth: 0.50 }
  }
};
const DEFAULT_FRAME = 'new';

/** The frame settings for a name ("new" / "current"; undefined = the default). Throws on an unknown name. */
function getFrame(name = DEFAULT_FRAME) {
  const f = FRAMES[name];
  if (!f) throw new Error(`unknown frame "${name}": use ${Object.keys(FRAMES).map(k => `"${k}"`).join(' or ')}`);
  return { name, ...f, lidars: f.lidars.map(l => ({ ...l })), bay: { ...f.bay } };
}

module.exports = { FRAMES, DEFAULT_FRAME, getFrame };
