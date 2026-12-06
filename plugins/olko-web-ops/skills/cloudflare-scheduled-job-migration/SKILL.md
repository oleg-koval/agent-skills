---
name: cloudflare-scheduled-job-migration
description: Move scheduled GitHub Actions jobs to Cloudflare Workers with runtime rehearsal, production shadow comparison, controlled cutover, and rollback. Use when migrating cron jobs or deciding if a shadow rollout is ready to execute.
---

# Cloudflare scheduled job migration

## Inventory the jobs

Start with the workflow on the live default branch and the deployed Worker configuration. For each job record its UTC schedule, lateness budget, runtime and bindings, side effects, current execution owner, and manual or event triggers. Check the account's Cron Trigger budget and reuse an existing scheduler when it supports the cadence. Keep runner-bound work on its existing runtime until the Worker can support it or an authorized dispatch bridge exists.

Identify each execution by job ID and intended due time. Before a side effect, take an atomic, durable claim that only one invocation can win. Make unfinished claims recoverable and track delivery separately from acknowledgment or persistence. Reconcile any ambiguous or partially delivered effect with the provider before retrying.

## Rehearse and compare

1. Rehearse in the actual Worker runtime at the deployed compatibility date. Use disposable storage and stub external effects. Verify expected data changes, duplicate occurrence suppression, and the relevant failure path. A bundle dry run alone cannot establish runtime compatibility.
2. Deploy an explicit shadow allowlist when authorized. Keep Actions as the execution owner and suppress production side effects in shadow, using isolated writes or stubs. Verify the deployed Worker version, mode, job selection, and required binding names without exposing secret values.
3. Pair a shadow ledger entry due after enablement with its matching GitHub scheduled run. Compare the intended UTC slot, acceptable launch delay, relevant inputs, computed results, and intended state changes or delivery payload. Historical catch-up slots can be marked missed even when Actions ran them. Use the heartbeat to establish liveness and the paired results to establish parity.
4. Verify the monitoring path through the live dashboard and datasource. Check that the selected job rows appear and that missing completion data remains unavailable during shadow. Distinguish due slots, execution claims, terminal outcomes, provider delivery, and pre-rollout misses. Report the first eligible UTC slot if parity evidence is still pending.

## Transfer execution ownership

Require a successful post-enable shadow comparison before transferring one job at a time. Prefer a shared ownership gate or idempotency key. Otherwise prepare both configurations and hand off between due slots after draining or cancelling queued and running Actions attempts, reconciling their occurrences, and checking that the Worker cursor has passed the last Actions slot. Gate only the migrated job for scheduled events, or split it into a dedicated workflow before removing its schedule. Preserve sibling schedules, `workflow_dispatch`, and other triggers. Verify active Worker ownership before the next due slot. If the window closes, restore ownership or reconcile and replay the uncovered slot safely.

Verify the first live Worker occurrence, its terminal ledger outcome, and any downstream delivery result. Report scheduler liveness, parity, execution ownership, and production outcome separately. For rollback, prepare Actions before switching ownership, drain Worker attempts, and reconcile claimed or partially delivered occurrences. Verify Actions owns the next due slot and reconcile any uncovered slot before manual replay.
