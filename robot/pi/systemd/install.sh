#!/bin/sh
# Install MaxDesk auto-start on the Pi:  sudo bash robot/pi/systemd/install.sh
#   --dry-run : the bench version instead (no CAN HAT yet): boots into tools/pi_dry_run.js (maxdesk-dryrun.service)
# Assumes the repo is at /home/maxdesk/MaxDesk and the user is maxdesk (edit the .service files if not).
set -e
here=$(cd "$(dirname "$0")" && pwd)
if [ "$1" = "--dry-run" ]; then
  cp "$here/maxdesk-dryrun.service" /etc/systemd/system/maxdesk-dryrun.service
  systemctl daemon-reload
  systemctl disable --now maxdesk 2>/dev/null || true
  systemctl enable maxdesk-dryrun
  echo "Installed (bench dry run). Start now: sudo systemctl start maxdesk-dryrun   Logs: journalctl -u maxdesk-dryrun -f"
  echo "Turn it off again: sudo systemctl disable --now maxdesk-dryrun"
  exit 0
fi
cp "$here/maxdesk.service" /etc/systemd/system/maxdesk.service
systemctl daemon-reload
systemctl disable --now maxdesk-dryrun 2>/dev/null || true
systemctl enable maxdesk
echo "Installed. Start now: sudo systemctl start maxdesk   Logs: journalctl -u maxdesk -f"
echo "Turn auto-start off again: sudo systemctl disable --now maxdesk"
