#!/bin/bash
# Deploy script: tears down and restarts ozz and ozz_api screen sessions.
# Same commands locally and on the droplet. Override the environment with OZZ_VENV_DIR.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [[ -n "${OZZ_VENV_DIR:-}" ]]; then
    VENV_DIR="$OZZ_VENV_DIR"
elif [[ "$(uname -s)" == "Darwin" && -x "$(dirname "$SCRIPT_DIR")/ozz311/bin/python" ]]; then
    VENV_DIR="$(dirname "$SCRIPT_DIR")/ozz311"
elif [[ -x "$HOME/.pyenv/versions/ozz311/bin/python" ]]; then
    VENV_DIR="$HOME/.pyenv/versions/ozz311"
elif [[ -x "$SCRIPT_DIR/.venv/bin/python" ]]; then
    VENV_DIR="$SCRIPT_DIR/.venv"
else
    VENV_DIR="$HOME/.pyenv/versions/ozz311"
fi

PYTHON="$VENV_DIR/bin/python"
STREAMLIT="$VENV_DIR/bin/streamlit"

if ! command -v screen >/dev/null 2>&1; then
    echo "ERROR: screen is required but was not found in PATH." >&2
    exit 1
fi

if [[ ! -x "$PYTHON" || ! -x "$STREAMLIT" ]]; then
    echo "ERROR: Python environment not found or incomplete: $VENV_DIR" >&2
    echo "Set OZZ_VENV_DIR to the Python 3.11 environment directory." >&2
    exit 1
fi

if ! "$PYTHON" -c 'import sys; sys.exit(0 if sys.version_info[:2] == (3, 11) else 1)'; then
    echo "ERROR: Expected Python 3.11 at $PYTHON." >&2
    exit 1
fi

echo "==> Using $VENV_DIR"
echo "==> Stopping existing screen sessions..."

if screen -list | grep -Eq "\.ozz[[:space:]]"; then
    screen -S ozz -X quit
    echo "    Killed: ozz"
else
    echo "    Not running: ozz"
fi

if screen -list | grep -Eq "\.ozz_api[[:space:]]"; then
    screen -S ozz_api -X quit
    echo "    Killed: ozz_api"
else
    echo "    Not running: ozz_api"
fi

# screen quit can leave the python process bound to the port.
if pgrep -f "[o]zz_api.py" >/dev/null 2>&1; then
    pkill -f "[o]zz_api.py" || true
    echo "    Killed leftover ozz_api.py"
fi
if pgrep -f "streamlit run ozz.py" >/dev/null 2>&1; then
    pkill -f "streamlit run ozz.py" || true
    echo "    Killed leftover streamlit ozz.py"
fi

sleep 3

echo "==> Starting screen sessions..."
mkdir -p "$SCRIPT_DIR/logs"

# Droplet keeps the port in .streamlit/config.toml (8501).
# Locally, Pollen already listens there, so Ozz uses 8502.
STREAMLIT_ARGS=""
if [[ "$(uname -s)" == "Darwin" ]] && lsof -nP -iTCP:8501 -sTCP:LISTEN >/dev/null 2>&1; then
    STREAMLIT_ARGS="--server.port 8502 --browser.serverPort 8502"
    echo "    Port 8501 is in use; ozz will listen on 8502"
fi

screen -dmS ozz bash -c "cd '$SCRIPT_DIR' && '$STREAMLIT' run ozz.py $STREAMLIT_ARGS 2>&1 | tee logs/ozz.log"
echo "    Started: ozz  (streamlit run ozz.py $STREAMLIT_ARGS)"

screen -dmS ozz_api bash -c "cd '$SCRIPT_DIR' && '$PYTHON' ozz_api.py 2>&1 | tee logs/ozz_api.log"
echo "    Started: ozz_api  (python ozz_api.py)"

echo ""
echo "==> Done. Running sessions:"
screen -list || true
