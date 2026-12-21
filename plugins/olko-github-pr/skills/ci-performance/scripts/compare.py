"""Compare two GitHub Actions runs with the authenticated gh CLI."""
import argparse
from datetime import datetime
import json
import re
import subprocess
import sys
from collections import Counter


def api(endpoint, *options):
    result = subprocess.run(["gh", "api", endpoint, *options], check=True, capture_output=True)
    return json.loads(result.stdout)


def fetch(repo, run_id):
    root = f"repos/{repo}/actions/runs/{run_id}"
    run = api(root)
    attempt = run["run_attempt"]
    pages = api(f"{root}/attempts/{attempt}/jobs?per_page=100", "--paginate", "--slurp")
    jobs = [job for page in pages for job in page["jobs"]]
    if not pages or len(jobs) != pages[0]["total_count"]:
        raise ValueError(f"Incomplete job list for run {run_id}")
    return run, jobs


def elapsed(start, end):
    if not start or not end:
        return None
    seconds = (datetime.fromisoformat(end) - datetime.fromisoformat(start)).total_seconds()
    return int(seconds) if seconds >= 0 else None


def metrics(run, jobs):
    values = {}
    counts = Counter(j["name"] for j in jobs)
    if run["status"] == "completed" and run["run_attempt"] == 1:
        values[("workflow",)] = elapsed(run["created_at"], run["updated_at"])
    active = []
    for job in jobs:
        name = job["name"]
        if counts[name] > 1 or job["conclusion"] in ("cancelled", "skipped") or not job["runner_name"]:
            continue
        start, end = job["started_at"], job["completed_at"]
        values[("job", name, "queue")] = elapsed(job.get("created_at"), start)
        values[("job", name, "execution")] = elapsed(start, end)
        if run["run_attempt"] == 1:
            values[("job", name, "elapsed from workflow start")] = elapsed(run["created_at"], end)
        if elapsed(start, end) is not None:
            active.append((name, datetime.fromisoformat(start), datetime.fromisoformat(end)))
        steps = job["steps"]
        names = Counter(s["name"] for s in steps)
        for step in steps:
            if step["conclusion"] == "success" and names[step["name"]] == 1:
                key = ("step", name, step["name"])
                values[key] = elapsed(step["started_at"], step["completed_at"])
    if len(active) == len([j for j in jobs if j["conclusion"] != "skipped"]) and active:
        values[("aggregate", "total job seconds")] = sum(int((end-start).total_seconds()) for _, start, end in active)
    windows = {name: (start, end) for name, start, end in active}
    if "check" in windows and "e2e" in windows:
        starts, ends = zip(windows["check"], windows["e2e"])
        values[("aggregate", "check and e2e overlap")] = max(0, int((min(ends)-max(starts)).total_seconds()))
    return values


def compare(before, after):
    for run, jobs in (before, after):
        print(run["html_url"], run["head_sha"], run["event"], "attempt", run["run_attempt"],
              run["conclusion"] or run["status"])
        for job in jobs:
            print(" ", job["name"], job["conclusion"] or job["status"], job["runner_name"] or "unassigned")
    if before[0]["workflow_id"] != after[0]["workflow_id"]:
        raise ValueError("Select runs of the same workflow")
    if before[0]["event"] != after[0]["event"] or any(
        run["conclusion"] != "success" or run["run_attempt"] != 1 for run, _ in (before, after)
    ):
        print("Different events, retries or incomplete/failed runs. Treat timings as diagnostic only.")
    left, right = metrics(*before), metrics(*after)
    print("| Metric | Before (s) | After (s) | Change (s) | Change (%) |")
    print("|---|---:|---:|---:|---:|")
    for identity in sorted(left.keys() | right.keys()):
        kind, *parts = identity
        if kind == "job":
            job, measure = parts
            parts = ["Job", json.dumps(job, ensure_ascii=False), measure]
        elif kind == "step":
            parts = ["Step", *(json.dumps(name, ensure_ascii=False) for name in parts)]
        label = "Workflow elapsed" if kind == "workflow" else " / ".join(parts)
        label = label.replace("&", "&amp;").replace("\\", "&#92;").replace("|", "&#124;")
        a, b = left.get(identity), right.get(identity)
        delta = b-a if a is not None and b is not None else None
        percent = f"{100*delta/a:+.1f}%" if delta is not None and a else None
        print("|", label, "|", " | ".join(
            str(v) if v is not None else "—" for v in (a, b, delta, percent)), "|")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("repo", help="OWNER/REPO")
    parser.add_argument("before", type=int)
    parser.add_argument("after", type=int)
    args = parser.parse_args()
    if not re.fullmatch(r"[\w.-]+/[\w.-]+", args.repo) or min(args.before, args.after) < 1 or args.before == args.after:
        parser.error("Provide OWNER/REPO and two distinct positive run IDs")
    try:
        compare(fetch(args.repo, args.before), fetch(args.repo, args.after))
    except subprocess.CalledProcessError as error:
        sys.exit(error.stderr.decode(errors="replace").strip() or "GitHub CLI request failed")
    except (ValueError, KeyError, OSError) as error:
        sys.exit(str(error))
