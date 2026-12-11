'use strict';
/**
 * Follow mode (2026-12-11): the desk follows one person, seen by its LiDARs (person_tracker.js), and uses the phone
 * to tell who that person is when there are several.
 *
 *   const f = createFollow();
 *   f.start(now)                 the app's Follow button
 *   f.phone(walking, now)        the phone's own motion: true walking / false standing still (null: not available)
 *   f.pick(id, now)              you tapped yourself on the map
 *   f.step(tracks, desk, now)    every scan -> { summon: {x, y} | null, stopDesk: bool }
 *   f.stop(text)                 Stop / joystick / summon / dock all end it
 *   f.json()                     for the app
 *
 * Positions are map metres (the app's frame). Who is "you":
 *   - Start: the people within 3 m of the desk. One -> that's you. Several -> the one whose motion matches the phone
 *     (walking or standing still, held 1.5 s). Still more than one -> the app asks you to tap yourself.
 *   - While following, the LiDAR keeps your ID. If your ID's motion disagrees with the phone for 2 s (it's walking,
 *     you're standing, or the other way round: it has jumped to someone else in a crowd), the desk switches to the one
 *     person near you that does match, or stops and asks you to tap yourself.
 *   - Lost from view (behind someone, round a corner): the one NEW person who turns up near where you were heading is
 *     you again (checked against the phone). Anyone it could already see before it lost you is someone else. Several:
 *     ask. Meanwhile the desk goes to where it last saw you (heading on 1 s), as a person would round a corner; it
 *     stops once it gets there without seeing you, or after 12 s. 30 s lost: follow ends.
 *   - The desk is sent (the usual summon: it plans round furniture and parks next to you) whenever you are more than
 *     1.4 m away and have moved 0.5 m from where it was last sent.
 */
const START_RADIUS = 3.0, NEAR_FAR = 1.4, RESEND_MOVE = 0.5, RESEND_MIN_S = 0.7;
const MOVING = 0.35, STILL = 0.15, PHONE_HOLD_S = 1.5, MISMATCH_S = 2, PHONE_FRESH_S = 1.5;
const LOST_RADIUS = 1.2, LOST_STOP_S = 12, LOST_ARRIVED_M = 1.2, LOST_END_S = 30, LOOK_END_S = 20, PICK_END_S = 60;

