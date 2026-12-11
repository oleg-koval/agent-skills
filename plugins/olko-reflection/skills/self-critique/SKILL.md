---
name: self-critique
description: Adversarially critique the text about to leave the session (or your last answer): a fresh critic agent re-verifies your claims against live sources and hunts for what you missed, you revise, report the open problems that matter, and turn each caught error into a durable rule with a fire counter.
license: MIT
compatibility: Codex, Claude Code, Cursor, and other Agent Skills compatible tools.
metadata:
  author: Oleg Koval
  tags:
    - critical-thinking
    - self-review
    - verification
    - adversarial
    - agents
    - quality
---

# Self-critique

Run an adversarial review of **the text you are about to send** and report the problems that are
still open.

## Overview

A confident answer is not a verified one. A fresh critic agent re-checks your claims against live
sources and hunts for the related issue or pattern you missed. You revise, report honestly
including where you were wrong, and convert what the critic caught into a rule that survives the
session. The headline is how many load-bearing problems are still open.

## When to Use

- The user asks you to criticize, challenge, stress-test, red-team, or "poke holes in" your answer.
- The user accepts a "critical-thinking review" offer.
- You are about to send a substantial analysis, recommendation, draft or report and the user will
  act on it.

Do not use for trivial one-shot replies or simple chat.

Setup notes (state dir, Cursor install, the optional Stop-hook nudge): `references/setup.md`.
Findings shape, open rule and stop rule: `references/findings.md`.

## Procedure

1. **Pick and snapshot the target.** The target is the text about to leave the session: a chat or
   Slack draft, PR body, ticket comment, report, or the answer the user will act on. Only if there
   is none, use your last substantial answer. Save it verbatim with the task text, and create the
   run folder (outside the repo, one per run):

   ```bash
   RUN=$(node <skill>/scripts/run-store.mjs new --cwd "$PWD")
   ```

   Save the text as `$RUN/target-v1.md`. **Before every round**, check whether the target was
   superseded (a newer user decision, source facts, or user-supplied draft). If so, end this target's
   run and create a fresh run folder for that current user-supplied text, saved as `target-v1.md`.
   Never compare rounds for a superseded user target with rounds for the current user target or
   include them together in `status`; agent-authored revisions within the same task remain in this run.

   Write your claim list with a real receipt against each claim: a quoted field, a `file:line`
   whose body you opened, a command and its output. Give each author claim a stable ID for the run.
   A claim you cannot receipt is already a finding: mark it `unverifiable` yourself. A grep hit, a
   file name or an endpoint string is not a receipt for what code does. For a claim backed by a
   log or telemetry query (Axiom, Datadog, BigQuery and the like), the receipt is the exact query,
   its dataset and its start and end time as absolute timestamps (not `now`, `ago(1h)` or other
   relative bounds), so the critic can re-run it instead of rediscovering it.

   **Replay pass.** Check the target against this skill's own rules. Resolve the memory dir as the
   auto-memory dir for the current project, else the repo's `.claude/memory`; if neither exists,
   skip replay, evidence-check and prune with a one-line note. Run
   `node <skill>/scripts/rule-store.mjs checklist --dir <memory dir>`. It lists only rules marked
   `rule_store: self-critique`; open those files and read each body before testing the target
   against it. Do not read the rest of the memory dir. Tag each hit `(recurring)` in the report and
   record it with `node <skill>/scripts/rule-store.mjs fire <name> --dir <memory dir> --date <today>`.

2. **Spawn the critic.** One independent agent with live-source access (issue tracker, code host,
   error monitor, the repo). Use the prompt template below.
   - **Round 1 is not blind by default.** Give it the task, the target text, and your claim list
     with receipts. It re-verifies each claim and hunts for what is missing.
   - **Blind round 1** (task and target text only, empty claims section) only when the target is a
     single high-stakes recommendation the user will act on with real cost.
   - Later rounds give the critic your receipts for what is still open, changed, or new, and the
     critic re-checks only those. A claim verified in an earlier round keeps its status only when
     its wording and the code, data, or context its receipt cites are unchanged.

   It returns one fenced JSON block with `findings`, `where_wrong`, `shapes` and `verdict`. Save it
   verbatim as `$RUN/critic-r<N>.json`; nothing checks it.

