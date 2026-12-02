#!/bin/sh
# Asserts build-adapters.sh is deterministic: running it twice changes nothing.
set -eu

# shellcheck disable=SC1007 # CDPATH= intentionally clears CDPATH before cd, not an assignment typo
ROOT="$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)"
cd "$ROOT"

if [ -n "$(git status --porcelain)" ]; then
  echo "SKIP: working tree is dirty, cannot assert generation cleanliness" >&2
  exit 0
fi

./scripts/build-adapters.sh >/dev/null
if [ -n "$(git status --porcelain)" ]; then
  echo "FAIL: generated tree is stale, run ./scripts/build-adapters.sh and commit" >&2
  git diff --stat >&2
  git status --porcelain >&2
  exit 1
fi

./scripts/build-adapters.sh >/dev/null
if [ -n "$(git status --porcelain)" ]; then
  echo "FAIL: generation is not idempotent, second run produced a diff" >&2
  git diff --stat >&2
  git status --porcelain >&2
  exit 1
fi

node --input-type=module <<'EOF'
import assert from 'node:assert/strict'
import { readFileSync, realpathSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

const reference = realpathSync('plugins/olko-beautiful-evidence/skills/beautiful-evidence/references/evidence-design.md')
const rules = [
  '.github/prompts/beautiful-evidence.prompt.md',
  '.windsurf/rules/beautiful-evidence.md',
  '.kiro/steering/beautiful-evidence.md',
]
for (const rule of rules) {
  const link = readFileSync(rule, 'utf8').match(/\]\(([^)]+\/references\/evidence-design\.md)\)/)
  assert(link, `missing evidence reference link in ${rule}`)
  assert.equal(realpathSync(resolve(dirname(rule), link[1])), reference, rule)
}
EOF

echo "PASS: test-generation-idempotent"
