"""Download only verified GPU-Study LoRA checkpoints from the rented A100.

Run with Python 3.14 on the laptop. Use --spawn with a single password on
standard input to detach. Running without arguments prompts in the terminal.
The password is kept in this process only. Set a new run ID for a new job.
"""
import argparse
import base64
import ctypes
from datetime import datetime, timezone, timedelta
import getpass
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import socket
import subprocess
import sys
import time

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / ".sync-deps"))
import paramiko

RUN = "GPU-Study-20261226-1715"
DEST = HERE.parent / "Model" / "LoRA" / RUN
SERVER = "/root/gpu-study"
# The public copy contains no deployment-specific SSH address or fingerprint.
HOSTS = tuple(h.strip() for h in os.environ.get("GPU_STUDY_SYNC_HOSTS", "").split(",") if h.strip())
PORT = int(os.environ.get("GPU_STUDY_SYNC_PORT", "22"))
PIN = os.environ.get("GPU_STUDY_SYNC_HOST_KEY", "").strip()
SOURCE = "0ced4e388fcff66ae4188cd8cb7221f434d8cecf94c238115de18e6f7879b4b6"
EXPIRES = datetime(2026,12,26,20,30,tzinfo=timezone(timedelta(hours=8))).timestamp()
NAMES = {"adapter_model.safetensors", "adapter_config.json", "training.json"}
LIMITS = {"adapter_model.safetensors": 512 << 20, "adapter_config.json": 1 << 20,
          "training.json": 65536, "README.md": 1 << 20}

def log(message):
    with (DEST/"sync.log").open("a",encoding="utf-8") as stream:
        print(datetime.now().isoformat(timespec="seconds"),message,file=stream,flush=True)

def connect(host, password):
    sock=socket.create_connection((host,PORT),timeout=10)
    t=paramiko.Transport(sock,default_window_size=8<<20)
    try:
        t.get_security_options().key_types=("ssh-ed25519",)
        t.start_client(timeout=12)
        fingerprint="SHA256:"+base64.b64encode(hashlib.sha256(t.get_remote_server_key().asbytes()).digest()).decode().rstrip("=")
        if not secrets.compare_digest(fingerprint,PIN):
            raise PermissionError("host key mismatch")
        t.auth_password("root",password,fallback=False)
        t.set_keepalive(20)
        s=paramiko.SFTPClient.from_transport(t)
        s.get_channel().settimeout(25)
        return t,s
    except BaseException:
        t.close()
        raise

def sha(p):
    with p.open("rb") as stream:
        return hashlib.file_digest(stream,"sha256").hexdigest()

def get_small(s,name,limit):
    try:
        with s.open(name,"rb") as f:
            info=f.read(limit+1)
    except FileNotFoundError:
        return None
    if len(info)>limit:
        raise ValueError("metadata size")
    return info

def verify_adapter(p):
    with p.open("rb") as f:
        size=int.from_bytes(f.read(8),"little")
        if not 0<size<8<<20:
            raise ValueError("tensor header")
        hdr=json.loads(f.read(size))
    tensors=[k for k in hdr if k!="__metadata__"]
    if not tensors or any("lora_" not in k for k in tensors):
        raise ValueError("adapter tensor names")
    if max(hdr[k]["data_offsets"][1] for k in tensors)+8+size!=p.stat().st_size:
        raise ValueError("tensor offsets")
    return len(tensors)

def sync_one(s,epoch):
    name="epoch-%02d"%epoch
    final=DEST/name
    temp=DEST/("."+name+".partial")
    if final.is_dir():
        m=json.loads((final/"ready.json").read_bytes())
        if m["epoch"]!=epoch or m["source"]!=SOURCE or not NAMES<=set(m["files"])<=set(LIMITS):
            raise ValueError("previous receipt")
        for file,meta in m["files"].items():
            if sha(final/file)!=meta["sha256"]:
                raise ValueError("existing file hash")
        return True
    remote=SERVER+"/course-adapter/"+name+"/"
    data=get_small(s,remote+"ready.json",65536)
    if data is None:
        return False
    m=json.loads(data)
    files=m["files"]
    if m["epoch"]!=epoch or m["step"]!=epoch*145 or m["source"]!=SOURCE or not NAMES<=set(files)<=set(LIMITS):
        raise ValueError("unexpected snapshot")
    temp.mkdir(exist_ok=True)
    log("Copying "+name)
    for file,meta in files.items():
        total=meta["size"]
        if not 0<total<=LIMITS[file] or not re.fullmatch("[a-f0-9]{64}",meta["sha256"]):
            raise ValueError("file metadata")
        p=temp/file
        start=p.stat().st_size if p.is_file() else 0
        if start>total:
            raise ValueError("unexpected previous size")
        if start<total:
            with s.open(remote+file,"rb") as f,p.open("ab") as local:
                f.seek(start)
                if total-start>262144:
                    f.prefetch(file_size=total,max_concurrent_requests=48)
                while local.tell()<total:
                    chunk=f.read(min(262144,total-local.tell()))
                    if not chunk:
                        raise EOFError("incomplete read")
                    local.write(chunk)
                local.flush()
                os.fsync(local.fileno())
        if p.stat().st_size!=total or sha(p)!=meta["sha256"]:
            p.unlink()
            raise ValueError("checksum")
    train=json.loads((temp/"training.json").read_bytes())
    if train["source"]!=SOURCE or train["epoch"]!=epoch or train["step"]!=m["step"]:
        raise ValueError("training metadata")
    if json.loads((temp/"adapter_config.json").read_bytes())["peft_type"]!="LORA":
        raise ValueError("unexpected adapter")
    tensors=verify_adapter(temp/"adapter_model.safetensors")
    (temp/"ready.json").write_bytes(data)
    temp.rename(final)
    log("VERIFIED %s step=%d tensors=%d bytes=%d SHA256=%s" %
        (name,m["step"],tensors,files["adapter_model.safetensors"]["size"],files["adapter_model.safetensors"]["sha256"]))
    return True

