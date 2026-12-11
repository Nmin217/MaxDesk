#!/usr/bin/env python3
"""A simple live picture of what ONE LiDAR sees, in a web page (2026-12-11). For the bench, before the LiDAR is on
the desk: no map, no desk, just the LiDAR in the middle and dots where it hits things.

    python3 tools/lidar_view.py                 then open http://<the Pi's address>:8790 on a phone or laptop
    python3 tools/lidar_view.py --sim           a pretend LiDAR (no hardware)
    python3 tools/lidar_view.py --port /dev/ttyUSB0 --http 8790

Uses the desk's own LiDAR reader (robot/pi/lidar_rplidar.py). It only shows points: nothing on the page can move
anything. Stop it with Ctrl+C (the desk program can't use the same LiDAR while this runs).
"""
import argparse
import json
import os
import subprocess
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lidar_one import READER, find_port, nearest_by_direction  # noqa: E402

PAGE = r"""<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<title>What the LiDAR sees</title>
<style>
 html,body{margin:0;height:100%;background:#0e1116;color:#e8eaed;font:16px system-ui,sans-serif;overflow:hidden}
 #top{position:fixed;top:0;left:0;right:0;padding:12px 16px;display:flex;justify-content:space-between;align-items:baseline;gap:12px}
 #near{font-size:28px;font-weight:700}
 #status{font-size:14px;color:#9aa0a6;text-align:right}
 #zoom{position:fixed;bottom:16px;left:0;right:0;display:flex;justify-content:center;gap:10px}
 button{background:#20252d;color:#e8eaed;border:1px solid #3a414c;border-radius:10px;padding:10px 16px;font-size:16px}
 button.on{background:#2f6fed;border-color:#2f6fed}
 canvas{display:block;width:100vw;height:100vh}
</style></head><body>
<canvas id="c"></canvas>
<div id="top"><div><div style="font-size:13px;color:#9aa0a6">Closest thing</div><div id="near">-</div></div><div id="status">Connecting...</div></div>
<div id="zoom"><button data-m="1">1 m</button><button data-m="2" class="on">2 m</button><button data-m="4">4 m</button><button data-m="8">8 m</button></div>
<script>
const cv=document.getElementById('c'),g=cv.getContext('2d');let R=2,scan=null;
document.querySelectorAll('#zoom button').forEach(b=>b.onclick=()=>{R=+b.dataset.m;document.querySelectorAll('#zoom button').forEach(x=>x.classList.toggle('on',x===b));draw()});
function draw(){
 const d=devicePixelRatio||1,w=cv.clientWidth,h=cv.clientHeight;cv.width=w*d;cv.height=h*d;g.setTransform(d,0,0,d,0,0);
 const top=70,bot=h-80,cx=w/2,cy=(top+bot)/2,k=Math.max(20,Math.min(w-110,bot-top-60)/2/R);   // between the readout and the buttons; pixels per metre
 g.fillStyle='#0e1116';g.fillRect(0,0,w,h);
 // distance rings, labelled
 g.strokeStyle='#2a3038';g.fillStyle='#6b7280';g.font='12px system-ui';g.lineWidth=1;
 const step=R<=1?0.25:R<=2?0.5:R<=4?1:2;
 for(let r=step;r<=R+1e-6;r+=step){g.beginPath();g.arc(cx,cy,r*k,0,7);g.stroke();g.fillText(r+' m',cx+4,cy-r*k-4)}
 g.beginPath();g.moveTo(cx,cy-R*k);g.lineTo(cx,cy+R*k);g.moveTo(cx-R*k,cy);g.lineTo(cx+R*k,cy);g.stroke();
 // direction words
 g.fillStyle='#9aa0a6';g.font='bold 14px system-ui';g.textAlign='center';
 g.fillText('AHEAD (0° mark)',cx,cy-R*k-18);g.fillText('BEHIND',cx,cy+R*k+22);
 g.textAlign='left';g.fillText('RIGHT',Math.min(w-50,cx+R*k+6),cy-6);g.textAlign='right';g.fillText('LEFT',Math.max(50,cx-R*k-6),cy-6);g.textAlign='left';
 // the points: angle clockwise from the 0 mark, seen from above
 if(scan&&scan.pts){for(const [deg,m] of scan.pts){if(m>R*1.05)continue;const a=deg*Math.PI/180,x=cx+Math.sin(a)*m*k,y=cy-Math.cos(a)*m*k;
   g.fillStyle=m<0.3?'#ff5d5d':m<0.6?'#ffb84d':'#4dd0e1';g.fillRect(x-2,y-2,4,4)}}
 // the LiDAR itself, pointing ahead
 g.fillStyle='#e8eaed';g.beginPath();g.arc(cx,cy,7,0,7);g.fill();g.beginPath();g.moveTo(cx,cy-16);g.lineTo(cx-6,cy-6);g.lineTo(cx+6,cy-6);g.closePath();g.fill();
}
async function poll(){
 try{const r=await fetch('/scan',{cache:'no-store'});scan=await r.json();
  const n=scan.nearest;document.getElementById('near').textContent=n?(n.m.toFixed(2)+' m · '+n.dir):'nothing in range';
  document.getElementById('near').style.color=n&&n.m<0.3?'#ff5d5d':n&&n.m<0.6?'#ffb84d':'#e8eaed';
  document.getElementById('status').textContent=scan.error?scan.error:(scan.age_s>2?'No new data for '+scan.age_s.toFixed(0)+' s: is it plugged in and spinning?':scan.turns_per_s.toFixed(1)+' turns/s · '+scan.pts.length+' points');
 }catch(e){document.getElementById('status').textContent='Lost the Pi: is lidar_view.py still running?'}
 draw();setTimeout(poll,150)}
addEventListener('resize',draw);poll();
</script></body></html>"""


