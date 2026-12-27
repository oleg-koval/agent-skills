"""Read-only lookups for wiki.sh."""
import json
import re
import subprocess
import sys
from urllib.parse import urlencode


def fetch(host, **params):
    query = urlencode(dict(format="json", formatversion=2, **params))
    raw = subprocess.check_output(["curl", "-q", "-fsS", "--max-time", "20",
                                   "--retry", "2", "--retry-max-time", "45",
                                   "-A", ua, f"https://{host}.org/w/api.php?{query}"])
    data = json.loads(raw)
    if "error" in data:
        sys.exit(data["error"].get("info", "API error"))
    return data


ua, command, *args = sys.argv[1:]
if command == "backlinks":
    lang, title = args
    if not re.fullmatch("[a-z][a-z0-9-]*", lang):
        sys.exit("Invalid language")
    continuation = {}
    while True:
        result = fetch(lang + ".wikipedia", action="query", list="backlinks",
                       bltitle=title, blnamespace=0, bllimit=500, **continuation)
        for link in result["query"]["backlinks"]:
            print(link["title"])
        continuation = result.get("continue")
        if not continuation:
            break
