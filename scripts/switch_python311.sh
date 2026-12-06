#!/usr/bin/env bash
# Create a Python 3.11 venv for this repo and restart Ozz processes already running.
# Safe on macOS and on an Ubuntu/Debian droplet. Does not delete any other virtualenv.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="${APP_DIR:-$(cd "$SCRIPT_DIR/.." && pwd)}"
VENV_DIR="${VENV_DIR:-$APP_DIR/.venv}"

run_priv() {
  if [ "$(id -u)" -eq 0 ]; then
    "$@"
  else
    sudo "$@"
  fi
}

find_python311() {
  if command -v python3.11 >/dev/null 2>&1; then
    command -v python3.11
    return 0
  fi
  if command -v brew >/dev/null 2>&1; then
    local prefix
    prefix="$(brew --prefix python@3.11 2>/dev/null || true)"
    if [ -n "${prefix}" ] && [ -x "${prefix}/bin/python3.11" ]; then
      echo "${prefix}/bin/python3.11"
      return 0
    fi
  fi
  local candidate
  for candidate in /opt/homebrew/bin/python3.11 /usr/local/bin/python3.11 /usr/bin/python3.11; do
    if [ -x "$candidate" ]; then
      echo "$candidate"
      return 0
    fi
  done
  return 1
}

install_python311() {
  if find_python311 >/dev/null 2>&1; then
    return 0
  fi
  local os
  os="$(uname -s)"
  if [ "$os" = "Darwin" ]; then
    if ! command -v brew >/dev/null 2>&1; then
      echo "python3.11 is missing and Homebrew is not installed" >&2
      exit 1
    fi
    brew install python@3.11
  elif [ "$os" = "Linux" ] && [ -f /etc/os-release ] && grep -Eqi 'debian|ubuntu' /etc/os-release; then
    export DEBIAN_FRONTEND=noninteractive
    run_priv apt-get update
    run_priv apt-get install -y software-properties-common
    run_priv add-apt-repository -y ppa:deadsnakes/ppa
    run_priv apt-get update
    run_priv apt-get install -y python3.11 python3.11-venv python3.11-dev
  else
    echo "python3.11 is missing and this OS is not Debian/Ubuntu or macOS" >&2
    exit 1
  fi
  if ! find_python311 >/dev/null 2>&1; then
    echo "python3.11 still not found after install" >&2
    exit 1
  fi
}

venv_is_311() {
  [ -x "$VENV_DIR/bin/python" ] || return 1
  local ver
  ver="$("$VENV_DIR/bin/python" -c 'import sys; print("%d.%d" % sys.version_info[:2])')"
  [ "$ver" = "3.11" ]
}

refuse_foreign_venv() {
  # The historical 3.9 environment is the parent of this repo. Never remove it.
  local parent venv_real
  parent="$(cd "$APP_DIR/.." && pwd)"
  if [ -d "$VENV_DIR" ]; then
    venv_real="$(cd "$VENV_DIR" && pwd)"
    if [ "$venv_real" = "$parent" ] || [ "$venv_real" = "$APP_DIR" ]; then
      echo "refusing to replace virtualenv at $venv_real" >&2
      exit 1
    fi
  fi
}

install_python311
PY311="$(find_python311)"

refuse_foreign_venv
if ! venv_is_311; then
  if [ -e "$VENV_DIR" ]; then
    rm -rf "$VENV_DIR"
  fi
  "$PY311" -m venv "$VENV_DIR"
fi

"$VENV_DIR/bin/python" -m pip install -U pip
"$VENV_DIR/bin/python" -m pip install -r "$APP_DIR/requirements.txt"

(
  cd "$APP_DIR"
  PYTHONPATH="$APP_DIR" "$VENV_DIR/bin/python" -c 'import master_ozz.utils; from master_ozz.utils import make_llm; make_llm()'
)

restarted_any=0

if command -v systemctl >/dev/null 2>&1; then
  units="$(
    {
      systemctl list-unit-files --type=service --no-legend --no-pager 2>/dev/null || true
      systemctl list-units --type=service --all --no-legend --no-pager 2>/dev/null || true
    } | awk '{print $1}' | grep -Ei 'ozz|streamlit|ozz_api' | sort -u || true
  )"
  if [ -n "$units" ]; then
    while IFS= read -r unit; do
      [ -z "$unit" ] && continue
      run_priv systemctl restart "$unit"
      echo "restarted unit $unit"
      restarted_any=1
    done <<EOF
