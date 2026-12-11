#!/usr/bin/env bash
# Task 19: clone the repo into a temp folder, set it up from .env.example, run `make demo`,
# and fail if the seed or /health fails. Only committed files are used.
#
#   bash scripts/fresh_clone_check.sh                 # checks the repo you are in
#   bash scripts/fresh_clone_check.sh <git-url>       # checks a remote, for example GitHub
#
# Stop any running copy first: the demo uses port 3000.
# DEMO_SKIP_DOCKER=1 skips the Docker steps (seed and benchmark only).
set -euo pipefail

SRC="${1:-$(git rev-parse --show-toplevel)}"
TMP="$(mktemp -d)"
LOG="$TMP/demo.log"

cleanup() {
  if [ "${DEMO_SKIP_DOCKER:-0}" != 1 ] && [ -d "$TMP/repo" ]; then
    (cd "$TMP/repo" && docker compose down >/dev/null 2>&1) || true
  fi
  rm -rf "$TMP"
}
trap cleanup EXIT

echo "Cloning $SRC into a temporary folder"
git clone --quiet "$SRC" "$TMP/repo"
cd "$TMP/repo"

if [ -f data/graph.rl ]; then
  echo "OK: the Relate store data/graph.rl is committed"
else
  echo "WARNING: data/graph.rl is not committed (the demo will seed it, but the submission needs it)"
fi

cp .env.example .env
echo "Copied .env.example to .env"

if ! make demo 2>&1 | tee "$LOG"; then
  echo "FAILED: make demo failed in the fresh clone"
  exit 1
fi

grep -q "^Seed step:" "$LOG" || { echo "FAILED: the seed step did not finish"; exit 1; }
if [ "${DEMO_SKIP_DOCKER:-0}" != 1 ]; then
  curl -fsS http://localhost:3000/api/health >/dev/null || { echo "FAILED: /health"; exit 1; }
fi

echo
grep "^Seed step:" "$LOG"
echo "PASS: a fresh clone seeds and runs"