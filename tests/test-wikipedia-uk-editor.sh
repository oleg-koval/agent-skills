#!/bin/sh
set -eu
wiki=plugins/olko-creative/skills/wikipedia-uk-editor/scripts/wiki.sh
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
printf '%s\n' '#!/bin/sh' 'printenv RESPONSE' > "$tmp/curl"
chmod +x "$tmp/curl"
export PATH="$tmp:$PATH"
export RESPONSE='{"entities":{"Q42":{"sitelinks":{"ukwiki":{"title":"Дуглас Адамс"}}}}}'
[ "$(sh "$wiki" sitelink Q42)" = 'Дуглас Адамс' ]
# A merged QID returns the target entity under its own ID.
[ "$(sh "$wiki" sitelink Q1)" = 'Дуглас Адамс' ]
RESPONSE='{"error":{"info":"API unavailable"}}'
if error=$(sh "$wiki" sitelink Q42 2>&1); then exit 1; fi
[ "$error" = 'API unavailable' ]
if sh "$wiki" sitelink 'Q42|Q1' 2>/dev/null; then exit 1; fi
RESPONSE='{"entities":{"Q42":{"sitelinks":{}}}}'
[ "$(sh "$wiki" sitelink Q42)" = 'NO UKWIKI SITELINK' ]
RESPONSE='{"query":{"pages":[{"title":"Test","lastrevid":8,"flagged":{"stable_revid":7},"pageprops":{"wikibase_item":"Q42"}}]}}'
info=$(sh "$wiki" info uk Test)
for field in 'item   : Q42' 'latest : 8' 'stable : 7'; do
    echo "$info" | grep -Fxq "$field"
done
RESPONSE='{"query":{"pages":[{"title":"Test","lastrevid":8}]}}'
sh "$wiki" info uk Test | grep -Fxq 'stable : unknown'
sh "$wiki" langlink en Test uk | grep -q '^NO LANGLINK:'
cat > "$tmp/curl" <<'STUB'
#!/bin/sh
case "$*" in
  *srsearch=haswbstatement%3A%22P356%3D10.1016%2FS0140-6736%2820%2930183-5%22'&'*) echo '{"query":{"search":[{"title":"Q83767469"}]}}' ;;
  *srsearch=haswbstatement%3A%22P12338%3D301163%22'&'*) echo '{"query":{"search":[{"title":"Q135358437"}]}}' ;;
  *blcontinue=next*) echo '{"query":{"backlinks":[{"title":"Вільям Егглстон"}]}}' ;;
  *bltitle=The+Webb+School*) test ! -f "$0.seen" || exit 1; touch "$0.seen"; echo '{"continue":{"blcontinue":"next"},"query":{"backlinks":[{"title":"Аллен Стіл"}]}}' ;;
  *) printenv RESPONSE ;;
esac
STUB
[ "$(sh "$wiki" backlinks uk "The Webb School")" = "$(printf 'Аллен Стіл\nВільям Егглстон')" ]
if sh "$wiki" backlinks 'uk/other' Test 2>/dev/null; then exit 1; fi
RESPONSE='{"search":[{"id":"Q137899122"}],"entities":{}}'
[ "$(sh "$wiki" candidates 'P356=10.1016/S0140-6736(20)30183-5')" = Q83767469 ]
[ "$(sh "$wiki" candidates "Дар'я Бірюк" "Dasha Biriuk" P12338=301163)" = "$(printf 'Q135358437\nQ137899122')" ]
if sh "$wiki" candidates "P356=" 2>/dev/null; then exit 1; fi
RESPONSE='{"error":{"info":"rate limited"}}'
if sh "$wiki" candidates "Dasha Biriuk" 2>/dev/null; then exit 1; fi
RESPONSE='{"entities":{"Q135358437":{"id":"Q135358437","labels":{"en":{"value":"Daria Biriuk"}},"descriptions":{},"aliases":{"en":[{"value":"Dasha Biriuk"}]},"claims":{},"sitelinks":{}}},"search":[{"id":"Q135358437"}]}'
sh "$wiki" duplicates Q137899122 | grep -Fxq 'Possible matches for human review: 0'
if sh "$wiki" duplicates 'Q1|Q2' 2>/dev/null; then exit 1; fi
cat > "$tmp/curl" <<'STUB'
#!/bin/sh
case "$*" in
  *ids=Q137899122*) echo '{"entities":{"Q137899122":{"id":"Q137899122","labels":{"en":{"value":"Dasha Biriuk"}},"descriptions":{},"claims":{},"sitelinks":{}}}}' ;;
  *search=Dasha*) echo '{"search":[{"id":"Q137899122"}]}' ;;
  *) printenv RESPONSE ;;
