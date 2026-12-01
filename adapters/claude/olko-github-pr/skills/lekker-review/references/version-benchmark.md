# Version benchmark: which release made bug detection worse?

Replays each release's own `workflow.js` over a fixed corpus of known-bug cases and compares
recall between releases. Scripts: `bench-corpus.mjs` (format), `bench-materialize.mjs`,
`bench-plan.mjs`, `bench-compare.mjs`, `bench-bisect.mjs`, all under `${SKILL_ROOT}/scripts/`.
The corpus lives outside the repo and is never committed.

## Plan

```
node "${SKILL_ROOT}/scripts/bench-plan.mjs" --arms v1.63.0,v1.67.0 --corpus <corpus.json> \
  --repeats 3 --depth medium --seed 1 --out <dir>
```

Writes `<dir>/plan.json` and prints the run count (arms x cases x repeats). The first arm is the
baseline. Each successful plan stages pinned workflows, prompts, case snapshots and per-run inputs
in its own directory under `<dir>`. Planning needs disk space for one repository copy per
medium or deep row. The planner atomically publishes `<dir>/plan.json`; older
plans' result paths remain separate. The plan records its execution directory as `cwd` and
comparison reads the staged corpus. Keep the plan directory until comparison is complete.

To exercise the four-reviewer Medium variant, pass `--lean-medium-arm <candidate-ref>`
and pin that arm to a ref containing the variant. The planner sets `leanMedium: true`
only on that arm's rows. Record the reviewer count to confirm the activation.
Direct Workflow replay tests finding recall. It does not measure whole-review cost.

For a separate Medium or Deep experiment, pass `--file-verifier-arm <candidate-ref>`
and pin it to a ref with per-file verification. The planner enables `fileVerifiers`
only for that arm. Its workflow groups Important findings by file and keeps one
verifier per Critical. Scan keeps its current verification path.

For a separate Deep experiment, pass `--ranked-critic-arm <candidate-ref>` and
pin it to a ref with ranked critic angles. The planner enables `rankedCritic`
only for that arm. Its workflow asks the critic to rank distinct hypotheses and
re-examines up to three in that order.

To benchmark the AUTO-DEPTH change, run the full skill with automatic depth
on both arms and add `--risk-depth-candidate` only to the candidate invocation.
Use the same pinned diff and risk inputs in both arms. Check the recorded
depth decision, including large ordinary diffs, migration or SQL diffs, and
paths flagged by the risk classifier. The fixed-depth Workflow replay below
does not exercise AUTO-DEPTH.

## Executor procedure (one session)

1. Start the Workflow session in `plan.cwd` so the staged scripts are inside its working
   directory. The planner has already prepared each row's inputs. `cases[].materialize` can
   rebuild a standalone case from the snapshot for inspection.
2. For each row in `plan.json` order, make ONE Workflow tool call with `scriptPath=row.scriptPath`
   and `args=row.args`. Scan rows pass a null worktree path. Medium and deep rows have separate
   repositories and report which test runners are usable there. Save the returned object as JSON
   to `row.resultPath` (create the directories). Do not edit, filter or retry-until-good a result.
3. Run `node "${SKILL_ROOT}/scripts/bench-compare.mjs" --plan <dir>/plan.json [--small-files]
   [--window N] [--json]`. It prints per-arm recall, a paired per-case table, a sign test and a
   verdict (`worse`, `better`, or `not distinguishable at N repeats`). Exit 1 means some planned
   runs have no result; finish them, a missing run is never a zero.

## Safety rules

- Never run `claude -p` with permissions bypassed. Use the Workflow tool in a normal session.
- No fix mode. Runs never push, post to GitHub, or touch the network for output.
- At most 2 Workflow runs at a time.
- State the run count and get an explicit go before the main run. Do not start it on your own.
- Case clones have no remote. If a run tries to write outside `<dir>`, stop.

## Smoke step (before the main run)

Plan 2 cases x 2 arms x 1 repeat at `--depth scan` (4 runs, for example `v1.63.0` and `v1.67.0`).
It confirms the old release accepts the args and returns `findings`. Fix the plan or args until
all 4 results parse; then ask for the go on the main run (for example 16 cases x 2 arms x 3
repeats at `medium` is 96 runs).

## Bisect

1. If the newer arm is `worse`, list candidate releases:
   `node "${SKILL_ROOT}/scripts/bench-bisect.mjs" --list` (tags that touch the skill path, oldest
   first; the first tag has no predecessor and is not listed).
2. Ask for the next ref: `node "${SKILL_ROOT}/scripts/bench-bisect.mjs" --tags <list> --good <ref>
   --bad <ref> [--verdicts <ref>=good,<ref>=bad]`. It prints `{"next": ref}`, `{"culprit": ref}`
   or an error (exit 1) for inconsistent verdicts.
3. Plan that ref against the baseline on the flipped cases only (a corpus file holding just those), run, compare, record the
   verdict, repeat step 2 until it prints a culprit. This identifies the first bad release only
   under the assumption of one regression followed by consistently bad releases. If a midpoint is
   inconclusive, gather more evidence and retry; if it remains indistinguishable, stop and report
   the culprit as inconclusive instead of forcing a verdict.

## Control: the old version today

Re-run the old release next to the new one. A low baseline recall limits how much regression this
corpus can detect; it does not establish the cause or rule out a regression. Compare both arms in
the same session, and treat a significant drop in the newer arm as a possible regression even when
the baseline recall is low.

## Not covered

The replay runs `workflow.js` only. It does not exercise:

- `SKILL.md` synthesis prose, for example moving findings to Pre-existing or the final merge of
  agent output. A full-skill run (`--no-fix`, explicit depth) launched by a human is needed.
- Post-workflow node scripts: `apply-review-rules.mjs` and `validate-lines.mjs`.
- Adjudicated scoring (`--defects`). Hits are location-only (same file, within the window), so
  read recall as an upper bound.
- Any model or alias change between runs on different days. Plan both arms in one session.
