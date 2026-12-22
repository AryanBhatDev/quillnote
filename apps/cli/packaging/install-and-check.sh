#!/bin/sh
# Installs quillnote@next globally with one package manager, install scripts
# off, and runs every program check on the result. test-install.ts runs this
# on this machine and in containers.
#
#   install-and-check.sh <npm|pnpm|bun> <registry> <check program> <expected package>
#
# Everything goes into a temporary home folder, removed afterwards.
set -eu
manager=$1 registry=$2 check=$3 expected=$4

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
export HOME="$work/home" XDG_CONFIG_HOME="$work/home/.config" XDG_DATA_HOME="$work/data" XDG_CACHE_HOME="$work/cache" XDG_STATE_HOME="$work/state"
mkdir -p "$HOME"
cd "$work"

case $manager in
  npm)
    bin=$work/npm/bin packages=$work/npm
    npm install --global --prefix "$work/npm" --cache "$work/cache" --registry "$registry" --ignore-scripts --no-audit --no-fund --no-update-notifier quillnote@next
    ;;
  pnpm)
    export PNPM_HOME="$work/pnpm"
    bin=$work/pnpm/bin packages=$work
    export PATH="$bin:$PNPM_HOME:$PATH"
    mkdir -p "$bin"
    # pnpm holds back versions younger than a day; everything here is seconds old.
    pnpm add --global --registry "$registry" --ignore-scripts --config.minimum-release-age=0 --store-dir "$work/store" quillnote@next
    # pnpm 10 links programs in PNPM_HOME itself, later versions in its bin folder.
    [ -e "$bin/quill" ] || bin=$PNPM_HOME
    ;;
  bun)
    export BUN_INSTALL="$work/bun"
    bin=$work/bun/bin packages=$work/bun/install/global
    bun add --global --registry "$registry" --ignore-scripts quillnote@next
    ;;
esac

found=$(find "$packages" -type d -name 'quillnote-*' -path '*node_modules/quillnote-*' ! -path '*/.pnpm/*' -exec basename {} \; | sort -u | tr '\n' ' ')
[ "$manager" = pnpm ] && found=$(find "$packages" -name 'quillnote-*' -path '*node_modules/quillnote-*' -exec basename {} \; | sort -u | tr '\n' ' ')
if [ "$found" = "$expected " ]; then
  echo "  ok   installs only $expected"
else
  echo "  FAIL installed: $found"
  exit 1
fi
"$bin/note" --version >/dev/null
echo "  ok   note starts too"
"$check" "$bin/quill"
