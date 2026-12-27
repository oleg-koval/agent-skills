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


def entities(ids):
    if not all(re.fullmatch("Q[1-9][0-9]*", key) for key in ids):
        sys.exit("Expected a QID")
    data = fetch("www.wikidata", action="wbgetentities", ids="|".join(ids),
                 props="labels|aliases|descriptions|claims|sitelinks", languages="uk|en",
                 sitefilter="ukwiki")
    for item in data["entities"].values():
        if "missing" in item:
            sys.exit("Missing item: " + item["id"])
        yield item


def identifiers(item):
    return [prop + "=" + claim["mainsnak"]["datavalue"]["value"]
            for prop, claims in item["claims"].items() for claim in claims
            if claim["mainsnak"].get("datatype") == "external-id"
            and "datavalue" in claim["mainsnak"] and claim.get("rank") != "deprecated"]


def describe(item):
    print(item["id"], *(v["value"] for v in item["labels"].values()),
          *(v["value"] for v in item["descriptions"].values()),
          item["sitelinks"].get("ukwiki", {}).get("title", ""), *identifiers(item))


ua, command, *args = sys.argv[1:]
if command == "duplicates" and not args:
    sys.exit("Expected a QID")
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
elif command == "duplicates":
    item, = entities([args[0]])
    describe(item)
    names = [v["value"] for v in item["labels"].values()]
    names.extend(v["value"] for group in item["aliases"].values() for v in group)
    matches = sorted(candidates(names[:6] + identifiers(item)[:4] + args[1:]) - {item["id"]})
    print("Possible matches for human review:", len(matches))
    for start in range(0, len(matches), 50):
        for other in entities(matches[start:start+50]):
            if other["id"] != item["id"]:
                describe(other)
