#!/usr/bin/env bash
# PROTOTYPE, throwaway (#33). The whole measurement: builds everything first, then times one thing after another.
#
#   apps/prototype-opentui/final-run.sh [--busy-ok] [results folder]     # QUICK=1 only checks that every step runs
#
# Refuses to start on a busy machine. --busy-ok overrides that, and the reports are then marked provisional.
set -euo pipefail
repo=$(cd "$(dirname "$0")/../.." && pwd)
busy=()
if [[ ${1:-} == --busy-ok ]]; then busy=(--busy-ok); shift; fi
[[ -n ${QUICK:-} ]] && busy=(--busy-ok)
out=${1:-$repo/packages/bench/results-final}
bun=$repo/packages/bench/node_modules/.bin/bun
app=$repo/apps/prototype-opentui
if ! "$bun" "$repo/packages/bench/src/load-cli.ts" && ((${#busy[@]} == 0)); then
  echo "Not started: the machine is too busy to time anything. Wait, or pass --busy-ok to get provisional results." >&2
  exit 3
fi
mkdir -p "$out"
out=$(cd "$out" && pwd)
cd "$repo"
quick=() small=() runs=20 count=10000
if [[ -n ${QUICK:-} ]]; then quick=(--quick --count 500) small=(--quick) runs=3 count=500; fi
started=$SECONDS
step() { printf '\n%s  %s  (load%s)\n' "$(date +%H:%M:%S)" "$1" "$(uptime | sed 's/.*averages*://')"; }
failed=()
try() { local name=$1; shift; step "$name"; "$@" || failed+=("$name"); }

step "building (not timed, so in parallel)"
[[ -d packages/bench/.programs/quill-0.2 ]] || npm install --prefix packages/bench/.programs/quill-0.2 --no-audit --no-fund quillnote@0.2.0
mac=darwin-$(uname -m | sed 's/x86_64/x64/')
build() { (cd "$app" && "$bun" build.ts "$@") >>"$out/build.log" 2>&1; }
: >"$out/build.log"
builds=()
build --target "$mac" --mode plain --mode bytecode --mode jit8 & builds+=($!)
build --target "$mac" --mode aot & builds+=($!)
build --target "$mac" --mode bytecode --trim & builds+=($!)
for target in linux-arm64 linux-arm64-musl linux-x64 linux-x64-musl; do build --target "$target" & builds+=($!); done
for id in "${builds[@]}"; do wait "$id" || { echo "A build failed; see $out/build.log" >&2; exit 1; }; done
"$bun" "$app/targets.ts" >/dev/null
target() { echo "$app/targets/$1.json"; }
old=$repo/packages/bench/targets

# The builds raised the load. Give it time to fall; if it doesn't, carry on and let the reports say so.
if ((${#busy[@]} == 0)); then
  step "waiting for the load to settle"
  "$bun" packages/bench/src/load-cli.ts --wait 300 || true
fi

bench() { "$bun" packages/bench/src/bench-cli.ts --busy-ok "$@"; }
try "macOS: the prototype" bench ${quick[@]+"${quick[@]}"} --out "$out/macos" --label "macOS" \
  --target "$(target "core-$mac-bytecode")" --target "$(target "react-$mac-bytecode")" \
  --target "$(target "core-$mac-aot")" --target "$(target "react-$mac-aot")"

db=$out/prototype.db
rm -f "$db"*
notes=$out/macos/collections/$count/notes.db
"$app/dist/core-$mac-bytecode" import "$notes" "$db"
variants=()
for view in core react; do for mode in plain bytecode jit8 bytecode-trim aot; do variants+=("$app/dist/$view-$mac-$mode"); done; done
try "startup, by build" bash -c '"$@" | tee "$0"' "$out/startup.txt" "$bun" "$app/startup-lab.ts" "$notes" "$runs" "${variants[@]}"
try "keys, as the program warms up" bash -c '"$@" | tee "$0"' "$out/keys.txt" "$bun" "$app/keys-lab.ts" "$db" "$app/dist/core-$mac-aot" "$app/dist/react-$mac-aot"
try "database work alone" bash -c '"$@" | tee "$0"' "$out/search.txt" "$bun" "$app/search-lab.ts" "$db"

native=$(uname -m | sed 's/x86_64/x64/')
linux() {
  local arch=$1 libc=$2 suffix=""
  shift 2
  [[ $libc == musl ]] && suffix=-musl
  packages/bench/docker.sh "$arch" "$libc" "$out/linux-$arch-$libc" --busy-ok "$@" \
    --target "$(target "core-linux-$arch$suffix-bytecode")" --target "$(target "react-linux-$arch$suffix-bytecode")"
}
for libc in glibc musl; do try "Linux $native $libc" linux "$native" "$libc" ${small[@]+"${small[@]}"} --count "$count"; done

# 0.2 is slow enough to need several minutes, so it comes last. JSON and Linux only at the size the limits apply to.
try "macOS: 0.2 with SQLite" bench ${quick[@]+"${quick[@]}"} --out "$out/macos-0.2-sqlite" --label "macOS, 0.2 baseline" --target "$old/quill-0.2-sqlite.json"
try "macOS: 0.2 with JSON" bench ${small[@]+"${small[@]}"} --count "$count" --out "$out/macos-0.2-json" --label "macOS, 0.2 baseline" --target "$old/quill-0.2-json.json"

# The other processor is emulated: this shows that the programs work, not how fast they are, so it can run in parallel.
other=$([[ $native == arm64 ]] && echo x64 || echo arm64)
step "Linux $other, emulated (not timing evidence, so in parallel)"
checks=()
for libc in glibc musl; do linux "$other" "$libc" --quick --count 500 >"$out/linux-$other-$libc.log" 2>&1 & checks+=($!); done
for id in "${checks[@]}"; do wait "$id" || failed+=("Linux $other; see $out/linux-$other-*.log"); done

step "done in $(((SECONDS - started) / 60)) minutes"
echo "Reports: $out/*/report.md and $out/*.txt"
if ((${#failed[@]})); then printf 'FAILED: %s\n' "${failed[@]}"; exit 1; fi
