import json
import re
import subprocess
import sys
from html.parser import HTMLParser
from urllib.parse import unquote, urlencode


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
    titles = []
    for term in dict.fromkeys(terms):
        if re.match(r"P[1-9][0-9]*=", term):
            if not term.partition("=")[2].strip():
                sys.exit("Expected a non-empty identifier")
            statement = json.dumps(term, ensure_ascii=False)
            hits = fetch("www.wikidata", action="query", list="search", srnamespace=0,
                         srsearch="haswbstatement:" + statement, srlimit=10)["query"]["search"]
            ids = [hit["title"] for hit in hits]
        else:
            language = "uk" if re.search("[А-Яа-яІіЇїЄєҐґ]", term) else "en"
            hits = fetch("www.wikidata", action="wbsearchentities", language=language,
                         search=term, limit=10)["search"]
            ids = [hit["id"] for hit in hits]
            if "|" not in term:
                titles.append(term)
        found.update(ids)
    for start in range(0, len(titles), 50):
        items = fetch("www.wikidata", action="wbgetentities", sites="ukwiki",
                      titles="|".join(titles[start:start+50]), props="info")["entities"]
        found.update(key for key in items if key.startswith("Q"))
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


class Rendered(HTMLParser):
    def __init__(self):
        super().__init__()
        self.notes = set()
        self.citations = []
        self.boxes = 0

    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        classes = (values.get("class") or "").split()
        if tag == "table" and "infobox" in classes:
            self.boxes += 1
        if any(c in ("error", "scribunto-error", "mw-ext-cite-error") for c in classes):
            print("Render error:", *classes)
        anchor = values.get("id") or ""
        if anchor.startswith("cite_note"):
            self.notes.add(anchor)
        href = values.get("href") or ""
        if href.startswith("#cite_note"):
            self.citations.append(unquote(href[1:]))


def inspect_render(parsed):
    html = Rendered()
    html.feed(parsed["text"])
    html.close()
    print("Infoboxes:", html.boxes, "footnotes:", len(html.notes),
          "citations:", len(html.citations))
    for target in sorted(set(html.citations) - html.notes):
        print("Broken citation:", target)
    titles = [link["title"] for link in parsed["links"] if link["ns"] == 0 and link.get("exists")]
    for start in range(0, len(titles), 50):
        pages = fetch("uk.wikipedia", action="query", redirects=1, prop="pageprops",
                      ppprop="disambiguation", titles="|".join(titles[start:start+50]))
        for target in pages["query"]["pages"]:
            if "disambiguation" in target.get("pageprops", {}):
                print("Disambiguation:", target["title"])


ua, command, *args = sys.argv[1:]
if command == "duplicates" and not args:
    sys.exit("Expected a QID")
if command == "backlinks":
    if len(args) != 2:
        sys.exit("Usage: backlinks LANG TITLE")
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
    resolved = {}
    for start in range(0, len(matches), 50):
        for other in entities(matches[start:start+50]):
            if other["id"] != item["id"]:
                resolved[other["id"]] = other
    print("Possible matches for human review:", len(resolved))
    for other in resolved.values():
        describe(other)
elif command == "link":
    if (len(args) != 3 or args[0] != "uk" or not args[1].strip() or "|" in args[1]
            or not re.fullmatch("Q[1-9][0-9]*", args[2])):
        sys.exit("Usage: link uk TITLE QID")
    _, title, expected = args
    page, = fetch("uk.wikipedia", action="query", titles=title, redirects=1,
                  prop="pageprops", ppprop="wikibase_item|disambiguation")["query"]["pages"]
    props = page.get("pageprops", {})
    if "missing" in page or "invalid" in page or "disambiguation" in props:
        sys.exit("Missing, invalid or ambiguous target: " + title)
    actual = props.get("wikibase_item")
    if actual != expected:
        sys.exit(f"Unverified: {page['title']} expected {expected}, found {actual or 'no item'}")
    print("MATCH:", page["title"], actual)
elif command == "verify":
    if len(args) != 3 or args[0] != "uk" or "|" in args[1]:
        sys.exit("Usage: verify uk TITLE QID")
    _, title, qid = args
    item, = entities([qid])
    page, = fetch("uk.wikipedia", action="query", titles=title, redirects=1,
                  prop="info|flagged|pageprops", ppprop="wikibase_item")["query"]["pages"]
    if "missing" in page or "invalid" in page:
        sys.exit("Missing or invalid page: " + title)
    latest = page["lastrevid"]
    stable = page.get("flagged", {}).get("stable_revid", 0)
    patrol = "unconfirmed"
    if latest > 0 and stable > 0:
        patrol = "patrolled" if latest == stable else "pending"
    print("Published:", page["title"], "latest:", latest, "stable:", stable or "unknown", patrol)
    parsed = fetch("uk.wikipedia", action="parse", pageid=page["pageid"],
                   prop="revid|text|properties|categories|links")["parse"]
    if parsed["revid"] != latest or parsed["title"] != page["title"]:
        sys.exit("Page changed during verification. Check again.")
    cached = page.get("pageprops", {}).get("wikibase_item")
    rendered = parsed["properties"].get("wikibase_item")
    reverse = item["sitelinks"].get("ukwiki", {}).get("title")
    print("Wikidata:", qid, "resolved:", item["id"], "ukwiki:", reverse,
          "pageprops:", cached, "rendered:", rendered)
    categories = [c["category"] for c in parsed["categories"] if not c.get("hidden")]
    print("Visible categories:", ", ".join(categories) or "none")
    for link in parsed["links"]:
        if link["ns"] == 0 and not link.get("exists"):
            print("Red link:", link["title"])
    inspect_render(parsed)
    if reverse is None and cached is None and rendered is None:
        sys.exit("No ukwiki sitelink or article item detected. Check identity before requesting linkage.")
    if reverse != page["title"] or rendered != item["id"] or cached not in (None, rendered):
        sys.exit("Wikidata mismatch or propagation delay")
