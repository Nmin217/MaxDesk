#!/bin/sh
# Install MaxDesk auto-start on the Pi:  sudo bash robot/pi/systemd/install.sh
# Assumes the repo is at /home/maxdesk/MaxDesk and the user is maxdesk (edit maxdesk.service if not).
set -e
here=$(cd "$(dirname "$0")" && pwd)
cp "$here/maxdesk.service" /etc/systemd/system/maxdesk.service
systemctl daemon-reload
systemctl enable maxdesk
echo "Installed. Start now: sudo systemctl start maxdesk   Logs: journalctl -u maxdesk -f"
echo "Turn auto-start off again: sudo systemctl disable --now maxdesk"
