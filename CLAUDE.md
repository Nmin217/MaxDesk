# MaxDesk: rules for every Claude chat

## Start of every chat (and the first message on a new day)
1. `git pull` first.
2. Read the newest entry in `docs/SESSION-LOG.md`, and `git log --since=<that date>` for anything pushed since.
3. **Open your first reply with a short "Last time" summary** for the owner: the date, what was done, and what
   was left open (3-6 plain bullets). Then carry straight on with what the owner asked; don't wait for a reply.

## While working, and at the end
- After each finished piece of work, add to today's entry in `docs/SESSION-LOG.md` (newest first; create the
  entry if today has none) and push it with the work. One line per thing done, plus "Left open" and "Next".
  Several chats share this log: keep entries short and factual.
- After changing `mobile/index.html` or the simulator, rebuild the demo page (`python3 tools/build_demo_page.py .
  <out>.html`) and republish it to the owner's "Summon Desk Simulator" artifact
  (https://claude.ai/artifact/9qqSKENRmgfXZztB6QNWdn), or it shows old code.
- Notes for another chat (hardware chat, software chat) still go at the top of `docs/NEXT-SESSION.md`.

## The owner
- Explain plainly and in depth, one step at a time. Don't clutter the app.
- Push straight to `main`; no pull requests unless asked.
- Never paste or ask for passwords or tokens in a chat; the owner types them only in a terminal.

## Before every push
- `bash scripts/verify.sh` and `python3 scripts/sync_sim_core.py --check` must pass (CI also runs `--full`).

## Where things are
- `robot/pi/` desk program on the Pi; `bridge/` phone-app server + simulator; `mobile/`, `ios/` apps; `tools/`;
  `tests/`; `docs/` (`PI5-SETUP.md`, `PI-SETUP.md` (Pi 4), `ASSEMBLY-GUIDE.md`, `HANDOFF.md` full history,
  `NEXT-SESSION.md` latest notes, `SESSION-LOG.md` day by day).
- Parts list: a Google Sheet the owner edits; `docs/Summon_Desk_BOM.xlsx` is an export of it.
