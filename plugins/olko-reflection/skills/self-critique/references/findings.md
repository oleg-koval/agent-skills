# Findings reference

One flat list per round, saved as `$RUN/findings-v<N>.json`. The headline of a critique is the
count of findings that are still open, not a number computed from them.

## Shape

```json
{ "version": 2, "findings": [
  { "id": "f1", "text": "The retry limit is 3.", "load_bearing": true,
    "status": "verified", "found_by": "both", "receipt": "config.json:1 sets retries 3" },
  { "id": "f2", "text": "Failures after the last retry are discarded silently.", "load_bearing": true,
    "status": "missed", "found_by": "critic", "receipt": "handler.js:10 empty catch block" }
] }
```

- `id`: unique within the file. Later rounds keep every earlier id.
- `text`: the claim, or the problem the critic found.
- `load_bearing`: true when the user would act on it.
- `status`:
  - `verified`: the claim holds; the receipt quotes the evidence.
  - `refuted`: the claim is wrong; the receipt quotes the evidence.
  - `unverifiable`: no live source can confirm it. Do not present it as fact.
  - `inferred`: reasoning only, no source opened.
  - `missed`: a problem or sibling the target text does not mention.
  - `fixed`: it was open, the revision handled it; the receipt quotes the new text or source.
- `found_by`: `author` | `critic` | `both`.
- `receipt`: quoted field, line, PR body, or command output. Required (non-empty) for `verified`,
  `refuted` and `fixed`. A file name, a path or a grep hit is not a receipt for what code does.

## Open rule

A finding is **open** when its status is `refuted`, `unverifiable`, `inferred` or `missed`. The
headline is the count of open load-bearing findings and of other open findings, with each open
load-bearing finding listed beside its evidence.

A revision changes a status (`missed` to `fixed`, `refuted` to `fixed`); it never deletes a finding.
`check --prev` fails when an earlier id is gone, which stops a silent drop.

## Stop rule

Stop when any of these holds:

1. `done`: no open load-bearing finding.
2. Nothing still open can be fixed by a revision. Say why under "Declined findings".
3. Three critic rounds have run.

A revision is kept unless it has more open load-bearing findings than the previous round. The kept
round is the one with the fewest open load-bearing findings; a tie goes to the later round.

## Commands

```bash
node <skill>/scripts/claim-ledger.mjs check $RUN/findings-v2.json --prev $RUN/findings-v1.json
node <skill>/scripts/claim-ledger.mjs status $RUN/findings-v1.json $RUN/findings-v2.json
node <skill>/scripts/claim-ledger.mjs summary $RUN/findings-v2.json
```

- `check` validates the file (unique ids, required fields, enum values, receipts) and prints
  `{ "open": { "load_bearing": n, "other": n }, "done": bool }`. With `--prev` it also requires
  every earlier id. Invalid input exits 2 with `{ "errors": [...] }` on stderr.
- `status` prints `rounds`, `open_trajectory` (open load-bearing per round), `kept` (round number),
  `open` for the kept round, and `done`.
- `summary` prints a markdown table with the open findings first.

The critic's raw output is saved as `$RUN/critic-r<N>.json` for the record. Nothing checks it.
