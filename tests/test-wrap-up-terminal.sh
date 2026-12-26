#!/bin/sh
set -eu
for skill in plugins/olko-reflection/skills/wrap-up/SKILL.md adapters/*/olko-reflection/skills/wrap-up/SKILL.md; do
  for term in '→ <owner and action>' 'request_user_input' AskUserQuestion wrap_up_choice 'Reply with a number or label' 'Finish without follow-up' 'silence or dismissal authorizes nothing'; do
    grep -Fq "$term" "$skill" || { echo "Missing $term in $skill" >&2; exit 1; }
  done
  if grep -Fq 'Close here' "$skill"; then exit 1; fi
done
