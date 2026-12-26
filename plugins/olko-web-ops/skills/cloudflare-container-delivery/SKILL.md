---
name: cloudflare-container-delivery
description: Deploy a Cloudflare Worker and its container from CI, verify the live image digest and public routes, and recover incomplete releases.
license: MIT
allowed-tools: Bash, Read, Write, Edit
compatibility: Codex, Claude Code, Cursor and Hermes Agent.
metadata:
  targets: [_source-only]
  author: Oleg Koval
  tags: [cloudflare, containers, deployment, ci]
---

# Cloudflare container delivery

1. **Pin the target.** Read the live default branch, workflow, Wrangler config and Dockerfile. Match account, zone, environment, routes, Worker and container application. Record the release SHA, previous Worker version, running image digest and baseline health. Keep the prior image available.
2. **Prepare access.** Check existing credentials without printing them. Scope deployment access to the intended account and zone. For routed Workers check Workers Scripts and Containers edit, Workers Routes edit and Zone read. Verify both Worker and container API access. Explain account-wide scope and obtain required approval before issuing credentials. Check vault write access first. Save the secret in the approved vault, verify it without revealing the value, then install it in a branch-restricted CI environment. Clear any temporary clipboard copy if it still matches. Keep secrets out of build arguments, logs and artifacts.
3. **Gate the release.** Reuse the project's authorized runners. Test, lint, build and dry-run the intended environment. Check required schema changes separately. Release only on the authorized branch after checks pass. Serialize production jobs and compare the queued SHA with the live branch tip immediately before deployment. Skip stale jobs.
4. **Deploy and reconcile.** Record the Worker version, traffic share, pushed image digest and rollout ID. If an upload times out, inspect both services before retrying. The Worker may have changed already. Use provider completion evidence or a bounded wait followed by a state check.
5. **Verify independently.** Compare the running application's digest with the pushed digest. Check rollout completion and instance health, then test each hostname and a changed public journey. A healthy old container can still return 404 on a new route. Mark an unresolved rollout pending even when Wrangler exits successfully.
6. **Recover safely.** On confirmed failure, follow the approved rollback plan. Restore the prior Worker and verify the old image independently, redeploying the retained image if necessary. Preserve data and bindings. Repeat health and route checks. Report CI run, SHA, Worker, image, live behavior and remaining uncertainty separately.
