#!/usr/bin/env bash
# pr-review-state.sh: read a PR's review-bot state once (or until it settles) and print it as JSON.
#
# Shared by every review loop in olko-github-pr (codexloop, geminiloop, copilotloop,
# coderabbitloop, qodoloop). Each skill ships its own copy so it works on every adapter;
# tests/test-pr-review-state.sh fails if the copies drift apart.
#
# The loops decide "done" from this output, never from their own memory of what they resolved:
#   clean     every --bot has acted on the current head AND no bot thread is unresolved
#   findings  at least one unresolved thread from any bot (target or not): work to do
#   pending   some --bot has not acted on the current head yet
#
# Codex exact-head proof is a head review or its official completed receipt. Other bots may use
# non-progress comments or non-👀 reactions as activity; those signals do not prove Codex reviewed the head.
#   limited   a --bot posted a rate-limit / paused notice after the current head
set -euo pipefail

usage() {
  cat >&2 <<'EOF'
usage: pr-review-state.sh --repo OWNER/REPO --pr N --bot REGEX [--bot REGEX ...]
                          [--since ISO8601] [--wait SECONDS] [--settle SECONDS] [--interval SECONDS]

  --bot       case-insensitive regex matched against the bare bot login (GraphQL drops "[bot]"),
              e.g. codex, gemini-code-assist, copilot, coderabbitai, qodo-code-review. Repeatable:
              every --bot must have acted on the current head before the verdict can be "clean".
  --since     when the current head was pushed (date -u +%Y-%m-%dT%H:%M:%SZ, taken before the push).
              Bot activity counts for the head only if it happened after max(head commit date, since).
  --wait      poll until every --bot has acted on the current head (or posted a limit notice), or
              SECONDS pass (default 0: read once). Open threads do not end the wait early, so threads
              left open on purpose cannot make a fresh push look reviewed.
  --settle    once "clean", wait SECONDS and read again, so a late comment is not missed
              (default 60 when --wait is set, else 0).
  --interval  seconds between polls (default 20).

exit: 0 clean, 10 findings, 20 pending, 30 limited, 40 closed/merged, 2 usage, 1 error
EOF
  exit 2
}

REPO="" PR="" SINCE="" WAIT=0 SETTLE="" INTERVAL=20
BOTS=()
while [ $# -gt 0 ]; do
  case "$1" in
    --repo) REPO="${2:-}"; shift 2 ;;
    --pr) PR="${2:-}"; shift 2 ;;
    --bot) BOTS+=("${2:-}"); shift 2 ;;
    --since) SINCE="${2:-}"; shift 2 ;;
    --wait) WAIT="${2:-}"; shift 2 ;;
    --settle) SETTLE="${2:-}"; shift 2 ;;
    --interval) INTERVAL="${2:-}"; shift 2 ;;
    -h|--help) usage ;;
    *) echo "unknown argument: $1" >&2; usage ;;
  esac
done
[ -n "$REPO" ] && [ -n "$PR" ] && [ "${#BOTS[@]}" -gt 0 ] || usage
case "$REPO" in */*) ;; *) usage ;; esac
[ -n "$SETTLE" ] || { [ "$WAIT" -gt 0 ] && SETTLE=60 || SETTLE=0; }
OWNER="${REPO%%/*}" NAME="${REPO#*/}"
BOTS_JSON=$(printf '%s\n' "${BOTS[@]}" | jq -R . | jq -s .)
STATE_TMP_DIR=$(mktemp -d "${TMPDIR:-/tmp}/pr-review-state.XXXXXX")
trap 'rm -rf -- "$STATE_TMP_DIR"' EXIT

