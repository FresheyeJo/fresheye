#!/usr/bin/env bash
# LOCAL TESTS for the Worker. Run from anywhere:  bash tools/test-local.sh
# 1. writes .dev.vars with local test values (never used on the real website)
# 2. runs the quick unit checks
# 3. starts a local server on 127.0.0.1:8787 (this computer only) with a brand-new, empty
#    temporary database and photo storage
# 4. runs the end-to-end test, then stops the server and deletes the temporary data
set -euo pipefail
cd "$(dirname "$0")/.."

PORT="${PORT:-8787}"
if lsof -nP -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; then
  echo "Something is already using port $PORT. Stop it first (or run: PORT=8788 bash tools/test-local.sh)."
  exit 2
fi

node tools/make-test-token.mjs --dev-vars >/dev/null
node tools/test-unit.mjs

STATE="$(mktemp -d "${TMPDIR:-/tmp}/fresheye-test.XXXXXX")"
LOG="$STATE/wrangler.log"
export WRANGLER_HIDE_BANNER=true
npx wrangler dev --local --ip 127.0.0.1 --port "$PORT" --persist-to "$STATE/state" \
  --show-interactive-dev-session=false >"$LOG" 2>&1 &
SERVER_PID=$!

cleanup() {
  kill -TERM "$SERVER_PID" 2>/dev/null || true
  wait "$SERVER_PID" 2>/dev/null || true
  # Only ever delete our own temporary folder.
  case "$STATE" in
    */fresheye-test.*) [ -d "$STATE" ] && rm -rf -- "$STATE" ;;
  esac
}
trap cleanup EXIT

# Wait (up to 60 s) for the server to answer.
for _ in $(seq 1 60); do
  if curl -fsS "http://127.0.0.1:$PORT/robots.txt" >/dev/null 2>&1; then break; fi
  if ! kill -0 "$SERVER_PID" 2>/dev/null; then echo "The local server stopped:"; cat "$LOG"; exit 1; fi
  sleep 1
done

# Safety check: the server must only listen on this computer (127.0.0.1).
if lsof -nP -iTCP:"$PORT" -sTCP:LISTEN | awk 'NR>1 {print $9}' | grep -v '^127\.0\.0\.1:' >/dev/null; then
  echo "The local server is listening beyond 127.0.0.1. Stopping."
  exit 1
fi

status=0
BASE="http://127.0.0.1:$PORT" node tools/test-api.mjs || status=$?
if [ "$status" -ne 0 ]; then
  echo "--- last lines of the local server log ---"
  tail -n 40 "$LOG"
fi
exit "$status"