esac
STUB
sh "$wiki" duplicates Q135358437 | grep -q '^Q137899122 Dasha Biriuk'
RESPONSE='{"entities":{"Q6473203":{"id":"Q6473203","sitelinks":{"ukwiki":{"title":"The Webb School"}}}},
"query":{"pages":[{"title":"The Webb School","pageid":1,"lastrevid":8}]},
"parse":{"title":"The Webb School","revid":8,"text":"","properties":{"wikibase_item":"Q6473203"},
"categories":[{"category":"hidden","hidden":true},{"category":"Education"}],"links":[{"ns":0,"title":"Missing"}]}}'
verify() { sh "$wiki" verify uk 'The Webb School' Q6473203; }
linked=$RESPONSE
RESPONSE='{"entities":{"Q6473203":{"id":"Q6473203","sitelinks":{}}},"query":{"pages":[{"title":"The Webb School","pageid":1,"lastrevid":8}]},"parse":{"title":"The Webb School","revid":8,"text":"","properties":{},"categories":[],"links":[]}}'
if report=$(verify 2>&1); then exit 1; fi
echo "$report" | grep -Fq 'No ukwiki sitelink'
RESPONSE=$linked
link() { sh "$wiki" link uk 'The Webb School' Q6473203; }
if link >/dev/null 2>&1; then exit 1; fi
RESPONSE='{"query":{"pages":[{"title":"Resolved","pageprops":{"wikibase_item":"Q6473203"}}]}}'
[ "$(link)" = 'MATCH: Resolved Q6473203' ]
for props in '"wikibase_item":"Q1"' '"wikibase_item":"Q6473203","disambiguation":""'; do
    RESPONSE="{\"query\":{\"pages\":[{\"title\":\"Resolved\",\"pageprops\":{$props}}]}}"
    if link >/dev/null 2>&1; then exit 1; fi
done
RESPONSE=$linked
report=$(verify)
for field in 'stable: unknown unconfirmed' 'Visible categories: Education' 'Red link: Missing'; do
    echo "$report" | grep -Fq "$field"
done
RESPONSE=$(echo "$RESPONSE" | sed 's/"pageid":1/"pageid":1,"flagged":{"stable_revid":8}/')
verify | grep -Fq 'stable: 8 patrolled'
RESPONSE=$(echo "$RESPONSE" | sed 's/"wikibase_item":"Q6473203"/"wikibase_item":"Q1"/')
if verify >/dev/null 2>&1; then exit 1; fi
RESPONSE=$(printf '%s' "$RESPONSE" | python3 -c '
import sys,json
d=json.load(sys.stdin)
d["parse"].update(properties={"wikibase_item":"Q6473203"}, text="""<table class="infobox"></table>
<a href="#cite_note-x">1</a><li id="cite&#95;note-x"></li><a href="#cite_note-y">2</a>
<span class="error mw-ext-cite-error"></span>""")
d["parse"]["links"].append({"ns":0,"title":"Webb","exists":True})
d["query"]["pages"][0]["pageprops"]={"disambiguation":""}
print(json.dumps(d))')
report=$(verify)
for field in 'Infoboxes: 1 footnotes: 1 citations: 2' 'Broken citation: cite_note-y' 'Render error:' 'Disambiguation:'; do
    echo "$report" | grep -Fq "$field"
done
RESPONSE='{"search":[],"entities":{"Q6473203":{"id":"Q6473203"}}}'
[ "$(sh "$wiki" candidates "The Webb School")" = Q6473203 ]
RESPONSE='{"search":[{"id":"Q9"}],"entities":{"Q135358437":{"id":"Q135358437","labels":{"en":{"value":"Daria Biriuk"}},"descriptions":{},"aliases":{},"claims":{},"sitelinks":{}}}}'
sh "$wiki" duplicates Q135358437 | grep -Fxq 'Possible matches for human review: 0'
