#!/bin/sh
set -eu
ROOT="$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)"
cd "$ROOT"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export CODEX_HOME="$tmp/codex" HERMES_HOME="$tmp/hermes"
for adapter in codex hermes; do
  script="./scripts/install-$adapter-symlinks.sh"
  if "$script" --profile typo; then exit 1; fi
  "$script" --profile core
  case "$adapter" in codex) dir=$CODEX_HOME ;; hermes) dir=$HERMES_HOME ;; esac
  test "$(find "$dir" -type l | wc -l | tr -d ' ')" = 5
  test -n "$(find "$dir" -type l -name '*wrap-up')"
  test -z "$(find "$dir" -type l -name '*prompt-rewrite-eval')"
  "$script" --profile all
  test -n "$(find "$dir" -type l -name '*prompt-rewrite-eval')"
done
if ./scripts/install-hermes-symlinks.sh --profile core; then exit 1; fi
./scripts/install-hermes-symlinks.sh --profile core --prune
test "$(find "$HERMES_HOME" -type l | wc -l | tr -d ' ')" = 5
