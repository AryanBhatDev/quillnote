#!/usr/bin/env bash
# Checks the quillnote npm package (#20) without publishing it: the tarball
# holds only the bundle, README, LICENSE and package.json, and installing it
# globally into a throwaway prefix gives working `quill` and `note` commands.
#
#   scripts/test-pack.sh                     # with the node on PATH
#   NODE=~/.nvm/versions/node/v22.13.0/bin/node scripts/test-pack.sh
set -euo pipefail

cd "$(dirname "$0")/../apps/cli"
NODE="${NODE:-$(command -v node)}"
export PATH="$(dirname "$NODE"):$PATH"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
failures=0

pass() { printf '  ok   %s\n' "$1"; }
fail() { printf '  FAIL %s\n' "$1"; failures=$((failures + 1)); }

echo "tarball (node $(node --version))"
tarball=$(npm pack --silent --pack-destination "$work" | tail -n 1)
files=$(tar -tzf "$work/$tarball" | LC_ALL=C sort | tr '\n' ' ')
expected="package/LICENSE package/README.md package/dist/bin.mjs package/package.json "
if [[ "$files" == "$expected" ]]; then pass "contains only the bundle, README, LICENSE and package.json"; else fail "contents: $files"; fi

echo "global install into a temp prefix"
if npm install --global --silent --no-audit --no-fund --prefix "$work/prefix" "$work/$tarball" >/dev/null 2>&1; then
  pass "installs"
else
  fail "npm install -g failed"
fi

home="$work/home"
mkdir -p "$home/notes"
run() { HOME="$home" XDG_CONFIG_HOME="$home/.config" NO_COLOR=1 "$work/prefix/bin/$@" </dev/null; }

for bin in quill note; do
  if [[ -x "$work/prefix/bin/$bin" ]] && run "$bin" --help | grep -q "quill: notes in your terminal"; then
    pass "$bin --help"
  else
    fail "$bin --help"
  fi
done

if run quill config --dir "$home/notes" >/dev/null && run quill new "Packed note" -t pack >/dev/null && run note list | grep -q "Packed note"; then
  pass "quill new, then note list, share the notes"
else
  fail "new + list"
fi

if run quill migrate --to sqlite 2>&1 | grep -q "✓" && [[ -f "$home/notes/notes.db" ]] && run quill list --json | grep -q '"title": "Packed note"'; then
  pass "SQLite works (node:sqlite) after migrate"
else
  fail "migrate to SQLite"
fi

if run quill list --json 2>&1 | grep -qi "experimental"; then fail "prints an experimental warning"; else pass "no experimental warning"; fi

if ((failures)); then
  echo "$failures check(s) failed"
  exit 1
fi
echo "all checks passed"
