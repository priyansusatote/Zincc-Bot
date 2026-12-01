"""Benchmark the preloaded CPU model on loopback, with a networkless model container."""
import json
from pathlib import Path
import subprocess
import sys
import time
from urllib.request import Request, urlopen

MODEL = "lfm3:1.7b-q4_K_M"
RUNTIME = "ollama/ollama@sha256:1cabd20e1762a7a8444bf4a7110b346d923cd77ab6c97c984434140638c913ec"
BASE = "http://127.0.0.1:11434/api/"
FIELDS = {"type":"object","properties":{"city":{"type":"string"},"count":{"type":"integer"}},
          "required":["city","count"],"additionalProperties":False}
TOOL = {"type":"function","function":{"name":"lookup_status","description":"Read a ticket status by ID",
        "parameters":{"type":"object","properties":{"id":{"type":"string"}},"required":["id"]}}}


def inside():
    for attempt in range(50):
        try:
            with urlopen(BASE+"version",timeout=2) as response:
                version=json.load(response)["version"]
            break
        except OSError:
            if attempt==49:
                raise
            time.sleep(0.25)
    with urlopen(BASE+"tags",timeout=5) as response:
        installed=next(m for m in json.load(response)["models"] if m["name"]==MODEL)
    cases = [
        ("text","What is 7 plus 4? Reply with just the digits.",{}),
        ("stream","Reply with exactly these three words: red green blue.",{"stream":True}),
        ("json","Extract the city and count: Oslo has 3 tickets.",{"format":FIELDS}),
        ("tool","Use lookup_status to look up ticket ZN-42.",{"tools":[TOOL]}),
    ]
    trials=[]
    for repeat in range(2):
        for name,prompt,extra in cases:
            body={"model":MODEL,"messages":[{"role":"user","content":prompt}],"stream":False,
                  "think":False,"keep_alive":"5m","options":{"num_ctx":8192,"num_thread":4,
                  "num_gpu":0,"num_predict":128,"temperature":0,"seed":17},**extra}
            start=time.perf_counter()
            message=""
            first=None
            chunks=0
            calls=[]
            with urlopen(Request(BASE+"chat",json.dumps(body).encode(),{"Content-Type":"application/json"}),
                         timeout=180) as response:
                for line in response:
                    frame=json.loads(line)
                    if "error" in frame:
                        raise RuntimeError(frame["error"])
                    delta=frame.get("message",{}).get("content","")
                    calls.extend(frame.get("message",{}).get("tool_calls") or [])
                    if delta:
                        if first is None:
                            first=time.perf_counter()-start
                        chunks+=1
                        message+=delta
            elapsed=time.perf_counter()-start
            if name=="tool":
                ok=len(calls)==1 and calls[0]["function"]["name"]=="lookup_status" and calls[0]["function"]["arguments"]=={"id":"ZN-42"}
            elif name=="json":
                try:
                    ok=json.loads(message)=={"city":"Oslo","count":3}
                except ValueError:
                    ok=False
            elif name=="stream":
                ok=message.strip().lower().rstrip(".")=="red green blue" and chunks>1
            else:
                ok=message.strip().rstrip(".")=="11"
            tokens=frame.get("eval_count",0)
            duration=frame.get("eval_duration",0)
            trials.append({"test":name,"round":repeat+1,"pass":ok and frame.get("done") is True,
                           "wall_s":round(elapsed,3),"first_content_s":round(first,3) if first is not None else None,
                           "tokens":tokens,"tokens_s":round(tokens*1e9/duration,2) if duration else None,
                           "load_s":round(frame.get("load_duration",0)/1e9,3)})
            if not ok:
                trials[-1]["synthetic_output"]=message[:256]
    with urlopen(BASE+"ps",timeout=5) as response:
        loaded,=json.load(response)["models"]
    assert loaded["size_vram"]==0 and loaded["context_length"]==8192
    print(json.dumps({"model":MODEL,"manifest":installed["digest"],"version":version,
                      "context":loaded["context_length"],"vram_bytes":loaded["size_vram"],
                      "model_resident_estimate_bytes":loaded["size"],"trials":trials}))


def docker(*args):
    return subprocess.check_output(["docker",*args],text=True).strip()


def run():
    cid=docker("run","-d","--rm","--network","none","--pull","never","--memory","3g",
               "--memory-swap","3g","--cpus","4","--cap-drop","ALL","--read-only","--tmpfs","/tmp",
               "-e","HOME=/tmp","-e","OLLAMA_NO_CLOUD=1","-e","OLLAMA_NUM_PARALLEL=1",
               "-e","OLLAMA_CONTEXT_LENGTH=8192","-e","OLLAMA_HOST=127.0.0.1:11434",
               "-e","OLLAMA_MODELS=/preloaded/models","-v","zincc-p12-lfm-q4:/preloaded:ro",RUNTIME,"serve")
    try:
        result=json.loads(docker("run","--rm","--network","container:"+cid,"--pull","never","--read-only",
                                 "-v",str(Path(__file__).resolve())+":/benchmark.py:ro",
                                 "python:3.12-slim-bookworm","python","-B","/benchmark.py","--inside"))
        result["container_peak_bytes"]=int(docker("exec",cid,"cat","/sys/fs/cgroup/memory.peak"))
        print(json.dumps(result,indent=2))
    finally:
        docker("stop",cid)


if __name__=="__main__":
    inside() if sys.argv[1:]==["--inside"] else run()
