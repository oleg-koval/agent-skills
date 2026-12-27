---
name: changelog-generator
description: >
  Turn git commit history into a user-facing changelog: read the commits since the last release,
  categorise them, and rewrite technical messages as release notes a customer can actually read.
  Use when the user asks for "a changelog", "release notes", "what changed since the last release",
  "write the CHANGELOG entry", or is preparing a release and needs the notes written. For setting
  up the release pipeline itself use semantic-release-beta.
license: MIT
allowed-tools: Bash, Read, Write
compatibility: Codex, Claude Code, Cursor, GitHub Copilot, Windsurf, Kiro, and other Agent Skills compatible tools. Requires git history access in the target repository.
metadata:
  targets: [_source-only]
  author: Oleg Koval
  tags:
    - changelog
    - release-notes
    - git
    - docs
---

# Changelog Generator

Write release notes that tell users what changed for them. The model can already
rewrite commits in plain language. These rules cover what it tends to get wrong.

## 1. Find the range

Use the range or commits the user gives. Otherwise use everything since the last
release tag on this branch:

```bash
git describe --tags --abbrev=0 --match 'v[0-9]*'
git log <tag>..HEAD --no-merges --format='%h %s%n%b'
```

For a stable release after prereleases, start from the last stable tag, not the
last beta. Stable users never saw the betas. If there is no tag, ask for the range.

If the repo has a `CHANGELOG_STYLE.md`, follow it where it differs from this skill.

## 2. Check who owns CHANGELOG.md

Look for `@semantic-release/changelog` in the release config, or a similar tool
such as release-please or changesets. If one exists, it owns `CHANGELOG.md`: do
not edit the file, and say why. Put the notes in the reply and always name where
to publish them: the GitHub release by default, or the store listing or
announcement if that is what the user is writing. Suggesting changes to the
generator config does not replace this.

Otherwise add the new version at the top and leave older entries unchanged.

## 3. Decide what counts

Leave out:

- Refactors, tests, CI, chores, dependency bumps and release commits. Keep a
  dependency bump only if it fixes a security issue users were exposed to or
  changes what they must install.
- A commit and its revert when both are in the range. The net change is nothing.
- A fix for something first added in the same range. Users never had that bug.
  Describe only the finished feature.

Merge several commits about one change into one entry. If a commit is too vague
to describe, read its diff. If it is still unclear, list it under a question to
the user, outside the notes. Never guess.

## 4. Write the entry

Use these sections in this order, and omit empty ones:

1. **Breaking changes**: what stops working, who is affected, and what to do instead
2. **Security**: who should update; no steps that would help an attacker
3. **New**
4. **Improved**
5. **Fixed**

- Write one line per change, starting with what the user can now do or will notice.
- Leave out commit prefixes, scopes, hashes, file names and internal names.
- Use a number only if a commit states it, and explain it in plain words: "Search
  is about 4 times faster", not "p95 1200ms to 300ms".
- For fixes, describe the symptom that is gone, not the cause.
- No emoji, marketing adjectives or em dashes.
- If nothing affects users, write one line saying so. Do not list internal work.

## 5. Check before replying

- Every entry traces to a commit in the range.
- Every breaking change (`!` or `BREAKING CHANGE:`) appears, with its replacement
  or an explicit note that none is given.
- State the range you used outside the notes, unless the user asked for the notes only.

## Example

Commits:

```
feat(export)!: drop XLS export, use CSV instead
feat(teams): add shared workspaces
fix(teams): workspace list empty after creation
perf(sync): batch writes, 40s to 20s
chore(release): 2.3.0 [skip ci]
```

Notes:

```markdown
## 2.4.0

### Breaking changes
- Reports can no longer be exported as XLS. Export them as CSV instead.

### New
- Share a workspace with your team.

### Improved
- Sync takes about half the time.
```

The workspace fix is left out because workspaces are new in this release.
