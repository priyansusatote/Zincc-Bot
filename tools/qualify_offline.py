"""Run a synthetic sign-in in a fresh, isolated Compose project. Requires verified, loaded images."""
import argparse
import os
import json
from pathlib import Path
import secrets
import shutil
import subprocess
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request as http
import uuid

from offline_release import INSTALL_FILES, SECRETS

APP = "http://127.0.0.1:19870"
IDENTITY = "http://127.0.0.1:19871"


def qualify(bundle, previous_jar=None, model_volume=None):
    test_id = "zincc-drill-" + uuid.uuid4().hex
    with tempfile.TemporaryDirectory(prefix=test_id) as tmp:
        folder = Path(tmp)
        config = {key: secrets.token_hex(32) for key in SECRETS}
        secret_file = folder / ".env"
        secret_file.write_text("".join(f"ZINCC_{k}={v}\n" for k,v in config.items()))
        for name in (*INSTALL_FILES, "image.env"):
            shutil.copyfile(bundle / name, folder / name)
        command = ["docker","compose","--env-file",".env","--env-file","image.env","-p",test_id]
        if model_volume:
            with secret_file.open("a") as stream:
                stream.write(f"ZINCC_MODEL_VOLUME={model_volume}\nZINCC_LOCAL_MODEL=lfm3:1.7b-q4_K_M\n")
            command.extend(["-f","compose.yaml","-f","model.yaml"])

        def compose(*args, data=None):
            return subprocess.run([*command,*args], cwd=folder, text=True, input=data,
                                  capture_output=True, check=True).stdout.strip()

        def ready(url):
            deadline = time.monotonic()+240
            while time.monotonic()<deadline:
                try:
                    with http.urlopen(url, timeout=3) as response:
                        return json.load(response)
                except (OSError, ValueError):
                    time.sleep(2)
            state=compose("ps","--all","--format","{{.Service}} {{.Status}}")
            logs=compose("logs","--no-color","--tail","100","identity","app")
            clues=[line for line in logs.splitlines() if any(
                term in line for term in ("Listening on:", "ERROR", "Caused by:", "Started ZinccApplication"))]
            diagnostic="\n".join(clues[-10:])
            for value in config.values():
                diagnostic=diagnostic.replace(value,"[redacted]")
            raise RuntimeError(f"Local service did not become ready at {url}\n{state}\n{diagnostic}")

        started=time.monotonic()
        try:
            compose("up","-d","--pull","never")
            issuer = IDENTITY+"/realms/zincc"
            assert ready(issuer+"/.well-known/openid-configuration")["issuer"] == issuer
            assert ready(APP+"/actuator/health")["status"]=="UP"
            startup=time.monotonic()-started
            # The internal namespace has only a connected subnet. Check for an actual external route as well.
            routes=compose("exec","-T","app","cat","/proc/net/route")
            assert all(line.split()[1]!="00000000" for line in routes.splitlines()[1:])
            compose("exec","-T","app","bash","-c",
                    "if timeout 2 bash -c 'true >/dev/tcp/192.0.2.1/443'; then exit 1; fi")
            endpoint = IDENTITY+"/realms/master/protocol/openid-connect/token"
            fields = {"client_id":"admin-cli","username":"admin","password":config["ADMIN_PASSWORD"],
                      "grant_type":"password"}
            with http.urlopen(endpoint, urllib.parse.urlencode(fields).encode(), timeout=10) as response:
                token=json.load(response)["access_token"]
            member_password=secrets.token_hex(20)
            account={"username":"release-fixture","enabled":True,"emailVerified":True,
                     "firstName":"Synthetic","lastName":"Fixture","email":"fixture@example.invalid",
                     "credentials":[{"type":"password","value":member_password,"temporary":False}]}
            request=http.Request(IDENTITY+"/admin/realms/zincc/users",json.dumps(account).encode(),
                                 {"Authorization":"Bearer "+token,"Content-Type":"application/json"})
            with http.urlopen(request,timeout=10) as response:
                subject=str(uuid.UUID(response.headers["Location"].rsplit("/",1)[1]))
            compose("exec","-T","db","psql","-X","-U","postgres","-d","zincc",
                    "-v","issuer="+issuer,"-v","subject="+subject,"-v","name=Release workspace",
                    data=(bundle/"provision-personal.sql").read_text())
            def browser_check(check_model=False):
                helper=Path(__file__).resolve().parents[1]/"frontend/tools/qualify-offline-login.mjs"
                result=subprocess.check_output(["node", str(helper)], text=True,
                        env={**os.environ, "ZINCC_DRILL_PASSWORD":member_password,
                             "ZINCC_DRILL_MODEL":"1" if check_model else "0"})
                return json.loads(result)

            read_metrics=browser_check(bool(model_volume))
            rollback="not requested"
            if previous_jar:
                compose("stop","app")
                old=compose("run","--no-deps","--detach","--volume",
                            str(previous_jar.resolve())+":/opt/zincc/app.jar:ro","app")
                try:
                    assert ready(APP+"/actuator/health")["status"]=="UP"
                    browser_check()
                    rollback="previous binary read the V19 workspace"
                finally:
                    subprocess.run(["docker","rm","-f",old],check=True,stdout=subprocess.DEVNULL)
                compose("start","app")
                assert ready(APP+"/actuator/health")["status"]=="UP"
            return {"local_oidc_login":"passed","internal_network":"no_default_route",
                    "startup_seconds":round(startup,2), **read_metrics,"rollback":rollback}
        finally:
            # UUID project with its own generated secrets, new named volume and synthetic identity only.
            compose("down","-v","--timeout","3")


if __name__ == "__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("bundle",type=Path)
    parser.add_argument("--previous-jar",type=Path)
    parser.add_argument("--model-volume")
    args=parser.parse_args()
    print(json.dumps(qualify(args.bundle.resolve(),args.previous_jar,args.model_volume),indent=2))
