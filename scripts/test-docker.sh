#!/usr/bin/env bash
# Checks the web app's Docker image: the build context is clean, the
# image builds from the repo root, serves the site on port 3000, runs as a
# non-root user, and holds only the standalone output, static assets and public/.
#
#   scripts/test-docker.sh            # build and check quillnote-web:test
#   IMAGE=my/tag scripts/test-docker.sh
set -euo pipefail

cd "$(dirname "$0")/.."
IMAGE="${IMAGE:-quillnote-web:test}"
PORT="${PORT:-3999}"
NAME="quillnote-web-test-$$"
failures=0

pass() { printf '  ok   %s\n' "$1"; }
fail() { printf '  FAIL %s\n' "$1"; failures=$((failures + 1)); }
cleanup() { docker rm -f "$NAME" >/dev/null 2>&1 || true; }
trap cleanup EXIT

echo "build context (.dockerignore)"
ctx_image="$IMAGE-context"
if printf 'FROM busybox\nCOPY . /ctx\n' | docker build -q -t "$ctx_image" -f - . >/dev/null 2>&1; then
  context=$(docker run --rm "$ctx_image" find /ctx)
  docker rmi -f "$ctx_image" >/dev/null 2>&1 || true
else
  fail "could not inspect build context"; context=""
fi
for junk in node_modules .next .next-server .exports .turbo .git test-results playwright-report; do
  if grep -qE "/${junk//./\\.}(/|$)" <<<"$context"; then
    fail "context contains $junk"
  else
    pass "context excludes $junk"
  fi
done

echo "image build"
if docker build -t "$IMAGE" . >/tmp/quillnote-docker-build.log 2>&1; then
  pass "docker build from the repo root"
else
  fail "docker build (see /tmp/quillnote-docker-build.log)"
  echo "$failures failure(s)"; exit 1
fi

echo "runtime"
user=$(docker image inspect -f '{{.Config.User}}' "$IMAGE")
docker run -d --name "$NAME" -p "$PORT:3000" "$IMAGE" >/dev/null
uid=$(docker exec "$NAME" id -u)
if [[ -n "$user" && "$user" != "root" && "$user" != "0" && "$uid" != "0" ]]; then
  pass "runs as non-root (USER=$user, uid=$uid)"
else
  fail "runs as root (USER='$user', uid=$uid)"
fi

body=""
for _ in $(seq 1 30); do
  body=$(curl -fsS "http://localhost:$PORT/" 2>/dev/null) && break
  sleep 1
done
if grep -q '<h1' <<<"$body"; then pass "serves the home page on container port 3000"; else fail "home page not served"; docker logs "$NAME" | tail -20; fi

css=$(grep -oE '/_next/static/[^"]+\.css' <<<"$body" | head -1 || true)
if [[ -n "$css" ]] && curl -fsS -o /dev/null "http://localhost:$PORT$css"; then
  pass "serves static assets ($css)"
else
  fail "static assets not served"
fi

# Files under apps/web/public (e.g. the Rive hero scene) are served from /.
riv_bytes=$(curl -fsS "http://localhost:$PORT/cli.riv" 2>/dev/null | wc -c | tr -d ' ' || true)
if [[ "$riv_bytes" == "$(wc -c < apps/web/public/cli.riv | tr -d ' ')" ]]; then
  pass "serves public assets (/cli.riv, $riv_bytes bytes)"
else
  fail "public asset /cli.riv not served (got ${riv_bytes:-0} bytes)"
fi

# The Rive runtime's wasm is copied into public/ at build time (gitignored), so check the image has it.
wasm_bytes=$(curl -fsS "http://localhost:$PORT/rive.wasm" 2>/dev/null | wc -c | tr -d ' ' || true)
if [[ "${wasm_bytes:-0}" -gt 1000000 ]]; then
  pass "serves the Rive runtime wasm (/rive.wasm, $wasm_bytes bytes)"
else
  fail "Rive runtime wasm /rive.wasm not served (got ${wasm_bytes:-0} bytes)"
fi

echo "contents"
files=$(docker exec "$NAME" find /app -path /app/node_modules -prune -o -print)
# Next may trace files the server reads at runtime (e.g. src/app/globals.css
# for colour tokens); source code itself must not ship.
for unwanted in '\.tsx?$' '\.test\.' '/node_modules/\.bin' '/\.next(-server)?/cache' '/apps/cli' '/e2e/' '/tests/' 'playwright' 'pnpm-lock' '\.turbo'; do
  if grep -qE "$unwanted" <<<"$files"; then
    fail "image contains $unwanted: $(grep -E "$unwanted" <<<"$files" | head -3 | tr '\n' ' ')"
  else
    pass "image has no $unwanted"
  fi
done
if docker exec "$NAME" test -f /app/apps/web/server.js; then pass "standalone server.js present"; else fail "no standalone server.js"; fi
if docker exec "$NAME" sh -c 'command -v pnpm || command -v corepack && corepack --version' >/dev/null 2>&1; then
  fail "image ships pnpm/corepack tooling"
else
  pass "no package-manager tooling beyond node"
fi
deps=$(docker exec "$NAME" sh -c 'ls /app/node_modules/.pnpm 2>/dev/null || ls /app/node_modules')
# pnpm dirs are name@version[_peers]; match the package name only.
if grep -qE '^(vitest|@vitest\+|@playwright\+|playwright|typescript|tailwindcss|@tailwindcss\+|turbo|@axe-core\+|postcss)' <<<"$deps"; then
  fail "dev dependencies in node_modules: $deps"
else
  pass "no dev dependencies in node_modules"
fi
size=$(docker image inspect -f '{{.Size}}' "$IMAGE")
if (( size < 300 * 1024 * 1024 )); then pass "image size $((size / 1024 / 1024)) MB < 300 MB"; else fail "image size $((size / 1024 / 1024)) MB"; fi

echo
if (( failures )); then echo "$failures failure(s)"; exit 1; fi
echo "all checks passed"
