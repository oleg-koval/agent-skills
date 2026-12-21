---
name: ci-performance
description: >-
  Compare GitHub Actions before and after runs, diagnose CI queue delays, and
  quantify job and step timing changes with runner context. Use when a user asks
  whether CI or deployment got faster, why a check is slow to start, or how a
  cache, test, or runner change affected timings.
metadata:
  version: "1.0.0"
  category: devops
  tags: "github-actions, ci, performance"
---

# CI performance

Measure how long feedback takes and which jobs account for the wait. Use the bundled read-only comparison script to distinguish scheduling delays from execution costs.

## When to activate

- A user asks whether CI or deployment got faster after a change.
- A required check is slow to start or competing with browser tests.
- A cache, test or runner change needs a measured comparison.

## Workflow

### Phase 1 — Select comparable runs

1. Check for an existing project workflow first. Use authenticated GitHub CLI access with Actions read permission.
2. Resolve the requested revisions and use `gh run list -R OWNER/REPO --workflow WORKFLOW --commit SHA` to identify run IDs. If a PR was canceled and has `mergedAt`, obtain its merge SHA with `gh pr view NUMBER -R OWNER/REPO --json mergedAt,mergeCommit` and compare against a prior main push. For an open or closed-unmerged PR, select a completed run from the PR's head SHA with `gh run list -R OWNER/REPO --workflow WORKFLOW --commit HEAD_SHA`; disclose any substitution.
3. Match workflow, trigger, workload, test selection, runner class and cache state where possible. Record gaps. Use separate comparisons for CI and deployment.

### Phase 2 — Compare

From this skill directory run `uv run --no-project --python 3.12 scripts/compare.py OWNER/REPO BEFORE_ID AFTER_ID`. Use the absolute script path when running from a project. The tool reads the latest attempt and all job pages via gh. It only reads GitHub data.

- Queue time runs from job creation to start. Elapsed time from workflow creation includes upstream dependencies. Workflow duration ends at GitHub's updated_at timestamp.
- Total job seconds sum recorded execution intervals, including concurrent jobs. They are an estimate of runner use. Overlap is the intersection of check and e2e execution intervals.
- Negative deltas indicate less time. Zero is measured. A dash means unavailable. Skipped, canceled, unassigned or duplicate-name jobs are excluded. Only successful uniquely named steps are compared. Inspect renamed and failed steps in the source run.
- For multiple comparable runs, report sample sizes and median durations per side. Flag single pairs and different workload or runner mixes. Treat failed runs as diagnostic only.

## Quality checklist

- [ ] Link both runs with their exact SHAs and outcomes.
- [ ] Show the largest measured changes and the effect on developer wait.
- [ ] Separate observed delays from inferred causes. Check dispatcher logs before attributing queue order to Fleet.
- [ ] Keep project data private. Use explicit approval for reruns, workflow edits or external posts.

## Examples

Run `uv run --no-project --python 3.12 scripts/compare.py OWNER/REPO 123 456` with the baseline first. If a test step falls from 126 to 27 seconds, report the 99-second saving alongside the change in required check completion time. A longer queue could absorb that saving.

## Anti-patterns

Avoid counting dependency time as queue time, averaging skipped jobs as zero, or attributing a whole-run improvement to one step.

## Integration

Requires gh and Python 3.12+ via uv. Use Fleet dispatcher evidence for runner assignment questions.