$units
EOF
  fi
fi

if [ "$restarted_any" -eq 0 ]; then
  export APP_DIR VENV_DIR
  process_note="$("$VENV_DIR/bin/python" - <<'PY'
import os
import shlex
import signal
import subprocess
import time
from pathlib import Path

app_dir = Path(os.environ["APP_DIR"]).resolve()
venv_python = Path(os.environ["VENV_DIR"]).resolve() / "bin" / "python"
log_dir = app_dir / "logs"
log_dir.mkdir(parents=True, exist_ok=True)

def command_lines():
    proc = subprocess.run(
        ["ps", "-axww", "-o", "pid=", "-o", "command="],
        check=True,
        capture_output=True,
        text=True,
    )
    rows = []
    for line in proc.stdout.splitlines():
        line = line.strip()
        if not line:
            continue
        pid_text, _, cmd = line.partition(" ")
        if pid_text.isdigit() and cmd:
            rows.append((int(pid_text), cmd.strip()))
    return rows

def is_target(cmd: str) -> bool:
    if "switch_python311.sh" in cmd:
        return False
    if "ozz_api.py" in cmd:
        return True
    if "streamlit" in cmd and ("ozz_app.py" in cmd or os.path.sep + "ozz.py" in cmd or cmd.endswith("ozz.py") or " ozz.py" in cmd):
        return True
    return False

def proc_cwd(pid: int) -> str:
    proc_cwd_link = Path(f"/proc/{pid}/cwd")
    if proc_cwd_link.exists():
        try:
            return os.path.realpath(proc_cwd_link)
        except OSError:
            pass
    try:
        listed = subprocess.run(
            ["lsof", "-a", "-p", str(pid), "-d", "cwd", "-Fn"],
            check=False,
            capture_output=True,
            text=True,
        )
    except FileNotFoundError:
        listed = None
    if listed and listed.stdout:
        for line in listed.stdout.splitlines():
            if line.startswith("n"):
                return line[1:]
    return str(app_dir)

def relaunch_argv(cmd: str):
    parts = shlex.split(cmd)
    for index, part in enumerate(parts):
        if part.endswith("ozz_api.py"):
            return [str(venv_python), *parts[index:]], log_dir / "ozz_api.log"
    if "streamlit" in parts:
        index = parts.index("streamlit")
        tail = parts[index + 1 :]
        if index > 0 and parts[index - 1] == "-m":
            return [str(venv_python), "-m", "streamlit", *tail], log_dir / "ozz_streamlit.log"
        return [str(venv_python), "-m", "streamlit", *tail], log_dir / "ozz_streamlit.log"
    raise RuntimeError("could not parse process command")

self_pids = {os.getpid(), os.getppid()}
targets = []
for pid, cmd in command_lines():
    if pid in self_pids or not is_target(cmd):
        continue
    argv, logfile = relaunch_argv(cmd)
    targets.append((pid, proc_cwd(pid), argv, logfile, cmd))

if not targets:
    raise SystemExit(0)

for pid, _cwd, _argv, _logfile, _cmd in targets:
    try:
        os.kill(pid, signal.SIGTERM)
    except ProcessLookupError:
        continue
    for _ in range(20):
        try:
            os.kill(pid, 0)
        except ProcessLookupError:
            break
        time.sleep(0.25)
    else:
        try:
            os.kill(pid, signal.SIGKILL)
        except ProcessLookupError:
            pass

for pid, cwd, argv, logfile, _cmd in targets:
    with logfile.open("a", encoding="utf-8") as handle:
        child = subprocess.Popen(
            argv,
            cwd=cwd,
            stdout=handle,
            stderr=subprocess.STDOUT,
            start_new_session=True,
        )
    kind = "ozz_api.py" if "ozz_api.py" in " ".join(argv) else "streamlit"
    print(f"restarted pid {pid} -> {child.pid} ({kind})")
PY
)"
  if [ -n "$process_note" ]; then
    printf '%s\n' "$process_note"
  else
    echo "nothing was restarted"
  fi
fi

echo "python $("$VENV_DIR/bin/python" -c 'import sys; print(sys.version.split()[0])')"