class Latest:
    def __init__(self):
        self.lock = threading.Lock()
        self.pts, self.at, self.error, self.turn_times = [], 0.0, None, []

    def json(self):
        with self.lock:
            now = time.monotonic()
            self.turn_times = [t for t in self.turn_times if now - t < 2.0]
            near = None
            for deg, m in self.pts:
                if m > 0 and (near is None or m < near[1]):
                    near = (deg, m)
            dir_ = None
            if near:
                names = (('ahead', 0), ('ahead-right', 45), ('right', 90), ('behind-right', 135), ('behind', 180),
                         ('behind-left', 225), ('left', 270), ('ahead-left', 315))
                dir_ = min(names, key=lambda n: abs((near[0] - n[1] + 180) % 360 - 180))[0]
            return {'pts': [[round(a, 1), round(m, 3)] for a, m in self.pts],
                    'nearest': {'m': near[1], 'deg': round(near[0]), 'dir': dir_} if near else None,
                    'by_direction': nearest_by_direction(self.pts),
                    'turns_per_s': len(self.turn_times) / 2.0,
                    'age_s': (now - self.at) if self.at else 99.0,
                    'error': self.error}


def read_loop(proc, latest):
    for line in proc.stdout:
        try:
            msg = json.loads(line)
        except ValueError:
            continue
        with latest.lock:
            if 'error' in msg:
                latest.error = 'LiDAR says: ' + msg['error']
            elif 'pts' in msg:
                latest.pts, latest.at, latest.error = msg['pts'], time.monotonic(), None
                latest.turn_times.append(latest.at)


def main(argv=None):
    ap = argparse.ArgumentParser(description='Live picture of what one LiDAR sees, in a web page')
    ap.add_argument('--port', help='serial port (default: the first /dev/lidar_* or /dev/ttyUSB*)')
    ap.add_argument('--baud', type=int, default=460800)
    ap.add_argument('--sim', action='store_true')
    ap.add_argument('--http', type=int, default=8790, help='web page port (default 8790)')
    a = ap.parse_args(argv)
    port = '' if a.sim else (a.port or find_port())
    if port is None:
        print('No LiDAR found on /dev/ttyUSB*. Plug it in (through its little USB adapter board) and try again.')
        return 1
    cmd = [sys.executable, READER, '--unit', f'one={port}', '--baud', str(a.baud)] + (['--sim'] if a.sim else [])
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
    latest = Latest()
    threading.Thread(target=read_loop, args=(proc, latest), daemon=True).start()

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            if self.path.split('?')[0] == '/scan':
                body, kind = json.dumps(latest.json()).encode(), 'application/json'
            elif self.path.split('?')[0] in ('/', '/index.html'):
                body, kind = PAGE.encode(), 'text/html; charset=utf-8'
            else:
                self.send_error(404)
                return
            self.send_response(200)
            self.send_header('Content-Type', kind)
            self.send_header('Cache-Control', 'no-store')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *args):   # quiet: one line per poll would flood the terminal
            pass

    srv = ThreadingHTTPServer(('0.0.0.0', a.http), Handler)
    print(f'LiDAR view: reading {"a pretend LiDAR" if a.sim else port}. Open http://<this Pi>:{a.http} '
          '(for example http://10.3.12.134:' + str(a.http) + '). Ctrl+C to stop.', flush=True)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        srv.server_close()
        try:
            proc.stdin.close()
        except OSError:
            pass
        proc.terminate()
    return 0


if __name__ == '__main__':
    sys.exit(main())
