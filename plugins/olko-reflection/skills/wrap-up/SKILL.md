---
name: wrap-up
description: >
  Close out a small change or multi-step task by checking its original objective, running applicable
  quality gates, auditing the diff and task-owned artifacts, and preparing an evidence-backed handoff.
  Use when work is believed done, the user asks to wrap up or clean up, or before handing work off.
  Says whether the session can be closed or still needs work, with what remains as a numbered,
  priority-ordered list.
  Suggests a skill for reusable work and offers a next action through the host dialog.
  For a retro over repository history use retro-analysis; for agent operations use agent-ops-retro.
license: MIT
compatibility: Codex, Claude Code, Cursor, GitHub Copilot, Windsurf, Kiro, Grok, and other Agent Skills compatible tools.
metadata:
  author: Oleg Koval
  tags:
    - delivery
    - verification
    - cleanup
    - git
    - worktrees
    - release-hygiene
---

# Wrap Up

Use this as a proportional end-of-task audit. Preserve pre-existing work and do not expand the task to make the report look complete.

## 1. Verify the objective

- Restate the original request, issue, or ticket and its acceptance criteria. Compare each criterion with the actual diff and evidence, not just the implementation plan.
- Mark each outcome `completed`, `partially completed`, `intentionally deferred`, or `blocked`; mark unverified facts `unknown`. Give the reason and next action for anything incomplete.
- Set overall status to `completed` only when every required criterion and check passes. If required evidence is missing or a check fails, report `partially completed` or `blocked` as appropriate. A deliberate deferral is complete only when it was outside the agreed acceptance criteria.

- Before requesting a fresh sign-in, check the user’s named browser and available authorized profiles, including Comet when installed. Verify the account and destination before acting.
- For Cloudflare Containers, verify the live image digest separately from the Worker version. Use cloudflare-container-delivery for rollout checks.
- For host or browser operations, record a yes/no/unknown check in the receipt. Was the named host, account or browser surface verified before acting, along with where the requested outcome would be confirmed? Recheck both before retrying after a handoff or surface change. Record the number of retries caused by a wrong or lost target, and minutes spent correcting it when timestamps support that estimate.

## 2. Run applicable quality gates

- Detect the project type and configured commands from local instructions, manifests, scripts, and CI before running anything. Choose checks proportional to the change, from focused checks to broader gates when warranted.
- Run configured, non-destructive formatter checks, lint, typecheck, unit and integration tests, build, and project-specific validation when applicable. Distinguish a formatter check from a formatter command that rewrites files; inspect side effects before running the latter.
- Record each command and `pass`, `fail`, `skipped`, or `not applicable` for each gate. Explain skips. Redact secrets and personal data from commands and failing output before quoting the smallest useful excerpt; never invent a result or claim success after a required failure.
- Inspect each required delivery gate at its authoritative source: local commit, remote SHA, PR state and review threads, current-head CI, deployed version or endpoint, and browser, device, or human acceptance. Mark unavailable evidence `unknown`; do not infer one gate from another.
- If a delivery controller blocks after green CI, report the exact PR head, first blocked gate, and next action. Verify review receipts and unresolved threads directly before rerunning a reviewer.
- When publishing a skill, check the target channel’s tag or package for the expected change. Report publication separately from local availability.

**When verifying local use or diagnosing a missing skill update**

1. Trace the exact invocation on the affected host. Check the host’s skill listing and any fallback path in its instructions. Record the selected path and version, or mark selection unknown. A cache entry alone cannot prove which file ran.
2. Compare the relevant instructions in the intended release or local source with each applicable copy. For example, `$wrap-up` and `$olko-reflection:wrap-up` may differ by design. Check the missing behavior before replacing anything. Preserve host-specific rules.
3. Reproduce in a fresh session with the trigger satisfied. For a missing menu, use a completed task with a concrete follow-up and check picker and launcher availability separately. Report what actually appeared, or mark runtime behavior unverified.

When a customer-facing change has deployed and live verification is in scope, exercise the changed journey on its public route in a fresh browser session. For a quote form, verify keyboard entry, selection count, bulk edit and Undo, and country selection at desktop and mobile widths. Use a disposable local basket and stop before creating a real enquiry. Report the deployed revision, observed behavior, and untested side effects separately. A queued or failed deployment leaves live verification pending.

## 3. Audit the diff, hygiene, and context

- Inspect `git status`, staged and unstaged diffs, untracked files, recent branches, and `git worktree list`. Identify task-owned worktrees, scratch branches, generated files, debug files, and local-only configuration; leave uncertain or pre-existing work untouched.
- Scan introduced lines for `console.log`, `print`, `dbg!`, `debugger`, equivalent debug output, commented-out code, new TODO/FIXME/HACK markers, temporary flags, and unused imports, files, dependencies, or configuration. Flag legitimate diagnostic logging for review; do not remove it automatically.
- Check the diff and untracked files for keys, tokens, passwords, private keys, connection strings, cookies, personal data, and credentials in logs or examples. Report locations without printing values; recommend environment variables or a secret manager where relevant.
- Decide from the actual change whether README, architecture or API docs, OpenAPI, CHANGELOG, CONTRIBUTING, `.env.example`, ADRs, or runbooks need an update. Name the exact change needed. Skip documentation for trivial internal changes unless it helps future maintenance.