QUERY='query($owner:String!,$name:String!,$pr:Int!,$cursor:String,$commentCursor:String){
  repository(owner:$owner,name:$name){ pullRequest(number:$pr){
    headRefOid state isDraft merged
    commits(last:1){ nodes{ commit{ oid committedDate } } }
    reviews(last:100){ nodes{ author{ login __typename } commit{ oid } submittedAt body } }
    comments(last:100,before:$commentCursor){
      pageInfo{ hasPreviousPage startCursor }
      nodes{ author{ login __typename } createdAt updatedAt body }
    }
    reactions(last:50){ nodes{ content createdAt user{ login } } }
    reviewThreads(first:100, after:$cursor){
      pageInfo{ hasNextPage endCursor }
      nodes{ id isResolved isOutdated path line
        comments(first:1){ nodes{ databaseId url author{ login __typename } body } } }
    }
  } }
}'
THREAD_QUERY='query($owner:String!,$name:String!,$pr:Int!,$cursor:String){
  repository(owner:$owner,name:$name){ pullRequest(number:$pr){
    reviewThreads(first:100,after:$cursor){
      pageInfo{ hasNextPage endCursor }
      nodes{ id isResolved isOutdated path line
        comments(first:1){ nodes{ databaseId url author{ login __typename } body } } }
    }
  } }
}'

