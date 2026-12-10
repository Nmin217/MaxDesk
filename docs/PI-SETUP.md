# Raspberry Pi setup, access and CAN (what worked, and the traps)

Learned on the Pi 4 test unit, November 2026. The Pi 5 + CAN HAT will follow the same steps except where noted.
Never put passwords or tokens in this repo or in a chat: the owner types them only in a terminal.

## 1. Flashing the card (Raspberry Pi Imager)

- Raspberry Pi OS Lite 64-bit (Debian 13 "trixie" at the time).
- In Imager's settings: hostname `maxdesk1`, username **lowercase** `maxdesk` (a capital letter broke SSH logins),
  a password, the Wi-Fi, and **Enable SSH (password)**. Forgetting SSH was the reason for a whole evening of
  "connection refused".
- Then `ssh maxdesk@maxdesk1.local` (mDNS name; no need to hunt for the IP). On a big shared Wi-Fi other people's
  Pis show up too (e.g. `raspberrypi.local`): only ever log in to `maxdesk1`.

## 2. Software

    sudo apt update && sudo apt install -y git can-utils
    # Node 22 (NodeSource), then:
    git clone https://github.com/Nmin217/MaxDesk && cd MaxDesk && node tools/pi_bench.js --sim

Java is not needed on the Pi (`scripts/verify.sh` then shows one expected FAIL, the Java core; GitHub CI runs it).

## 3. Power

Laptop USB is not enough: `vcgencmd get_throttled` showed `0x50000` (under-voltage happened) and the dry run had
130 ms hiccups; the Xbox controller also dropped out once. Use a 5 V 3 A supply (Pi 4) / 5 V 5 A (Pi 5), or a
proper 12 V -> 5 V converter from the PDH.

## 4. Logging in from a computer without typing the password

On the computer: `ssh-keygen -t ed25519` (once), then add its `~/.ssh/id_ed25519.pub` line to the Pi's
`~/.ssh/authorized_keys` (`ssh-copy-id maxdesk@maxdesk1.local` does it, asking for the password one last time).

## 5. Locked out? Reset the password / add a key from the SD card (no monitor needed)

Used on 2026-11-25 when the password stopped working. Nothing on the card is lost.
1. Pi off, SD card into a PC. Windows shows the small `bootfs` partition (if it offers to format the other one:
   **Cancel**, never format).
2. Put a script `addkey.sh` (Linux line endings!) on bootfs that, as root: appends the PC's public key to
   `/home/maxdesk/.ssh/authorized_keys` (mkdir, chown maxdesk, chmod 700/600); if `newpass.txt` exists, pipes its
   first line (`maxdesk:NewPassword`, typed by the owner in Notepad, never in chat) into `chpasswd` and deletes it;
   writes a short `addkey-done.txt` note; removes its own entries from `cmdline.txt`; deletes itself.
3. Append to the single line in `cmdline.txt`:
   ` systemd.run=/boot/firmware/addkey.sh systemd.run_success_action=reboot systemd.unit=kernel-command-line.target`
4. Card back, power on: it runs once, reboots, and the key + password work. Check `addkey-done.txt`.
The card's user has no password-free sudo (cloud-init `user-data` on bootfs), so set a password this way rather
than relying on `sudo passwd` later.

## 6. Pushing to GitHub from the Pi

A repo **deploy key** (Settings > Deploy keys, "Allow write access") only opens this one repo and needs no
token: `ssh-keygen -t ed25519 -N '' -f ~/.ssh/maxdesk_deploy`, add the `.pub` line on GitHub, then in `~/MaxDesk`:

    git config core.sshCommand 'ssh -i ~/.ssh/maxdesk_deploy -o IdentitiesOnly=yes'
    git remote set-url --push origin git@github.com:Nmin217/MaxDesk.git

Now plain `git push` works. (A fine-grained token answered 403 twice; not worth the fight.)

## 7. CAN with the CANivore (temporary; the MCP2518FD HAT replaces it)

- Driver: CTRE's `canivore-usb` apt package. Their key must land in `/usr/share/keyrings/ctr-pubkey.gpg`
  (`sudo curl -s --output /usr/share/keyrings/ctr-pubkey.gpg https://deb.ctr-electronics.com/ctr-pubkey.gpg`).
- Update its firmware in Phoenix Tuner X (22.1 passed no frames to Linux; 26.x works).
- `can0` up at every boot, 1 Mbit/s classic: `/etc/systemd/network/80-can0.network`

      [Match]
      Name=can0
      [Link]
      RequiredForOnline=no
      [CAN]
      BitRate=1M
      FDMode=no

  then `sudo systemctl enable --now systemd-networkd`. Do **not** add `RestartSec=`: the CANivore driver refuses
  bus-off restart and the whole file then fails.
- `caniv --any -i` shows its status; `caniv --any --termination false` turns its own 120 ohm terminator off
  (saved in the CANivore). Off whenever it sits in the middle of the chain.
- As a **listener** next to a running roboRIO it is perfect: spliced in with two 3-port Wago lever connectors at
  the roboRIO end (yellow Wago: chain + roboRIO jumper + CANivore CAN H; green Wago: the same for CAN L; never mix
  colours), terminator off -> `ERROR-ACTIVE`, 0 errors, every frame heard. Loose wires in the Wagos showed up as
  "0 frames, TX error counter 128" and a red CANivore CAN light: re-strip and re-seat.
- As the **only** controller (roboRIO unplugged) it caused ~8 bus errors/s and orange SPARK flashes: it is
  CAN-FD-only on Linux (CTRE: classic CAN 2.0 not supported; `ip link` bit-timing settings are ignored).
- Quick health checks: `ip -details -statistics link show can0` (state, error counters),
  `python3 tools/can/can_ids.py` (who is talking).

## 8. Pi 5 + MCP2518FD CAN HAT (to do when it arrives)

Enable the HAT's overlay in `/boot/firmware/config.txt` per its maker's instructions (MCP2518FD = `mcp251xfd`
driver, check the oscillator frequency and interrupt pin), reboot, then the same `80-can0.network` file. It
speaks classic CAN properly, so the Pi-driving tests can run without the CANivore's caveats.

**One command does all of this (2026-12-10):** `python3 tools/can/hat_check.py` checks, in order:
1. the overlay is in `config.txt`;
2. `can0` exists;
3. `can0` is up at 1 Mbit/s classic;
4. listening 3 s: which SPARKs (1-8) answer, the PDH, whether a roboRIO is still on the bus, and any bus errors.

Then it offers to run the enable test.
- `--setup` also writes the overlay line and the `80-can0.network` file (sudo: type the password in the terminal).
- `--int` / `--osc` set the HAT's interrupt pin and crystal. Check its sheet; the defaults are GPIO 25 and 40 MHz.
- It refuses an interrupt pin that is one of the desk's safety switches.