function createFollow() {
  let state = 'off', text = '', targetId = null, since = 0, lostAt = 0, last = null, lastSent = null, lastSentAt = -1e9;
  let phoneVal = null, phoneSince = 0, phoneAt = -1e9, mismatchSince = null, people = [], stoppedForLost = false, note = '', lastSeenSpot = null;
  const motion = new Map();   // track id -> { moving, since }

  const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  function phoneState(now) {   // 'walking' / 'still' once held PHONE_HOLD_S, else null
    if (phoneVal === null || now - phoneAt > PHONE_FRESH_S || now - phoneSince < PHONE_HOLD_S) return null;
    return phoneVal ? 'walking' : 'still';
  }
  function trackState(tr, now, hold = PHONE_HOLD_S) {
    const m = motion.get(tr.id); if (!m || now - m.since < hold) return null;
    return m.moving ? 'walking' : 'still';
  }
  function byPhone(cands, now) {   // the one candidate whose motion matches the phone
    const p = phoneState(now); if (!p) return null;
    const ok = cands.filter(c => trackState(c, now) === p);
    return ok.length === 1 ? ok[0] : null;
  }
  function lock(tr, now, why) {
    state = 'following'; targetId = tr.id; last = { x: tr.x, y: tr.y, vx: tr.vx, vy: tr.vy }; since = now;
    mismatchSince = null; stoppedForLost = false; lastSent = null; note = why || '';
  }
  function end(t) { state = 'off'; text = t; targetId = null; last = null; }

  return {
    start(now) { state = 'looking'; since = now; targetId = null; last = null; text = ''; note = ''; motion.clear(); },
    stop(t = 'Follow stopped.') { if (state !== 'off') end(t); },
    get on() { return state !== 'off'; },
    get targetId() { return targetId; },
    phone(walking, now) {
      const v = walking === null || walking === undefined ? null : !!walking;
      if (v !== phoneVal) { phoneVal = v; phoneSince = now; }
      phoneAt = now;
    },
    pick(id, now) {
      const tr = people.find(p => p.id === id);
      if (!tr || state === 'off') return false;
      lock(tr, now, 'You picked yourself.'); return true;
    },
    step(tracks, desk, now) {
      people = tracks || [];
      for (const tr of people) {   // walking / standing per person, with some hysteresis
        const m = motion.get(tr.id), mv = m ? (m.moving ? tr.speed > STILL : tr.speed > MOVING) : tr.speed > MOVING;
        if (!m || m.moving !== mv) motion.set(tr.id, { moving: mv, since: m ? now : now - PHONE_HOLD_S, born: m ? m.born : now });
      }
      for (const id of motion.keys()) if (!people.some(p => p.id === id)) motion.delete(id);
      const out = { summon: null, stopDesk: false };
      if (state === 'off') return out;

      if (state === 'looking' || state === 'picking') {
        const near = people.filter(p => d(p, desk) <= START_RADIUS);
        // Once it has asked (several people), only your tap or your phone decides: not someone else wandering off.
        if (state === 'picking') { const me = byPhone(near, now); if (me) lock(me, now, `Picked you out of ${near.length} people by your phone.`); }
        else if (near.length === 1) lock(near[0], now, 'Locked on to the one person near the desk.');
        else if (near.length > 1) {
          const me = byPhone(near, now);
          if (me) lock(me, now, `Picked you out of ${near.length} people by your phone (you're ${phoneState(now) === 'walking' ? 'walking' : 'standing still'}).`);
          else { since = now; state = 'picking'; text = `${near.length} people near the desk: tap yourself on the map${phoneVal === null ? '' : ', or walk a few steps'}.`; }
        } else { state = 'looking'; text = 'Stand in front of the desk (within 3 m).'; }
        if (state === 'picking') text = text || 'Several people near the desk: tap yourself on the map.';
        if (state === 'looking' && now - since > LOOK_END_S) end("Follow stopped: didn't see anyone near the desk.");
        if (state === 'picking' && now - since > PICK_END_S) end('Follow stopped: nobody was picked.');
        if (state !== 'following') return out;
      }

      if (state === 'lost') {
        const dt = Math.min(1.5, now - lostAt), pred = { x: last.x + last.vx * dt, y: last.y + last.vy * dt };
        const cands = people.filter(p => d(p, pred) <= LOST_RADIUS + 0.5 * dt && (motion.get(p.id) || {}).born >= lostAt - 0.3);
        const p = phoneState(now);
        const fits = p ? cands.filter(c => { const s = trackState(c, now, 0.5); return !s || s === p; }) : cands;
        if (fits.length === 1) lock(fits[0], now, 'Found you again.');
        else if (fits.length > 1) { state = 'picking'; since = now; text = 'Lost you among several people: tap yourself on the map.'; out.stopDesk = true; return out; }
        else {
          if ((now - lostAt > LOST_STOP_S || d(desk, lastSeenSpot) <= LOST_ARRIVED_M) && !stoppedForLost) { stoppedForLost = true; out.stopDesk = true; }
          text = stoppedForLost ? "Can't see you: stopped. Step in front of the desk." : 'Lost sight of you: going to where I last saw you.';
          if (now - lostAt > LOST_END_S) end('Follow stopped: lost sight of you.');
          return out;
        }
      }

      // following
      const me = people.find(p => p.id === targetId);
      if (!me) {   // lost: head for where you were last seen (1 s on along your way), then stop if you're still not there
        state = 'lost'; lostAt = now;
        lastSeenSpot = { x: last.x + Math.max(-1.5, Math.min(1.5, last.vx)), y: last.y + Math.max(-1.5, Math.min(1.5, last.vy)) };
        text = 'Lost sight of you: going to where I last saw you.';
        if (d(desk, lastSeenSpot) > LOST_ARRIVED_M) out.summon = { ...lastSeenSpot };
        return out;
      }
      last = { x: me.x, y: me.y, vx: me.vx, vy: me.vy };
      // Does your LiDAR ID still move like your phone?
      const p = phoneState(now), t = trackState(me, now, MISMATCH_S);
      if (p && t && p !== t) {
        if (mismatchSince === null) mismatchSince = now;
        if (now - mismatchSince >= MISMATCH_S - PHONE_HOLD_S) {
          const other = byPhone(people.filter(o => o.id !== targetId && d(o, me) <= 2.5), now);
          if (other) { lock(other, now, "Switched: the one I was following didn't move like your phone."); }
          else { state = 'picking'; since = now; text = "Not sure which one is you (your phone and the LiDAR disagree): tap yourself on the map."; out.stopDesk = true; return out; }
        }
      } else mismatchSince = null;
      const cur = people.find(o => o.id === targetId);
      const far = d(cur, desk);
      text = far > NEAR_FAR ? `Following you (${far.toFixed(1)} m away).` : 'Following you: close by, waiting for you to move.';
      if (far > NEAR_FAR && (!lastSent || d(cur, lastSent) >= RESEND_MOVE) && now - lastSentAt >= RESEND_MIN_S) {
        lastSent = { x: cur.x, y: cur.y }; lastSentAt = now; out.summon = { x: cur.x, y: cur.y };
      }
      return out;
    },
    json(now) {
      return {
        on: state !== 'off', state, text, note, target_id: targetId,
        phone: phoneVal === null ? null : (phoneVal ? 'walking' : 'still'),
        people: people.map(p => ({ id: p.id, x: +p.x.toFixed(2), y: +p.y.toFixed(2), moving: !!(motion.get(p.id) || {}).moving, me: p.id === targetId }))
      };
    }
  };
}

module.exports = { createFollow };
