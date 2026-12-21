#!/usr/bin/env bash
# PROTOTYPE, throwaway (#33). The whole measurement: builds everything first, then measures one thing at a time.
#
#   apps/prototype-opentui/final-run.sh [results folder]     # QUICK=1 only checks that every step runs
set -euo pipefail
repo=$(cd "$(dirname "$0")/../.." && pwd)
out=${1:-$repo/packages/bench/results-final}
mkdir -p "$out"
out=$(cd "$out" && pwd)
cd "$repo"
bun=$repo/packages/bench/node_modules/.bin/bun
app=$repo/apps/prototype-opentui
quick=() runs=20
if [[ -n ${QUICK:-} ]]; then quick=(--quick --count 500) runs=3; fi
step() { printf '\n%s  %s  (load%s)\n' "$(date +%H:%M:%S)" "$1" "$(uptime | sed 's/.*averages*://')"; }
failed=()
try() { local name=$1; shift; step "$name"; "$@" || failed+=("$name"); }

step "building"
[[ -d packages/bench/.programs/quill-0.2 ]] || npm install --prefix packages/bench/.programs/quill-0.2 --no-audit --no-fund quillnote@0.2.0
mac=darwin-$(uname -m | sed 's/x86_64/x64/')
(
  cd "$app"
  "$bun" build.ts --target "$mac" --mode plain --mode bytecode --mode jit8 --mode aot
  "$bun" build.ts --target "$mac" --mode bytecode --trim
  "$bun" build.ts --target linux-arm64 --target linux-arm64-musl --target linux-x64 --target linux-x64-musl
  "$bun" targets.ts
) >"$out/build.log" 2>&1
target() { echo "$app/targets/$1.json"; }
old=$repo/packages/bench/targets

try "macOS: 0.2 and the prototype" "$bun" packages/bench/src/bench-cli.ts ${quick[@]+"${quick[@]}"} --out "$out/macos" --label "macOS" \
  --target "$(target "core-$mac-bytecode")" --target "$(target "react-$mac-bytecode")" \
  --target "$(target "core-$mac-aot")" --target "$(target "react-$mac-aot")" \
  --target "$old/quill-0.2-sqlite.json" --target "$old/quill-0.2-json.json"

size=$([[ -n ${QUICK:-} ]] && echo 500 || echo 10000)
db=$out/prototype.db
rm -f "$db"*
"$app/dist/core-$mac-bytecode" import "$out/macos/collections/$size/notes.db" "$db"
variants=()
for view in core react; do for mode in plain bytecode jit8 bytecode-trim aot; do variants+=("$app/dist/$view-$mac-$mode"); done; done
try "startup, by build" bash -c '"$@" | tee "$0"' "$out/startup.txt" "$bun" "$app/startup-lab.ts" "$out/macos/collections/$size/notes.db" "$runs" "${variants[@]}"
try "keys, as the program warms up" bash -c '"$@" | tee "$0"' "$out/keys.txt" "$bun" "$app/keys-lab.ts" "$db" "$app/dist/core-$mac-bytecode" "$app/dist/react-$mac-bytecode"
try "database work alone" bash -c '"$@" | tee "$0"' "$out/search.txt" "$bun" "$app/search-lab.ts" "$db"

native=$(uname -m | sed 's/x86_64/x64/')
for libc in glibc musl; do
  suffix=$([[ $libc == musl ]] && echo -musl || true)
  for arch in arm64 x64; do
    # Emulated runs only show that the program works, so they stay short.
    size=(--count 10000) baseline=(--target "$old/quill-0.2-sqlite.json")
    [[ $arch == "$native" ]] || baseline=()
    [[ $arch == "$native" && -z ${QUICK:-} ]] || size=(--quick --count 500)
    try "Linux $arch $libc" packages/bench/docker.sh "$arch" "$libc" "$out/linux-$arch-$libc" "${size[@]}" \
      --target "$(target "core-linux-$arch$suffix-bytecode")" --target "$(target "react-linux-$arch$suffix-bytecode")" ${baseline[@]+"${baseline[@]}"}
  done
done

step "done"
echo "Reports: $out/*/report.md, $out/*.txt"
if ((${#failed[@]})); then printf 'FAILED: %s\n' "${failed[@]}"; exit 1; fi