3. **Merge and decide.** Write `$RUN/findings-v<N>.json` (shape in `references/findings.md`):
   one entry per claim of yours and per critic finding, `found_by` set to `author`, `critic` or
   `both`, nothing left out. Re-verify any critic finding marked `inferred` before you mark it
   `verified` or `refuted`; if you cannot, it stays `inferred`. From round 2 on, keep every earlier
   id (a status may change, for example `missed` to `fixed`). Then run:

   ```bash
   node <skill>/scripts/claim-ledger.mjs check $RUN/findings-v<N>.json [--prev $RUN/findings-v<N-1>.json]
   node <skill>/scripts/claim-ledger.mjs summary $RUN/findings-v<N>.json
   ```

   Invalid input exits 2 with the errors as JSON: fix the file, not the check. Then run
   `node <skill>/scripts/claim-ledger.mjs status $RUN/findings-v1.json [$RUN/findings-v2.json ...]`.
   Pass only rounds for the current user target in this run; when a newer user decision, source fact,
   or user-supplied draft supersedes it, stop and start a fresh run instead of comparing across user
   targets. Agent-authored revisions to that same task remain comparable. `status` selects the
   lowest-open-count round only among those same-task rounds. **Stop when**
   `done` is true (no open load-bearing finding), OR nothing open can be fixed by a revision (say why
   under "Declined findings"), OR 3 critic rounds have run. Otherwise revise the answer within the
   same task, save the next `target-v<N>.md`, and run another round. Keep a revision unless it has
   more open load-bearing findings than the previous round; `status` names the kept round.

   **Cost.** The critic runs on a mid-tier model (Sonnet class). Escalate one tier only when a
   mid-tier round found nothing and the target is load-bearing.

4. **Report, always, even after one round.** In this order:
   1. **Headline**: open load-bearing count and open other count from `status`, then each open
      load-bearing finding with its evidence. If none, say so plainly.
   2. **Corrected target text** in full, not a diff. If nothing changed, restate it labelled
      unrevised. If load-bearing problems are open, give their count and the stop reason beside it.
   3. **Open-count trajectory** per round, for example `5 -> 1 -> 0`. One round with `done`: say
      `no revision needed`.
   4. **Where you were wrong**, each with the critic's receipt.
   5. **Found only by you** and **found only by the critic**.
   6. **Recurring rules fired**, each with its new `fires` count.
   7. **Declined findings**: open items you chose not to fix, with the reason. A silent drop looks
      like a miss.
   8. **Rules written** and **rules proposed for deletion** (Step 5), or `none`.

   Add the per-run trend from `node <skill>/scripts/run-store.mjs history --cwd "$PWD"` if useful.

5. **Convert the outcome into a durable rule.** Skipping this is what makes the same critique
   necessary again next week. Write a rule only when the finding passes both gates:

   - **Recurrence**: the same *shape* of mistake could plausibly happen again on a different task.
   - **Cost**: it would have reached the user, cost real rework, or damaged their credibility.

   A one-off factual slip, a typo, or a finding fully explained by this task's specifics fails both;
   a littered store is worse than a thin one. Write the shape (the class of reasoning that produced
   the error), not the incident. Route it to the narrowest store, in this order, and only one:
   (1) the user's or project's agent memory, (2) the repo's `CLAUDE.md` / `AGENTS.md`, (3) a shared
   cross-session store. Each rule carries three things: **the rule** in the imperative, **why** (the
   incident, dated, with its receipt), and **how to apply** (the moment it fires). Mark memory rules
   `rule_store: self-critique`, dedupe before writing, run the prune pass, and tell the user what you
   wrote so they can veto it. Shapes table, routing detail, dedupe, redaction, identity and the
   prune pass: `references/rules.md`.

