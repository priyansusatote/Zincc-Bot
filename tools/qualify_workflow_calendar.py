"""Run the P15 calendar adapter against an isolated, loopback-only Radicale instance."""
import base64
import os
from pathlib import Path
import secrets
import socket
import subprocess
import sys
import tempfile
import time
from urllib.error import URLError
from urllib.request import Request, urlopen


def main():
    root = Path(__file__).resolve().parents[1]
    env = os.environ.copy()
    password = secrets.token_hex(24)
    with tempfile.TemporaryDirectory(prefix="zincc-calendar-") as temp:
        folder = Path(temp)
        (folder / "users").write_text("fixture:" + password + "\n", encoding="utf-8")
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        base = f"http://127.0.0.1:{port}/fixture/calendar/"
        auth = "Basic " + base64.b64encode(("fixture:" + password).encode()).decode()
        env.update(ZINCC_TEST_CALDAV_URL=base, ZINCC_TEST_CALDAV_PASSWORD=password)
        cmd = [sys.executable, "-m", "radicale", "--server-hosts", f"127.0.0.1:{port}",
               "--storage-filesystem-folder", str(folder / "data"), "--auth-type", "htpasswd",
               "--auth-htpasswd-filename", str(folder / "users"), "--auth-htpasswd-encryption", "plain",
               "--rights-type", "owner_only"]
        with (folder / "server.log").open("w") as log:
            server = subprocess.Popen(cmd, stdin=subprocess.DEVNULL, stdout=log, stderr=log, env=env)
            try:
                for _ in range(80):
                    if server.poll() is not None:
                        raise RuntimeError("Local calendar server exited before startup")
                    try:
                        with urlopen(Request(base, method="OPTIONS", headers={"Authorization": auth}), timeout=1):
                            break
                    except URLError:
                        time.sleep(0.15)
                request = Request(base, method="MKCALENDAR", headers={"Authorization": auth})
                with urlopen(request, timeout=6) as response:
                    assert response.status == 201
                wrapper = root / ("mvnw.cmd" if os.name == "nt" else "mvnw")
                subprocess.run([str(wrapper), "-o", "-Dtest=WorkflowApiTest", "test"], cwd=root, env=env, check=True)
            finally:
                server.terminate()
                server.wait(timeout=12)


if __name__ == "__main__":
    main()
