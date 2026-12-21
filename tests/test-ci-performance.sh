#!/bin/sh
set -eu

# shellcheck disable=SC1007
ROOT="$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)"
python3 - "$ROOT/plugins/olko-github-pr/skills/ci-performance/scripts/compare.py" <<'PY'
from contextlib import redirect_stdout
from io import StringIO
from runpy import run_path
import sys

compare = run_path(sys.argv[1])["compare"]


def sample(queue, duration, step, job_name="build", step_name="queue"):
    def stamp(second):
        return f"2026-01-01T00:00:{second:02d}+00:00"

    run = dict(html_url="fixture", head_sha="fixture", event="push", run_attempt=1,
               conclusion="success", status="completed", workflow_id=1,
               created_at=stamp(0), updated_at=stamp(queue + duration))
    job = dict(name=job_name, runner_name="runner", conclusion="success", created_at=stamp(0),
               started_at=stamp(queue), completed_at=stamp(queue + duration),
               steps=[dict(name=step_name, conclusion="success", started_at=stamp(queue),
                           completed_at=stamp(queue + step))])
    return run, [job]


output = StringIO()
with redirect_stdout(output):
    compare(sample(10, 30, 4), sample(0, 20, 6))
rows = output.getvalue().splitlines()
for expected in (
    '| Job / "build" / queue | 10 | 0 | -10 | -100.0% |',
    '| Step / "build" / "queue" | 4 | 6 | 2 | +50.0% |',
    "| Workflow elapsed | 40 | 20 | -20 | -50.0% |",
):
    assert expected in rows, f"Missing {expected!r} in:\n{output.getvalue()}"
for separator in (' / ', '" / "'):
    left = sample(10, 30, 4, f'a{separator}b', 'c')
    _, extra_jobs = sample(10, 30, 6, 'a', f'b{separator}c')
    left[1].extend(extra_jobs)
    output = StringIO()
    with redirect_stdout(output):
        compare(left, left)
    step_rows = [line.partition(" | ")[0] for line in output.getvalue().splitlines()
                 if line.startswith("| Step / ")]
    assert len(step_rows) == len(set(step_rows)) == 2, step_rows
print("PASS: test-ci-performance (timings, deltas and distinct metric labels)")
PY
