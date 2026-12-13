---
name: isolated-restore-drill
description: Verify an encrypted application backup in isolation before enabling automated changes. Use for off-host recovery, database and key pairing, or disaster recovery rehearsals.
license: MIT
metadata:
  author: Oleg Koval
  tags: [backups, recovery, verification]
---

# Isolated restore drill

## When to activate
Use before enabling writes or when asked to prove a backup can restore an application. Keep production read-only throughout the drill.

## Workflow
1. Map each recovery claim to its source. List infrastructure state, application data, required keys and software versions separately. Record the snapshot ID, time and a safe baseline from the same point in time. A clean infrastructure plan alone cannot establish application recovery.
2. Retrieve the actual off-host archive and obtain its decryption identity separately. Verify authenticity and expected contents. If only live data exists, label the test a fresh-copy rehearsal. For SQLite use the online backup API to include committed WAL changes. Never substitute a live key for a missing backup key.
3. Before decrypting, prepare private temporary storage, disable core dumps and arrange cleanup on failure. Decrypt only there, rejecting unsafe archive paths and links. Prepare the matching application version with a clean environment, disposable data, loopback only, no production mounts, no outbound access and no external side effects. Keep secrets out of arguments, logs and reports.
4. Check database integrity, references and representative records against the baseline. For SQLite require `PRAGMA integrity_check` to return only `ok` and `PRAGMA foreign_key_check` to return no rows. Compare sensitive fields privately and report only aggregate results.
5. On separate pristine copies, start the application first with an unrelated valid-format key and then with the recovered key. Require a decryption-specific failure for the negative control and a successful encrypted read plus health check for the positive case. A DNS error proves neither. If key validation is lazy, exercise the protected read explicitly.
6. Stop the sandbox, remove only drill-owned plaintext and verify production stayed unchanged. Retain the original encrypted backup and its separately protected identity.

## Quality checklist
Report source and age, isolation, integrity, negative and positive controls, cleanup and any untested user journey. If isolation is unavailable, stop before decryption. Mark missing evidence unknown. Never enable writes or restore over production as part of this drill.

## Example
For Pocket ID, OpenTofu tracked an OIDC client and viewer group. The off-host SQLite restore preserved account and WebAuthn records. A wrong key failed decryption. Adding a sandbox-only localhost mapping let the correct-key health check pass. Physical passkey login remained untested.
