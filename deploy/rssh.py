#!/usr/bin/env python3
"""SSH 远程执行/上传助手（部署专用）。
用法:
  rssh.py exec "cmd1; cmd2"
  rssh.py put <local_dir> <remote_dir>     # tar 打包上传并解压
环境变量: T2SQL_SSH_HOST / T2SQL_SSH_USER / T2SQL_SSH_PWD
"""
import os
import sys
import tarfile
import tempfile

import paramiko

HOST = os.environ["T2SQL_SSH_HOST"]
USER = os.environ["T2SQL_SSH_USER"]
PWD = os.environ["T2SQL_SSH_PWD"]


def client():
    c = paramiko.SSHClient()
    c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    c.connect(HOST, username=USER, password=PWD, timeout=15, banner_timeout=30, auth_timeout=30)
    return c


def exec_cmd(cmd):
    c = client()
    try:
        _, out, err = c.exec_command(cmd, timeout=1800)
        o = out.read().decode("utf-8", "replace")
        e = err.read().decode("utf-8", "replace")
        rc = out.channel.recv_exit_status()
        if o:
            print(o, end="" if o.endswith("\n") else "\n")
        if e:
            print("[stderr]", e, end="" if e.endswith("\n") else "\n", file=sys.stderr)
        return rc
    finally:
        c.close()


def put_dir(local, remote):
    local = os.path.abspath(local.rstrip("/"))
    base = os.path.basename(local)
    with tempfile.NamedTemporaryFile(suffix=".tgz", delete=False) as tf:
        tmp = tf.name
    skip = {"node_modules", ".venv", "__pycache__", "dist", ".npm-cache", "dev.log", "data"}
    with tarfile.open(tmp, "w:gz") as tar:
        for root, dirs, files in os.walk(local):
            dirs[:] = [d for d in dirs if d not in skip]
            for f in files:
                p = os.path.join(root, f)
                tar.add(p, arcname=os.path.join(base, os.path.relpath(p, local)))
    c = client()
    try:
        sftp = c.open_sftp()
        sftp.put(tmp, "/tmp/_deploy.tgz")
        sftp.close()
        parent = os.path.dirname(remote.rstrip("/")) or "/"
        rc = exec_cmd(f"mkdir -p {parent} && rm -rf {remote.rstrip('/')} && tar xzf /tmp/_deploy.tgz -C {parent} && rm -f /tmp/_deploy.tgz && echo UPLOADED")
        return rc
    finally:
        os.unlink(tmp)
        c.close()


if __name__ == "__main__":
    mode = sys.argv[1]
    if mode == "exec":
        sys.exit(exec_cmd(sys.argv[2]))
    elif mode == "put":
        sys.exit(put_dir(sys.argv[2], sys.argv[3]))
    else:
        sys.exit("unknown mode")
