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
  *blcontinue=next*) echo '{"query":{"backlinks":[{"title":"Вільям Егглстон"}]}}' ;;
  *bltitle=The+Webb+School*) test ! -f "$0.seen" || exit 1; touch "$0.seen"; echo '{"continue":{"blcontinue":"next"},"query":{"backlinks":[{"title":"Аллен Стіл"}]}}' ;;
  *) printenv RESPONSE ;;
esac
STUB
[ "$(sh "$wiki" backlinks uk "The Webb School")" = "$(printf 'Аллен Стіл\nВільям Егглстон')" ]
if sh "$wiki" backlinks 'uk/other' Test 2>/dev/null; then exit 1; fi
