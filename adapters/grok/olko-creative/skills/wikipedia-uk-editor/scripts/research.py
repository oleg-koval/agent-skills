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


def candidates(terms):
    if not terms or not all(term.strip() for term in terms):
        sys.exit("Expected names or Pid=value")
    found = set()
    for term in dict.fromkeys(terms):
        if re.fullmatch(r"P[1-9][0-9]*=[A-Za-z0-9_./:-]+", term):
            hits = fetch("www.wikidata", action="query", list="search", srnamespace=0,
                         srsearch="haswbstatement:" + term, srlimit=10)["query"]["search"]
            ids = [hit["title"] for hit in hits]
        else:
            language = "uk" if re.search("[А-Яа-яІіЇїЄєҐґ]", term) else "en"
            hits = fetch("www.wikidata", action="wbsearchentities", language=language,
                         search=term, limit=10)["search"]
            ids = [hit["id"] for hit in hits]
            if language == "uk":
                items = fetch("www.wikidata", action="wbgetentities", sites="ukwiki",
                              titles=term, props="info")["entities"]
                ids.extend(key for key in items if key.startswith("Q"))
        found.update(ids)
    return found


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
elif command == "candidates":
    matches = candidates(args)
    print("\n".join(sorted(matches)) or "No candidates found. Try other spellings and identifiers.")
