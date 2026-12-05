# CAN tools (run on the Pi)

Small Python scripts (standard library + can-utils' `candump`) used to capture and decode the SPARK firmware-25
traffic in `docs/captures/`, and to test the Pi driving the SPARKs. All of them only listen, except
`fw25_enable_test.py`.

| Script | What it does |
|---|---|
| `can_ids.py` | Who is on the bus: frames per device (roboRIO, SPARKs, PDH) live for a few seconds, or from a log. First check after wiring. |
| `can_summary.py capture.log` | One row per message type (device, API class/index): rate, IDs, distinct payloads. How the firmware-25 layout was mapped. |
| `can_trace.py capture.log 332.5 346` | Frame-by-frame view of a time window for some SPARKs + the roboRIO heartbeat, payloads also shown as floats. |
| `cut_capture.py` | Cuts a slice of a capture into a small file (made `tests/pi_python/fixtures/fw25_selftest_FL.log`). |
| `fw25_listen.py` | Runs `robot/pi/spark_can.py --firmware 25` listen-only and prints what it decodes for all 8 SPARKs. Safe with the roboRIO driving. |
| `fw25_enable_test.py` | **Sends.** Zero-motion enable test: the Pi's firmware-25 "enabled" heartbeat with every SPARK at 0 % for 8 s. RoboRIO must be off the bus (the helper refuses otherwise). Watch the SPARK lights. |

Recording a capture (what made `docs/captures/capture-fw25-2026-11-25.zip`):

    candump -L can0 > ~/capture.log        # Ctrl+C to stop; -L = one line per frame with a timestamp

See `docs/PI-SETUP.md` for bringing `can0` up and wiring the Pi onto the bus as a listener.
