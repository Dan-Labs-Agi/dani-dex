#!/bin/bash
# Prove a Worker route locally, with the real provider keys, without deploying.
#
#   apps/dani-account/scripts/free-pool-local-proof.sh [--fail-first] [--each]
#
# What it does: runs this Worker on a local workerd instance (wrangler dev, local
# mode), applies the migrations to a local D1, inserts a throwaway user and session,
# then posts the exact body the app's loopback proxy posts to POST /v1/free-pool and
# prints what came back: status, latency, the keys of the answer and whether any
# provider name leaked. Nothing here reaches the deployed worker or the remote D1.
#
# Keys come from apps/dani-account/.dev.vars, which .gitignore already covers:
#   FREEA_KEY_1=...   FREEA_KEY_2=...   FREEA_KEY_3=...   FREEA_KEY_4=...   FREEA_KEY_5=...
#   FREE_POOL_ORDER=freeai-1,freeai-2,freeai-3,freeai-4,freeai-5   (optional, as production)
#
#   --each        also try each account on its own, so a pool of five keys can be seen
#                 to be five working providers rather than one and four untested ones
#   --fail-first  replace FREEA_KEY_1 with a key that cannot work and prove the request
#                 still answers from the next account
set -u

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$APP_DIR" || exit 1

WRANGLER="${WRANGLER:-npx --no-install wrangler}"
PORT="${PORT:-8799}"
BODY='{"messages":[{"role":"user","content":"Reply with the single word: ready"}],"model":"dani-auto"}'
VARS="$APP_DIR/.dev.vars"
TOKEN_FILE="$(mktemp)"
trap 'rm -f "$TOKEN_FILE"; stop_worker' EXIT

EACH=0
FAIL_FIRST=0
for arg in "$@"; do
  case "$arg" in
    --each) EACH=1 ;;
    --fail-first) FAIL_FIRST=1 ;;
    *) echo "unknown argument: $arg"; exit 2 ;;
  esac
done

if [ ! -f "$VARS" ]; then
  echo "no $VARS: write the five FREEA_KEY_n lines there first (the file is gitignored)."
  exit 1
fi

WORKER_PID=""
stop_worker() {
  [ -n "$WORKER_PID" ] && kill "$WORKER_PID" 2>/dev/null
  pkill -9 -f "workerd.*--port $PORT" 2>/dev/null
  return 0
}

echo "applying migrations to the local D1"
$WRANGLER d1 migrations apply dani-account --local > /dev/null 2>&1 || {
  echo "migrations failed; run the command by hand to see why"
  exit 1
}

echo "seeding a throwaway session"
SESSION="$(node -e 'process.stdout.write(require("crypto").randomBytes(24).toString("hex"))')"
printf '%s' "$SESSION" > "$TOKEN_FILE"
HASH="$(node -e 'process.stdout.write(require("crypto").createHash("sha256").update(process.argv[1]).digest("base64url"))' "$SESSION")"
NOW="$(date +%s)"
$WRANGLER d1 execute dani-account --local --command \
  "INSERT OR REPLACE INTO users(id,google_sub,email,name,created_at) VALUES('local-proof','local-proof','proof@local.test','Proof',$NOW);
   INSERT OR REPLACE INTO sessions(token_hash,user_id,created_at,expires_at) VALUES('$HASH','local-proof',$NOW,$((NOW + 3600)));" \
  > /dev/null 2>&1 || { echo "could not seed the session"; exit 1; }

echo "starting workerd on port $PORT"
$WRANGLER dev --port "$PORT" --log-level warn > /tmp/free-pool-proof-$PORT.log 2>&1 &
WORKER_PID=$!
READY=0
for _ in $(seq 1 60); do
  if curl -s -o /dev/null -m 2 -X POST "http://127.0.0.1:$PORT/v1/free-pool" -H 'content-type: application/json' -d '{}'; then
    READY=1
    break
  fi
  sleep 0.4
done
if [ "$READY" != "1" ]; then
  echo "worker did not start; last lines of /tmp/free-pool-proof-$PORT.log:"
  tail -8 "/tmp/free-pool-proof-$PORT.log"
  exit 1
fi

probe() {
  local label="$1"
  local noauth out meta body text model keys vendor
  noauth="$(curl -s -o /dev/null -m 10 -w '%{http_code}' -X POST "http://127.0.0.1:$PORT/v1/free-pool" -H 'content-type: application/json' -d "$BODY")"
  out="$(curl -s -m 60 -w '\n%{http_code} %{time_total}' -X POST "http://127.0.0.1:$PORT/v1/free-pool" \
    -H 'content-type: application/json' -H "authorization: Bearer $(cat "$TOKEN_FILE")" -d "$BODY")"
  meta="$(echo "$out" | tail -1)"
  body="$(echo "$out" | sed '$d')"
  text="$(echo "$body" | jq -r '.text // "-"' 2>/dev/null | tr '\n' ' ' | cut -c1-40)"
  model="$(echo "$body" | jq -r '.model // "-"' 2>/dev/null)"
  keys="$(echo "$body" | jq -r 'keys|join(",")' 2>/dev/null)"
  vendor="$(echo "$body" | grep -Eic 'freeai|kilo|nvidia|openrouter|muse-|fp_|"provider"' || true)"
  printf '%-28s no-auth=%s answer=[%s] model=%s keys=%s vendor-strings=%s text=%s\n' \
    "$label" "$noauth" "$meta" "$model" "$keys" "$vendor" "$text"
}

probe "configured order"

if [ "$EACH" = "1" ]; then
  for account in 1 2 3 4 5; do
    echo "--- one account only: $account (restart with FREE_POOL_ORDER=freeai-$account)"
    stop_worker
    cp "$VARS" "$VARS.proof"
    { cat "$VARS.proof"; printf 'FREE_POOL_ORDER=freeai-%s\n' "$account"; } > "$VARS"
    $WRANGLER dev --port "$PORT" --log-level warn > "/tmp/free-pool-proof-$PORT.log" 2>&1 &
    WORKER_PID=$!
    for _ in $(seq 1 60); do
      curl -s -o /dev/null -m 2 -X POST "http://127.0.0.1:$PORT/v1/free-pool" -H 'content-type: application/json' -d '{}' && break
      sleep 0.4
    done
    probe "account $account alone"
    mv "$VARS.proof" "$VARS"
  done
fi

if [ "$FAIL_FIRST" = "1" ]; then
  echo "--- first account forced to fail"
  stop_worker
  cp "$VARS" "$VARS.proof"
  sed -e 's|^FREEA_KEY_1=.*|FREEA_KEY_1=sk-forced-to-fail|' "$VARS.proof" > "$VARS"
  $WRANGLER dev --port "$PORT" --log-level warn > "/tmp/free-pool-proof-$PORT.log" 2>&1 &
  WORKER_PID=$!
  for _ in $(seq 1 60); do
    curl -s -o /dev/null -m 2 -X POST "http://127.0.0.1:$PORT/v1/free-pool" -H 'content-type: application/json' -d '{}' && break
    sleep 0.4
  done
  probe "account 1 forced to fail"
  mv "$VARS.proof" "$VARS"
fi

stop_worker
echo "removing the throwaway session"
$WRANGLER d1 execute dani-account --local --command \
  "DELETE FROM sessions WHERE user_id='local-proof'; DELETE FROM users WHERE id='local-proof';" > /dev/null 2>&1
echo "done. local D1 keeps no proof user; nothing was deployed."
