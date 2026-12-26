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
