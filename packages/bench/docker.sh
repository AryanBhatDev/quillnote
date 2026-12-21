#!/usr/bin/env bash
# Runs the benchmark for Linux programs inside a container, harness included.
#
#   packages/bench/docker.sh <arm64|x64> <glibc|musl> <results folder> [bench options] --target <file>...
#
# Refuses to start on a busy machine unless --busy-ok or --quick is among the options.
# Target files must be inside the repository, which is mounted read-only at the same path.
# On an Apple Silicon Mac, x64 runs under emulation: that shows a program works, not how fast it is.
set -euo pipefail

if (($# < 4)); then
  sed -n '2,9s/^# \{0,1\}//p' "$0"
  exit 2
fi
arch=$1 libc=$2 out=$3
shift 3
here=$(cd "$(dirname "$0")" && pwd)
repo=$(cd "$here/../.." && pwd)
mkdir -p "$out"
out=$(cd "$out" && pwd)

case $arch in arm64) platform=linux/arm64 ;; x64) platform=linux/amd64 ;; *) echo "Unknown processor: $arch" >&2; exit 2 ;; esac
case $libc in glibc) base=node:24-slim suffix="" ;; musl) base=node:24-alpine suffix=-musl ;; *) echo "Unknown C library: $libc" >&2; exit 2 ;; esac

label="Linux $arch, $libc, in Docker"
if [[ $(uname -m) != "$arch" && ! ($(uname -m) == x86_64 && $arch == x64) && ! ($(uname -m) == aarch64 && $arch == arm64) ]]; then
  label="$label, EMULATED: these times are not evidence of speed"
fi

# Inside, the load average only covers Docker's own machine, so note this one's.
label="$label (load outside the container at the start:$(uptime | sed 's/.*averages*://'))"

if ! (cd "$here" && node_modules/.bin/bun src/load-cli.ts); then
  if [[ " $* " != *" --busy-ok "* && " $* " != *" --quick "* ]]; then
    echo "Too busy to time anything. Wait, or pass --busy-ok to get results marked provisional." >&2
    exit 3
  fi
  label="PROVISIONAL, the machine was busy: $label"
fi
(cd "$here" && node_modules/.bin/bun build --compile --target="bun-linux-$arch$suffix" --no-compile-autoload-dotenv --no-compile-autoload-bunfig \
  src/bench-cli.ts --outfile "$out/harness" >/dev/null)
# The image is only a base with Node for 0.2; building it under its own name leaves local node images alone.
image="quillnote-bench:$arch-$libc"
# Already checked above, where the load covers the whole machine: hence --busy-ok.
printf 'FROM %s\n' "$base" | docker build --quiet --platform "$platform" --tag "$image" - >/dev/null
docker run --rm --init --platform "$platform" --network none --volume "$repo:$repo:ro" --volume "$out:$out" --workdir "$PWD" \
  "$image" "$out/harness" --out "$out" --label "$label" --busy-ok "$@"
