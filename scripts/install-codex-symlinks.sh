#!/bin/sh
set -eu

CODEX_SKILLS_DIR="${CODEX_HOME:-$HOME/.codex}/skills"
# shellcheck disable=SC1007 # CDPATH= intentionally clears CDPATH before cd, not an assignment typo
ROOT="$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)"

case "$#:${1:-}:${2:-}" in
  0::|2:--profile:all) profile=all ;;
  2:--profile:core) profile=core ;;
  *) echo "usage: $0 [--profile core|all]" >&2; exit 2 ;;
esac
mkdir -p "$CODEX_SKILLS_DIR"

cd "$ROOT"
CODEX_SKILLS_DIR="$CODEX_SKILLS_DIR" SKILL_PROFILE="$profile" node --input-type=module <<'EOF'
import { lstatSync, unlinkSync, symlinkSync } from 'node:fs'
import { join } from 'node:path'
import { installSkills } from './scripts/lib/catalog.mjs'

const root = process.cwd()
const codexSkillsDir = process.env.CODEX_SKILLS_DIR

for (const skill of installSkills('codex', process.env.SKILL_PROFILE)) {
  const target = join(root, skill.path)
  const linkPath = join(codexSkillsDir, skill.lookupName || skill.name)
  try {
    if (!lstatSync(linkPath).isSymbolicLink()) {
      throw new Error(`${linkPath} exists and is not a symlink`)
    }
    unlinkSync(linkPath)
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  symlinkSync(target, linkPath, 'dir')
  console.log(`linked ${skill.lookupName || skill.name} -> ${target}`)
}
EOF