def run(password):
    import msvcrt
    DEST.mkdir(parents=True,exist_ok=True)
    with (DEST/".sync-lock").open("a+b") as lock:
        lock.seek(0)
        msvcrt.locking(lock.fileno(),msvcrt.LK_NBLCK,1)
        (DEST/"sync.pid").write_text(str(os.getpid()))
        log("Watcher started, waiting for epochs 1 to 3")
        epoch=1
        attempt=0
        while time.time()<EXPIRES:
            t=None
            try:
                t,s=connect(HOSTS[attempt%len(HOSTS)],password)
                if s.stat(SERVER+"/study-sft.jsonl.gz").st_size!=625236:
                    raise ValueError("training snapshot size")
                log("Verified SSH host and training snapshot size. SFTP connected")
                while epoch<=3 and time.time()<EXPIRES:
                    if sync_one(s,epoch):
                        epoch+=1
                        continue
                    status=get_small(s,SERVER+"/train.exit",48)
                    if status and status.strip()!=b"0":
                        log("Training process stopped. Waiting for restart")
                        time.sleep(20)
                    time.sleep(5)
                if epoch==4:
                    log("All three LoRA checkpoints verified")
                    return
            except (PermissionError,paramiko.AuthenticationException) as e:
                log("Stopped: "+type(e).__name__)
                return
            except Exception as e:
                log("Retry: "+type(e).__name__+" "+str(e)[:100])
                attempt+=1
                time.sleep(min(10,2+attempt))
            finally:
                if t is not None:
                    t.close()
        log("Reached lease deadline")

def background(password):
    # The child receives the password only after its PID is verified on a private pipe.
    from multiprocessing.connection import Listener
    pipe=r"\\.\pipe\gpu-study-"+secrets.token_hex(18)
    script=str(Path(__file__).resolve())
    exe=str(Path(sys.executable).with_name("pythonw.exe"))
    cmd=subprocess.list2cmdline([exe,"-IB",script,"--receive",pipe])
    power=("$ErrorActionPreference='Stop';$r=Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{CommandLine='"
           +cmd.replace("'","''")+"'};if ($r.ReturnValue -ne 0) {throw 'detached launch failed'}; $r.ProcessId")
    with Listener(pipe,family="AF_PIPE") as listener:
        pid=int(subprocess.check_output(["powershell.exe","-NoProfile","-NonInteractive","-WindowStyle","Hidden","-Command",power],timeout=25))
        with listener.accept() as conn:
            client_pid=ctypes.c_ulong()
            if not ctypes.windll.kernel32.GetNamedPipeClientProcessId(ctypes.c_void_p(conn.fileno()),ctypes.byref(client_pid)) or client_pid.value!=pid:
                raise PermissionError("unexpected pipe peer")
            conn.send_bytes(password.encode())
            if not conn.poll(10) or conn.recv_bytes()!=b"OK":
                raise RuntimeError("watcher did not acknowledge")
        print("Started watcher",pid,flush=True)

if __name__=="__main__":
    ap=argparse.ArgumentParser()
    ap.add_argument("--receive")
    ap.add_argument("--spawn",action="store_true")
    args=ap.parse_args()
    if not HOSTS or not re.fullmatch(r"SHA256:[A-Za-z0-9+/]{43}", PIN) or not 1 <= PORT <= 65535:
        ap.error("Set GPU_STUDY_SYNC_HOSTS, GPU_STUDY_SYNC_PORT and GPU_STUDY_SYNC_HOST_KEY (SHA256 fingerprint) for the training host.")
    if args.receive:
        from multiprocessing.connection import Client
        with Client(args.receive,family="AF_PIPE") as conn:
            password=conn.recv_bytes(512).decode()
            conn.send_bytes(b"OK")
        run(password)
    elif args.spawn:
        secret=sys.stdin.buffer.readline(512).rstrip(b"\r\n").decode()
        if not secret:
            raise SystemExit("missing credential")
        background(secret)
    else:
        run(getpass.getpass("Rental SSH password: "))
