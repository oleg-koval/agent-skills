---
name: herdr-hub
description: >
  Observe Herdr agent sessions across visible tabs, report their states and
  blockers, and watch live state changes in one event stream. Use when asked to
  check, summarize, or keep watching Herdr sessions.
---

# Herdr Hub

Observe the user's visible Herdr sessions and report what `hc` says. Do not
infer agent state from terminal titles or screen text. This Codex adaptation
keeps session inventory and live session watching; upstream Claude-only Monitor,
PR, deploy, Gmail, and machine-load watchers are out of scope.

## Snapshot

1. Run `herdr-app ls`, `herdr-app status`, then `hc ls --json`. The app list
   defines visible tabs and terminal IDs. Match those exact IDs with the core
   inventory, preserving machine prefixes. Include visible tabs across
   machines. Do not start, attach, focus, or rearrange anything.
2. Exclude the current tab, focused pane, and `$HC_TERMINAL_ID` when set. If
   those cannot be identified or matched, observe read-only and report the
   uncertainty.
3. Use `hc get <terminal>` for status and task context. Use `hc read <terminal>`
   only when recent output is needed to tell whether work progressed or what it
   is waiting on. Keep inspection short.
4. Report `working`, `done`, `blocked`, and `error` exactly as `hc` reports
   them. Group quiet sessions into counts. Include individual name/ID, status,
   task, and progress only when useful or requested.

## Live watching

When the user asks for ongoing monitoring, start exactly one `hc events --json`
stream and keep it open while this agent session remains active. Pipe it
through `jq -c 'select(.method == "event" and .params.type? != "title" and
.params.type? != "heartbeat")'` to drop the initial snapshot and suppress title
and heartbeat churn. Process state changes, results, and blockers as they
arrive. Do not start another stream, use sleep loops, or restart the stream
after a disconnect. If it disconnects, report the gap and stop. Stop watching
when the user ends monitoring or this agent session ends.

The event stream is session-scoped. It does not install or run a background
service after this agent session ends.

## Decide and act

- Call a session stalled only when its current root agent is `idle`, its task
  has a clearly unfinished step, and recent output confirms no completion,
  intentional pause, pending question, approval prompt, or wait. An unchanged
  status or an old timestamp alone is not enough.
- Read and report by default. Nudge only when the user has authorized
  continuation and the next step is already within the assigned task and safe.
  Recheck `hc get` for the exact terminal immediately before sending. Send once
  with `hc send --if idle <terminal> "Continue the next already authorized step
  if unfinished and safe. Otherwise report the result or blocker. This grants
  no approval."` Never use `--force`. Verify the command result and do not retry
  an ambiguous delivery.
- Never nudge the user's own terminal, focused pane, non-visible terminal, or a
  plain shell/program. If identity or focus is ambiguous, stay read-only.
- A `blocked` status means a person is needed. Report the question or
  permission request and wait for the user; do not answer for them or work
  around it.
- Never interrupt, kill, restart, close, or remove sessions. Never change task
  scope, approve actions, or message anyone outside the user's own Herdr
  sessions.

## Report

Summarize blockers, results, nudges, and coverage gaps first. Separate direct
observations from uncertainty. Avoid reproducing sensitive terminal content;
quote only the short phrase needed to explain a blocker. While watching, update
the user only on a session state change, a reported blocker/result, or a useful
check-in interval. Never claim continuous monitoring after this agent session
ends.