## Critic prompt template

Fill `{{TASK}}`, `{{TARGET}}` and `{{AUTHOR_CLAIMS}}`. For a non-blind round, `{{AUTHOR_CLAIMS}}` is
the section "The author's claims and receipts:" followed by the list. For a blind round, replace it
with nothing.

> You are an adversarial reviewer. Your job is to verify and, where possible, **refute** the text
> below, and to find what it leaves out. Default to skepticism: assume a claim is wrong until a live
> source proves it. Address every comment **directly to the author** ("You claimed X; the source
> says Y").
>
> **The task the author was given (verbatim):**
> {{TASK}}
>
> **The text under review (verbatim):**
> {{TARGET}}
>
> {{AUTHOR_CLAIMS}}
>
> **Do this:**
> 1. If author claims are given, re-verify each against the **live** source (issue tracker / code
>    host / error monitor / the repo). Never trust the author's receipt: open the source yourself
>    and quote the field, line, PR body or issue you checked. Otherwise list the claims yourself.
>    Mark each `load_bearing` (the user would act on it).
> 2. **Hunt for what is missing.** Related issues, closer siblings, a parent epic or duplicate, a
>    pattern across items, and anything the text glosses over with a catch-all ("and similar",
>    "everything else works"). Name each with its ID and the shared signal.
> 3. Stress-test the **strongest** load-bearing claim and the text's biggest blind spot. Where is it
>    over-confident? Where is symptom-level reasoning passing itself off as a proven root cause?
> 4. Flag any claim you **could not verify** so it is not presented as fact.
> 5. **Log and telemetry queries cost money per byte scanned.** When the author's receipt is a
>    query, read it first and judge whether it actually tests the claim. If it does, run it once on
>    the same time window, otherwise unchanged; replace any relative time predicate (`now`, `ago()`)
>    with the author's recorded absolute bounds so the rerun covers the original window. If it
>    does not, write one narrow query of your own, no
>    wider than the window the claim covers. At most 5 such queries per round. A claim you cannot
>    settle within that is `unverifiable`; name the query that would settle it.
> 6. For each finding, set `author_claim_ids` to the exact IDs of author claims it addresses; use
>    `[]` when it addresses none. Never infer identity from shared filenames, paths, or generic words.
>
> **Output, terse, one fenced JSON block:**
> - `findings`: each `{ text, load_bearing, status, receipt, author_claim_ids }` with `status` one of `verified` |
>   `refuted` | `unverifiable` | `inferred` | `missed`. `receipt` is the quoted evidence, required
>   for `verified` and `refuted`. Use `inferred` when you only reasoned and opened no source. Use
>   `missed` for a related issue or pattern the text does not mention. `author_claim_ids` must be
>   included even in blind rounds (use `[]` when no author claim IDs were supplied).
> - `where_wrong`: bullet list, each with its source receipt
> - `shapes`: for each item in `where_wrong`, the class of reasoning that produced it, stated so it
>   would apply to a different task ("a conclusion drawn from evidence that does not cover the
>   claim"), not the incident itself. Say `one-off` when there is no reusable shape.
> - `verdict`: AGREE | AGREE-WITH-CAVEATS | DISAGREE

## Notes

- One critic round is fine and common. If the target was solid (`done` true), report
  `no revision needed` rather than forcing a revision.
- If a claim can fail in more than one way, give the critic distinct lenses (correctness,
  completeness, does-it-reproduce) instead of repeating the same check.
- The critic verifies against live sources; it does not rewrite the text. You revise.
- A critic finding you disagree with is worth one challenge. Put the reasoning to it and let it
  rule; if it concedes, that is a real answer for the report.