Before cleanup, when a completed task used a team and its applicable checks are green, invoke `olko:team-retrospective` to collect each agent’s report and safely dismiss task-owned agents. If unavailable, report the limitation; do not claim closeout ran.

## 4. Prepare safe cleanup

- Propose cleanup commands only. Do not remove any file, branch, or worktree automatically, including generated or temporary files. Never propose deletion of an unknown untracked file, broad directory, or unresolved glob.
- Before proposing worktree or branch deletion, verify a clean worktree, ownership, no unpushed commits, and that the branch is not active in another worktree. Check `git branch --merged <default-branch>` and remote/merge state where relevant. An unmerged pushed branch may be the recovery point.
- For confirmed safe targets, propose `git worktree remove -- 'path with spaces'` or `git branch -d -- 'topic/branch'` with the actual argument shell-quoted, including embedded quotes. Use `--` to end options; never interpolate untrusted names as raw shell text. Use `git fetch --prune` only when network access and remote cleanup are appropriate. Force deletion requires explicit approval.
- Read-only inspection and configured non-destructive checks may run automatically. Ask before committing, pushing, creating or updating a PR, deleting any file, branch, or worktree, or modifying external systems. Existing explicit authorization for the task still applies.

## 5. Check for a skill worth creating

Show one `Skill suggestion:` line in the outcome summary before STATUS. Give the strongest action and why, or write `Skill suggestion: None`. Keep optional actions out of required next steps.

**Own pass.** Look at what the session actually did, not at what was asked. A workflow is a candidate only when all four hold:

- It ran as a sequence of at least three distinct steps with recognisable inputs and outputs, for example: gather facts from two sources, produce an artifact, draft the message that goes with it.
- It repeated in this session (the same sequence for a second item), or the user corrected or re-asked for the same shape of work, or the user called it a standing process ("again", "for each", "next one").
- No installed skill already covers most of it. Check the skills listed in your context and a find-skills skill where available. If the skip rules in "Second opinion from Jev" allow Jev, also run `jev pick-skill --turn "<abstract>"` (an empty list means nothing fits; a `fail_open` reply means unknown, not none). If a skill covers most of it, report that skill to use or extend and skip the creation assessment.
- It is a procedure, not a fact. A gotcha, preference or project rule belongs in memory or a knowledge entry, not in a skill.

For the strongest candidate only, write a name, trigger phrases, the steps, inputs, outputs, side effects that need approval, and the plugin it would live in.

**Second opinion from Jev.** Run it only when the own pass found a candidate. Jev is an outside service: send a short abstract, never session content. The abstract is at most eight lines: the goal, the steps, the tools or sources used, how many times it repeated, how many times the user corrected it. Leave out names, emails, ids, quotes, URLs, file paths, client or candidate details, and secrets. If you cannot write it without those, skip Jev and report "second opinion skipped: sensitive session". Also skip when `jev` is not installed or a project rule forbids outside services.

```bash
echo '{"state": "<abstract>", "questions": [
  {"id": "reusable", "type": "noul",
   "instructions": "This workflow will recur and a written procedure would save real effort"},
  {"id": "shape", "type": "choice", "instructions": "What is the best form for capturing it?",
   "criteria": {"skill": "A multi-step skill", "memory": "A remembered preference or rule",
                "checklist": "A short checklist or a hook", "none": "Not worth capturing"}}]}' | ~/.local/bin/jev ask
```

Read `reusable` at 0.6 or higher as yes (a starting value; adjust it with experience). A Jev error or `fail_open` is no opinion, not a no.

**Combine the two results.**

| Own pass | Jev | Do |
|---|---|---|
| Candidate, not covered | reusable and shape `skill` | Suggest creating the skill: name, a one-sentence trigger description, at most six steps, inputs and outputs, approvals, plugin. Offer creation in the action menu. |
| Candidate, an existing skill covers most | any | Name the skill to use or extend instead. |
| Candidate, not covered | not reusable, or shape other than `skill` | One line: "possible skill, Jev disagrees (reason)". Suggest nothing. If the shape is `memory`, propose that memory entry instead. |
| Candidate, not covered | no opinion or skipped | Suggest creation from the qualifying local assessment. Disclose why the second opinion is missing. |
| None | not run | Report `Skill suggestion: None`. |

Report at most one suggestion, the strongest.

## 6. Decide whether the session can close

The person reads this first, so answer it plainly: can they close this session now, or does it still need work?

**List what remains.** Collect every open item from steps 1 to 5: incomplete criteria, failed or unknown gates, unpushed or uncommitted work, running background jobs, open review threads, cleanup awaiting approval, and follow-ups. Drop nothing silently; an item that is not worth doing is left out with a one-line reason in the report.

**Order it by priority.** Number the items, most important first:

1. Work that is lost if the session closes: uncommitted or unpushed changes, a running job, monitor or loop this session owns, a draft only this session holds.
2. What blocks the objective: a failed check, an unmet acceptance criterion, a broken build.
3. What waits on the person: a merge, review, decision, approval or manual step. Give the link and the exact action.
4. Verification not yet done: deploy, browser, device or human acceptance still `unknown`.
5. Cleanup awaiting approval.
6. Optional follow-ups.

Within one tier, put first the item that unblocks the most others. Mark each item with who does it (`agent` or `you`), and give what done looks like in a few words.

**Decide.**

- `can close`: nothing in tier 1 or 2 remains, and every item left is either the person's to do, or already recorded somewhere that outlives the session (a PR, a ticket, a note), with its link in the list. Closing loses nothing.
- `keep open`: anything in tier 1 or 2 remains, or an item needs context only this session holds. Name the first item to do.

When unsure, choose `keep open` and say what evidence would settle it. Never report `can close` while a gate this session owns is `unknown`.

### Continue after wrap-up

- Keep unfinished work in this chat. Recommend compaction when useful context is large. Finish authorized steps first. For a blocker, give the next action and ask only for a necessary decision. Skip the optional menu.
- Once delivery is verified and the chat can close, prepare a short handoff for the best distinct follow-up. Include workspace, goal, verified evidence, first action and success check. Omit speculative work and duplicates.
- Show the verdict, outcome, evidence and next owner from step 7 **before** asking anything. Use a visible progress message or put the summary in the question if necessary. Keep the final report self-contained.
- For a required decision show only the blocking question and its real options. For verified delivery offer one optional single-select menu with concrete actions, recommended first, plus **Finish without follow-up**. Skip it when finish is the only choice.
- Use only a picker exposed in this interactive session. Prefer Codex `request_user_input_async` or `request_user_input`, Claude Code `AskUserQuestion`, or a registered choice tool in Goose, Pi or another host. In Pi prefer `wrap_up_choice` when loaded. A null result means dismissed. Never simulate buttons or run a nested terminal prompt.
- Without a picker, print numbered choices with “Reply with a number or label” before the receipt. Accept only an unambiguous reply to the current menu. Never repeat a dismissed picker. Skip prompts entirely when unattended.
  - **Start next task — <goal>** opens one fresh chat in the verified workspace with the handoff. If launch is unavailable, offer **Show handoff — <goal>**. On selection, print the copy-ready handoff and point to New chat (Codex CLI `/new`).
  - **Create skill — <name>** or **Extend skill — <name>** acts on the single suggestion. Only an explicit selection or direct request authorizes that work. Preserve any further approval requirements.
  - **Finish without follow-up** leaves the session untouched.
- Act only on an explicit selection. Give the user time to answer. A default, silence or dismissal authorizes nothing. If the dialog is unavailable, unattended or unanswered, include the copy-ready handoff for any identified next task and point to New chat (Codex CLI `/new`). Report a launch only when confirmed. On launch failure, provide the handoff instead of retrying blindly.

## 7. Handoff

Use the report below, keeping it brief for a small change and adding detail only where evidence or risk warrants it. State what was executed and what still needs confirmation. If a PR is appropriate, draft its motivation, changes, testing evidence, rollout and rollback considerations, and reviewer notes; do not publish it without authorization. Suggest a conventional commit message without committing.

Open with this compact terminal summary. Use `✓` for verified completion, `!` for a blocker or `…` for pending work. Replace the verdict with CAN CLOSE or KEEP OPEN. On the next line use You, Agent, or Waiting for <service> with the exact action or event, or “No action needed.” Keep links outside the fence. Use plain ASCII equivalents if needed, never ANSI escapes. Preserve every required host receipt field below the summary.

````markdown
```text
✓ WRAP-UP ── <verdict>
  <outcome and strongest evidence>
→ <owner and action>
```

Skill suggestion: <Use name, Create name, Extend name and why, or None>

**To do, in priority order**
1. [agent | you] <action>: <why, in a few words>. Done when <check>. <link if any>
2. ...
<omit this entire section when empty>

**Objective**
<original task and acceptance criteria, each marked completed / partially completed / intentionally deferred / blocked / unknown; use unknown when evidence is unavailable>

**Status**
`completed | partially completed | blocked`

**Changes**
- <file or area>: <what changed and why>

**Checks**
<one short line per applicable check with result, command and evidence or skip reason. Omit empty sections unless the host requires them.>

**Delivery**
- Local commit: <SHA or not applicable>
- Remote: <verified SHA and branch, pending, or not applicable>
- PR and review: <state, unresolved threads, or not applicable>
- CI: <current-head checks and result, pending, or not applicable>
- Deployment: <version or endpoint evidence, unknown, or not applicable>
- Browser/device/human acceptance: <evidence, unknown, or not applicable>

**Cleanup**
- Proposed: <exact safe commands or none>
- Executed: <actions or none>
- Requires confirmation: <actions or none>

**Documentation**
- Created: <files or none>
- Updated: <files or none>
- Not needed: <reason or none>

**Risks**
- <a remaining risk not already in the to-do list, or none>

**Suggested commit**
`type(scope): concise imperative summary`

**Handoff**
<2 to 5 sentences with the evidence and next step a teammate needs>
````
