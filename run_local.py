"""Keep the local source checkout serving the same URL for this session."""
from datetime import datetime
from pathlib import Path
import subprocess
import sys
import time
from urllib.request import urlopen


ROOT = Path(__file__).resolve().parent


def already_serving(port=8765):
    try:
        with urlopen(f'http://127.0.0.1:{port}/api/health', timeout=1) as response:
            return response.status == 200
    except OSError:
        return False


def supervise(command, log, *, spawn=subprocess.Popen, clock=time.monotonic, wait=time.sleep):
    failures = 0
    try:
        while True:
            started = clock()
            with spawn(command, cwd=ROOT) as child:
                try:
                    log(f"Server PID {child.pid}; Ctrl+C to stop")
                    code = child.wait()
                except KeyboardInterrupt:
                    if child.poll() is None:
                        child.terminate()
                    raise
            if code == 0:
                log("Clean exit; stopping launcher")
                return 0
            elapsed = clock() - started
            failures = 0 if elapsed >= 60 else failures + 1
            log(f"Unexpected exit {code} after {elapsed:.1f}s")
            if failures >= 5:
                log("Repeated startup failure; check local-server.log before relaunching")
                return 1
            delay = 2 ** max(0, failures - 1)
            log(f"Retrying in {delay}s")
            wait(delay)
    except KeyboardInterrupt:
        log("Launcher stopped by user")
        return 0


def main():
    out = ROOT / 'out'
    out.mkdir(exist_ok=True)
    def log(message):
        line = f'{datetime.now().isoformat(timespec="seconds")} {message}'
        with (out / 'local-launcher.log').open('a', encoding='utf-8') as handle:
            print(line, file=handle)
        if sys.stdout:
            print(line, flush=True)

    if already_serving():
        log('A server already owns port 8765; stop it explicitly before starting this launcher')
        return 2

    return supervise([sys.executable, str(ROOT / 'server.py'), '--port', '8765', '--no-browser',
                      '--log-file', str(out / 'local-server.log')], log)


if __name__ == '__main__':
    raise SystemExit(main())
