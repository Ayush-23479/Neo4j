#!/usr/bin/env bash
# Task 19: seed, benchmark, start the demo, wait for /health, print what a judge needs.
# Run it with: make demo        (DEMO_SKIP_DOCKER=1 skips the Docker steps)
set -euo pipefail
cd "$(dirname "$0")/.."

PY="${PY:-backend/.venv/bin/python}"
SKIP_DOCKER="${DEMO_SKIP_DOCKER:-0}"
URL="http://localhost:3000"

if [ ! -f .env ]; then
  cp .env.example .env
  echo "Created .env from .env.example"
fi
env_value() { grep -E "^$1=" .env | head -1 | cut -d= -f2- | tr -d "\r" || true; }
now() { "$PY" -c 'import time; print(time.time())'; }

echo "1/5 Stopping any running copy (Relate allows one process per file)"
if [ "$SKIP_DOCKER" != 1 ]; then docker compose down >/dev/null 2>&1 || true; fi

echo "2/5 Seeding the synthetic data into a fresh Relate file"
t0=$(now)
"$PY" generator/generate.py
"$PY" generator/loader.py
t1=$(now)
"$PY" -c "print(f'Seed step: {$t1 - $t0:.1f} s (generate + load + matching + roll-ups)')"
test -s data/graph.rl || { echo "FAILED: data/graph.rl was not created"; exit 1; }

echo "3/5 Benchmark: the three-hop walk (run before the backend takes the file)"
"$PY" backend/app/screening/bench.py

if [ "$SKIP_DOCKER" != 1 ]; then
  echo "4/5 Starting Docker Compose"
  docker compose up --build -d
  echo "    waiting for $URL/api/health (up to 120 s)"
  ok=0
  for _ in $(seq 1 60); do
    if curl -fsS "$URL/api/health" >/dev/null 2>&1; then ok=1; break; fi
    sleep 2
  done
  if [ "$ok" != 1 ]; then
    echo "FAILED: /health did not answer. Logs:"
    docker compose logs --tail 40 backend
    exit 1
  fi
  echo "    health: $(curl -fsS "$URL/api/health")"
else
  echo "4/5 Docker skipped (DEMO_SKIP_DOCKER=1)"
fi

analyst_pw="$(env_value ANALYST_PASSWORD)"
admin_pw="$(env_value ADMIN_PASSWORD)"
demo_mode="$(env_value DEMO_MODE)"
if [ -z "$analyst_pw" ] && [ "$demo_mode" = local ]; then analyst_pw="analyst-demo"; fi
if [ -z "$admin_pw" ] && [ "$demo_mode" = local ]; then admin_pw="admin-demo"; fi

echo "5/5 Ready. All data is synthetic. PayPal is sandbox only."
echo
echo "  App:     $URL"
echo "  Health:  $URL/api/health"
echo
echo "  Demo logins (from .env; in local mode the documented synthetic demo passwords):"
echo "    analyst / ${analyst_pw:-<set ANALYST_PASSWORD in .env>}   (can release and reject)"
echo "    admin   / ${admin_pw:-<set ADMIN_PASSWORD in .env>}   (read only)"
echo
echo "  Demo payments (paste into the search box):"
"$PY" - <<'PYEOF'
import json
cases = {c["caseId"]: c for c in json.load(open("data/seed/expected.json"))["cases"]}
for name in ("FALSE_ALARM", "HIDDEN_ADDRESS", "STUCK"):
    print(f"    {name:<15} {cases[name]['paymentUetr']}")
PYEOF