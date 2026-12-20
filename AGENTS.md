# Agent instructions

## Shared team workflows

Read [.agents/shared/olko/roles/olko-team.md](.agents/shared/olko/roles/olko-team.md)
for role routing and the linked delivery, review, and Charter pipelines. Apply
those workflows subject to this repository's instructions below. Charter
checks and PR artifacts are configured in [`.charter/checks.toml`](.charter/checks.toml).

## Catalog changes

- Edit metadata in [catalog/skills.json](catalog/skills.json) and skill content in
  `plugins/olko-<plugin>/skills/<skill>/SKILL.md`. Follow [CLAUDE.md](CLAUDE.md)
  for naming, registration and generated file rules.
- Use Node.js 22 or newer and `npm ci`. After catalog or skill edits, run
  `npm run build` and `npm test`. Inspect and commit regenerated adapters
  and manifests with the source. Never edit generated output directly.

## Review findings

Verify each finding against the code. In a read-only review, report verified
defects with evidence and leave the files unchanged.

Otherwise, fix valid issues directly, add focused tests as needed and re-read
the diff. Open new comments only for ambiguity, decisions or unverifiable
findings. Reply to existing threads with evidence and resolve verified fixes.