receipt_exists() {
  jq -n -e --arg head "$1" --slurpfile comments "$2" '
    any($comments[0][]; ((.author.login // "") == "chatgpt-codex-connector" or (.author.login // "") == "codex")
      and (.author.__typename // "") == "Bot"
      and (([.body | split("\n")[] | sub("\r$"; "")
        | select(startswith("<!-- codex-review-state:v1 ") and endswith(" -->"))
        | .[("<!-- codex-review-state:v1 " | length):-(" -->" | length)]]) as $markers
        | (if ($markers | length) == 1 then (try ($markers[0] | fromjson) catch null) else null end) as $receipt
        | try (
            ($receipt.code_review.commit_sha // "") == $head
            and (($receipt.code_review.commit_sha // "") | test("^[0-9a-f]{40}$"))
            and $receipt.code_review.status == "completed"
            and ($receipt.code_review.has_any_findings == true or $receipt.code_review.has_any_findings == false)
            and $receipt.code_review.has_unresolved_findings == false
          ) catch false
      ))
  ' <<<"$2" >/dev/null
}

read_threads() {
  local output_file="$1" cursor=null page next
  printf '[]\n' > "$output_file"
  while :; do
    page=$(gh api graphql -f query="$THREAD_QUERY" -f owner="$OWNER" -f name="$NAME" \
      -F pr="$PR" -F cursor="$cursor")
    jq -c --slurpfile acc "$output_file" '$acc[0] + .data.repository.pullRequest.reviewThreads.nodes' \
      <<<"$page" > "$output_file.next"
    mv "$output_file.next" "$output_file"
    cursor=$(jq -r '.data.repository.pullRequest.reviewThreads.pageInfo.endCursor // "null"' <<<"$page")
    next=$(jq -r '.data.repository.pullRequest.reviewThreads.pageInfo.hasNextPage' <<<"$page")
    [ "$next" = "true" ] || break
  done
}

# Read all review threads and enough recent comments, then confirm PR state stayed fixed.
read_state() {
  local cursor comment_cursor page first latest_pr snapshot_pr attempt threads_next comments_next
  local threads_done comments_done codex_requested threads_match pr_match thread_paginated
  local threads_file comments_file verified_threads_file
  threads_file="$STATE_TMP_DIR/threads.json"
  comments_file="$STATE_TMP_DIR/comments.json"
  verified_threads_file="$STATE_TMP_DIR/verified-threads.json"
  codex_requested=$(jq -r 'any(.[]; . as $re | (["chatgpt-codex-connector", "codex"] | any(.[]; test($re; "i"))))' <<<"$BOTS_JSON")
  for attempt in 1 2 3; do
    cursor=null comment_cursor=null first=""
    threads_done=false comments_done=false thread_paginated=false threads_match=true
    printf '[]\n' > "$threads_file"
    printf '[]\n' > "$comments_file"
    while :; do
      page=$(gh api graphql -f query="$QUERY" -f owner="$OWNER" -f name="$NAME" \
        -F pr="$PR" -F cursor="$cursor" -F commentCursor="$comment_cursor")
      [ -n "$first" ] || first="$page"
      if [ "$threads_done" = false ]; then
        jq -c --slurpfile acc "$threads_file" \
          '$acc[0] + .data.repository.pullRequest.reviewThreads.nodes' <<<"$page" > "$threads_file.next"
        mv "$threads_file.next" "$threads_file"
        cursor=$(jq -r '.data.repository.pullRequest.reviewThreads.pageInfo.endCursor // "null"' <<<"$page")
        threads_next=$(jq -r '.data.repository.pullRequest.reviewThreads.pageInfo.hasNextPage' <<<"$page")
        [ "$threads_next" = "true" ] && thread_paginated=true
        [ "$threads_next" = "true" ] || threads_done=true
      fi
      if [ "$comments_done" = false ]; then
        jq -c --slurpfile acc "$comments_file" \
          '$acc[0] + .data.repository.pullRequest.comments.nodes' <<<"$page" > "$comments_file.next"
        mv "$comments_file.next" "$comments_file"
        comment_cursor=$(jq -r '.data.repository.pullRequest.comments.pageInfo.startCursor // "null"' <<<"$page")
        comments_next=$(jq -r '.data.repository.pullRequest.comments.pageInfo.hasPreviousPage' <<<"$page")
        [ "$comments_next" = "true" ] || comments_done=true
        if [ "$codex_requested" = false ] || receipt_exists "$(jq -r '.data.repository.pullRequest.headRefOid' <<<"$first")" "$comments_file"; then
          comments_done=true
        fi
      fi
      [ "$threads_done" = true ] && [ "$comments_done" = true ] && break
    done

    if [ "$thread_paginated" = true ]; then
      read_threads "$verified_threads_file"
      if ! jq -n -e --slurpfile original "$threads_file" --slurpfile verified "$verified_threads_file" \
        '$original[0] == $verified[0]' >/dev/null; then
        threads_match=false
      fi
    fi
    snapshot_pr=$(jq -c '.data.repository.pullRequest | {headRefOid,state,isDraft,merged}' <<<"$first")
    latest_pr=$(gh api graphql -f query='query($owner:String!,$name:String!,$pr:Int!){repository(owner:$owner,name:$name){pullRequest(number:$pr){headRefOid state isDraft merged}}}' \
      -f owner="$OWNER" -f name="$NAME" -F pr="$PR" | jq -c '.data.repository.pullRequest | {headRefOid,state,isDraft,merged}')
    pr_match=true
    if ! jq -n -e --argjson snapshot "$snapshot_pr" --argjson latest "$latest_pr" \
      '$snapshot == $latest' >/dev/null; then
      pr_match=false
    fi
    if [ "$pr_match" = true ] && [ "$threads_match" = true ]; then
      break
    fi
    if [ "$attempt" = 3 ]; then
      echo "PR head, lifecycle or review threads changed during pagination; retry limit reached" >&2
      return 1
    fi
  done

  jq -c --argjson bots "$BOTS_JSON" --slurpfile threads "$threads_file" \
    --slurpfile all_comments "$comments_file" --arg since "$SINCE" '
    .data.repository.pullRequest as $p
    | $p.headRefOid as $head
    | ([$p.commits.nodes[0].commit.committedDate // "", $since] | max) as $after
    | def matches($login): any($bots[]; . as $re | ($login // "") | test($re; "i"));
      def isbot($a): ($a.__typename // "User") != "User";
      def progress: test("busy working|in progress|currently processing|currently reviewing|\\*\\*(running|queued)\\*\\*"; "i");
      def limited: test("review limit reached|reached your (pr )?review limit|reviews are paused|rate limit (exceeded|reached)|been rate[- ]limited"; "i");
    [ $bots[] as $re
      | (["chatgpt-codex-connector", "codex"] | any(.[]; test($re; "i"))) as $is_codex
      | ($p.reviews.nodes  | map(select((.author.login // "") | test($re; "i")))) as $revs
      | ($all_comments[0] | map(select((.author.login // "") | test($re; "i")))) as $coms
      | ($coms | map(select(.updatedAt >= $after))) as $fresh
      | ($all_comments[0] | map(select(
          $is_codex
          and ((.author.login // "") == "chatgpt-codex-connector" or (.author.login // "") == "codex")
          and (.author.__typename // "") == "Bot"
          and (([.body | split("\n")[] | sub("\r$"; "")
            | select(startswith("<!-- codex-review-state:v1 ") and endswith(" -->"))
            | .[("<!-- codex-review-state:v1 " | length):-(" -->" | length)]]) as $markers
            | (if ($markers | length) == 1 then (try ($markers[0] | fromjson) catch null) else null end) as $receipt
            | try (
                ($receipt.code_review.commit_sha // "") == $head
                and (($receipt.code_review.commit_sha // "") | test("^[0-9a-f]{40}$"))
                and $receipt.code_review.status == "completed"
                and ($receipt.code_review.has_any_findings == true or $receipt.code_review.has_any_findings == false)
                and $receipt.code_review.has_unresolved_findings == false
              ) catch false
          )
        ))) as $receipts
      | ($p.reactions.nodes | map(select(((.user.login // "") | test($re; "i"))
                                         and .content != "EYES" and .createdAt >= $after))) as $reacts
      | {
          bot: $re,
          reviewed_head: (any($revs[]; .commit.oid == $head) or ($receipts | length) > 0),
          activity_after_head: (any($fresh[]; (.body | progress) | not)
                                or ($reacts | length) > 0),
          limited: any($fresh[]; .body | limited)
        }
      | .acted_on_head = (if $is_codex then .reviewed_head
                         else (.reviewed_head or .activity_after_head) end)
    ] as $per_bot
    | [ $threads[0][] | select(.isResolved | not)
        | .comments.nodes[0] as $c
        | {
            thread_id: .id, comment_id: $c.databaseId, url: $c.url,
            author: $c.author.login, is_bot: isbot($c.author), is_target: matches($c.author.login),
            path, line, outdated: .isOutdated,
            excerpt: (($c.body // "") | gsub("\\s+"; " ") | .[0:160])
          } ] as $open
    | ($open | map(select(.is_bot))) as $open_bot
    | {
        head: $head,
        pr: {state: $p.state, is_draft: $p.isDraft, merged: $p.merged},
        head_after: $after,
        bots: $per_bot,
        unresolved: $open,
        counts: {
          target: ($open_bot | map(select(.is_target)) | length),
          other_bots: ($open_bot | map(select(.is_target | not)) | length),
          humans: ($open | map(select(.is_bot | not)) | length)
        },
        verdict: (
          if $p.merged or $p.state == "MERGED" then "merged"
          elif $p.state != "OPEN" then "closed"
          elif any($per_bot[]; .limited) then "limited"
          elif ($open_bot | length) > 0 then "findings"
          elif any($per_bot[]; .acted_on_head | not) then "pending"
          else "clean" end)
      }' <<<"$first"
}

exit_for() {
  case "$1" in
    clean) echo 0 ;; findings) echo 10 ;; pending) echo 20 ;; limited) echo 30 ;;
    closed|merged) echo 40 ;; *) echo 1 ;;
  esac
}

deadline=$(( SECONDS + WAIT ))
state=$(read_state)
verdict=$(jq -r .verdict <<<"$state")
waiting() {
  jq -e '.pr.state == "OPEN" and (.pr.merged | not) and .verdict != "limited" and any(.bots[]; .acted_on_head | not)' \
    >/dev/null <<<"$state"
}
while :; do
  if waiting && [ "$SECONDS" -lt "$deadline" ]; then
    sleep "$INTERVAL"
  elif [ "$verdict" = "clean" ] && [ "$SETTLE" -gt 0 ]; then
    # Clean once is not clean: bots post a review, then a second bot or a follow-up lands.
    sleep "$SETTLE"
    SETTLE=0
  else
    break
  fi
  state=$(read_state)
  verdict=$(jq -r .verdict <<<"$state")
done

printf '%s\n' "$state"
exit "$(exit_for "$verdict")"
