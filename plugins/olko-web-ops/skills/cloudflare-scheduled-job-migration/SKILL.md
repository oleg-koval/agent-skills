---
name: cloudflare-scheduled-job-migration
description: Move scheduled GitHub Actions jobs to Cloudflare Workers with runtime rehearsal, production shadow comparison, controlled cutover, and rollback. Use when migrating cron jobs or deciding if a shadow rollout is ready to execute.
---

# Cloudflare scheduled job migration

## Inventory the jobs

Start with the workflow on the live default branch and the deployed Worker configuration. For each job record its UTC schedule, lateness budget, runtime and bindings, side effects, current execution owner, and manual or event triggers. Check the account's Cron Trigger budget and reuse an existing scheduler when it supports the cadence. Keep runner-bound work on its existing runtime until the Worker can support it or an authorized dispatch bridge exists.

Identify each execution by job ID and intended due time. For a side effect, claim that occurrence durably before calling the external service. Set a replay policy that accounts for ambiguous delivery and partial success. If the provider might already have accepted the action, reconcile its records before retrying. Separate delivery success from acknowledgment or persistence failures.

## Rehearse and compare

1. Rehearse in the actual Worker runtime at the deployed compatibility date. Use disposable storage and stub external effects. Verify expected data changes, duplicate occurrence suppression, and the relevant failure path. A bundle dry run alone cannot establish runtime compatibility.
2. Deploy an explicit shadow allowlist when authorized. Keep the existing schedules as the execution owner. Verify the deployed Worker version, mode, job selection, and required binding names without exposing secret values.
3. Pair a shadow ledger entry due after enablement with its matching GitHub scheduled run. Compare the intended UTC slot, acceptable launch delay, and relevant inputs or market flags. Historical catch-up slots can be marked missed even when Actions ran them. The scheduler heartbeat confirms liveness. The ledger establishes parity only once a new due slot arrives.
4. Verify the monitoring path through the live dashboard and datasource. Check that the selected job rows appear and that missing completion data remains unavailable during shadow. Distinguish due slots, execution claims, terminal outcomes, provider delivery, and pre-rollout misses. Report the first eligible UTC slot if parity evidence is still pending.

## Transfer execution ownership

Follow the project's cutover runbook. For jobs whose old and new schedulers do not share an idempotency key, use a window between due slots. Wait for the last Actions occurrence to finish and the Worker cursor to pass it. Remove only the job's Actions `schedule` trigger, confirm the change is live, then enable that job in the Worker's active allowlist before its next due slot. Preserve `workflow_dispatch` and other event triggers. Transfer one job at a time.

Verify the first live Worker occurrence, its terminal ledger outcome, and any downstream delivery result. Report scheduler liveness, parity, execution ownership, and production outcome separately. For rollback, disable Worker ownership first, reconcile any claimed or partially delivered occurrence, then restore the Actions schedule. Reconcile the same occurrence before using manual dispatch.
