#!/bin/sh
# Tests for the shared pr-review-state.sh used by the review-bot loops.
# A fake `gh` serves GraphQL pages from fixtures, one response per call, so the
# verdict logic, thread pagination, and the wait/settle loop run without the network.
set -eu

ROOT="$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)"
SKILLS="$ROOT/plugins/olko-github-pr/skills"
SCRIPT="$SKILLS/codexloop/scripts/pr-review-state.sh"
TEST_ROOT="$(mktemp -d "${TMPDIR:-/tmp}/pr-review-state-test.XXXXXX")"
trap 'rm -rf "$TEST_ROOT"' EXIT

fail() { echo "FAIL: $*" >&2; exit 1; }

# Generic reviewer loops retain a shared, provider-neutral implementation.
for loop in geminiloop copilotloop coderabbitloop qodoloop; do
    copy="$SKILLS/$loop/scripts/pr-review-state.sh"
    [ -x "$copy" ] || fail "$loop is missing an executable scripts/pr-review-state.sh"
    cmp -s "$SKILLS/geminiloop/scripts/pr-review-state.sh" "$copy" \
        || fail "$loop/scripts/pr-review-state.sh differs from the generic reviewer copy"
    for host in claude cursor grok; do
        cmp -s "$copy" "$ROOT/adapters/$host/olko-github-pr/skills/$loop/scripts/pr-review-state.sh" \
            || fail "$loop adapter differs from its plugin source: $host"
    done
done

# Codex alone accepts its official exact-head machine receipt; all host adapters must match it.
for host in claude cursor grok; do
    copy="$ROOT/adapters/$host/olko-github-pr/skills/codexloop/scripts/pr-review-state.sh"
    [ -x "$copy" ] || fail "missing executable Codexloop adapter: $copy"
    cmp -s "$SCRIPT" "$copy" || fail "Codexloop adapter differs from its plugin source: $copy"
done

mkdir -p "$TEST_ROOT/bin"
cat > "$TEST_ROOT/bin/gh" <<'EOF'
#!/bin/sh
# Cursor fixtures are selected by GraphQL cursor; other fixtures are served by call order.
query= cursor=null comment_cursor=null
while [ $# -gt 0 ]; do
  case "$1" in
    -f) case "$2" in query=*) query=${2#query=} ;; esac; shift 2 ;;
    -F) case "$2" in cursor=*) cursor=${2#cursor=} ;; commentCursor=*) comment_cursor=${2#commentCursor=} ;; esac; shift 2 ;;
    *) shift ;;
  esac
done
if [ -f "$FAKE_GH_DIR/cursor-map" ]; then
  case "$query" in
    *'comments(last:100'*)
      if [ "$cursor" = null ] && [ "$comment_cursor" = null ]; then
        run=$(cat "$FAKE_GH_DIR/primary-run" 2>/dev/null || echo 0)
        run=$((run + 1))
        echo "$run" > "$FAKE_GH_DIR/primary-run"
        echo "$run" > "$FAKE_GH_DIR/current-run"
      else
        run=$(cat "$FAKE_GH_DIR/current-run")
      fi
      f="$FAKE_GH_DIR/primary-$cursor-$comment_cursor-$run.json"
      [ -f "$f" ] || f="$FAKE_GH_DIR/primary-$cursor-$comment_cursor.json"
      ;;
    *'reviewThreads(first:100'*)
      f="$FAKE_GH_DIR/threads-$cursor.json"
      [ ! -f "$FAKE_GH_DIR/close-during-thread-read" ] || touch "$FAKE_GH_DIR/threads-read"
      ;;
    *)
      f="$FAKE_GH_DIR/head.json"
      [ ! -f "$FAKE_GH_DIR/threads-read" ] || [ ! -f "$FAKE_GH_DIR/head-after-threads.json" ] \
        || f="$FAKE_GH_DIR/head-after-threads.json"
      ;;
  esac
  [ -f "$f" ] || { echo "missing cursor fixture for cursor=$cursor commentCursor=$comment_cursor" >&2; exit 1; }
  cat "$f"
  exit
fi
n=$(cat "$FAKE_GH_DIR/count" 2>/dev/null || echo 0)
n=$((n + 1))
echo "$n" > "$FAKE_GH_DIR/count"
f="$FAKE_GH_DIR/$n.json"
[ -f "$f" ] || f=$(ls "$FAKE_GH_DIR"/*.json | sort -V | tail -1)
cat "$f"
EOF
chmod +x "$TEST_ROOT/bin/gh"

HEAD=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
OLD=bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb

# page HAS_NEXT REVIEWS COMMENTS THREADS [REACTIONS] -> one GraphQL response
page_head() {
    jq -n --arg head "$1" --argjson next "$2" --argjson reviews "$3" \
        --argjson comments "$4" --argjson threads "$5" --argjson reactions "${6:-[]}" \
        --arg state "${7:-OPEN}" --argjson is_draft "${8:-false}" --argjson merged "${9:-false}" '{data:{repository:{pullRequest:{
          headRefOid:$head,
          state:$state,isDraft:$is_draft,merged:$merged,
          commits:{nodes:[{commit:{oid:$head, committedDate:"2026-10-12T10:00:00Z"}}]},
          reviews:{nodes:$reviews}, comments:{pageInfo:{hasPreviousPage:false,startCursor:"comments-start"},nodes:$comments}, reactions:{nodes:$reactions},
          reviewThreads:{pageInfo:{hasNextPage:$next, endCursor:"c1"}, nodes:$threads}}}}}'
}
page() { page_head "$HEAD" "$@"; }
comment_page() { # HAS_PREVIOUS COMMENTS [THREADS] [CURSOR]
    jq -n --arg head "$HEAD" --argjson next "$1" --argjson comments "$2" --argjson threads "${3:-[]}" \
      --arg cursor "${4:-comments-next}" '{data:{repository:{pullRequest:{
      headRefOid:$head,state:"OPEN",isDraft:false,merged:false,
      commits:{nodes:[{commit:{oid:$head, committedDate:"2026-10-12T10:00:00Z"}}]},
      reviews:{nodes:[]}, comments:{pageInfo:{hasPreviousPage:$next,startCursor:(if $next then $cursor else "comments-start" end)},nodes:$comments},
      reactions:{nodes:[]}, reviewThreads:{pageInfo:{hasNextPage:false,endCursor:"threads-end"},nodes:$threads}}}}}'
}
review() { # LOGIN COMMIT SUBMITTED
    printf '{"author":{"login":"%s","__typename":"Bot"},"commit":{"oid":"%s"},"submittedAt":"%s","body":""}' "$1" "$2" "$3"
}
comment() { # LOGIN TYPENAME UPDATED BODY
    printf '{"author":{"login":"%s","__typename":"%s"},"createdAt":"%s","updatedAt":"%s","body":"%s"}' "$1" "$2" "$3" "$3" "$4"
}
receipt_comment() { # LOGIN TYPENAME SHA STATUS ANY_FINDINGS UNRESOLVED
    jq -nc --arg login "$1" --arg typename "$2" --arg sha "$3" --arg status "$4" \
        --argjson findings "$5" --argjson unresolved "$6" \
        '{author:{login:$login,__typename:$typename},createdAt:"2026-10-12T10:06:00Z",updatedAt:"2026-10-12T10:06:00Z",body:("<!-- codex-pull-request-review-summary -->\n<!-- codex-review-state:v1 " + ({code_review:{commit_sha:$sha,status:$status,has_any_findings:$findings,has_unresolved_findings:$unresolved},security_review:{commit_sha:null,has_any_findings:null,has_unresolved_findings:null,status:null}}|tojson) + " -->\n\nCodex review summary.")}'
}
reaction() { # LOGIN CONTENT CREATED
    printf '{"content":"%s","createdAt":"%s","user":{"login":"%s"}}' "$2" "$3" "$1"
}
thread() { # ID RESOLVED LOGIN TYPENAME
    printf '{"id":"%s","isResolved":%s,"isOutdated":false,"path":"a.ts","line":1,"comments":{"nodes":[{"databaseId":1,"url":"u","author":{"login":"%s","__typename":"%s"},"body":"finding"}]}}' "$1" "$2" "$3" "$4"
}

# run NAME EXPECTED_EXIT EXPECTED_VERDICT [extra args]; fixtures already in $TEST_ROOT/NAME
run() {
    name=$1 want_exit=$2 want_verdict=$3
    shift 3
    set +e
    out=$(PATH="$TEST_ROOT/bin:$PATH" FAKE_GH_DIR="$TEST_ROOT/$name" \
        bash "$SCRIPT" --repo o/r --pr 7 --bot codex --interval 0 "$@" 2>"$TEST_ROOT/$name.err")
    code=$?
    set -e
    [ "$code" = "$want_exit" ] || { cat "$TEST_ROOT/$name.err" >&2; fail "$name: exit $code, want $want_exit"; }
    got=$(printf '%s' "$out" | jq -r .verdict)
    [ "$got" = "$want_verdict" ] || fail "$name: verdict $got, want $want_verdict"
    LAST_OUT=$out
}
fixture() { mkdir -p "$TEST_ROOT/$1"; }

# 1. Threads resolved but the bot only reviewed the OLD head: the old loops exited "done" here.
fixture stale
page false "[$(review chatgpt-codex-connector $OLD 2026-10-12T09:00:00Z)]" "[]" \
    "[$(thread t1 true chatgpt-codex-connector Bot)]" > "$TEST_ROOT/stale/1.json"
run stale 20 pending

# 2. Bot reviewed the current head and nothing is open: clean.
fixture clean
page false "[$(review chatgpt-codex-connector $HEAD 2026-10-12T10:05:00Z)]" "[]" \
    "[$(thread t1 true chatgpt-codex-connector Bot)]" > "$TEST_ROOT/clean/1.json"
run clean 0 clean
[ "$(printf '%s' "$LAST_OUT" | jq -r '.pr == {state:"OPEN",is_draft:false,merged:false}')" = true ] \
    || fail "clean: lifecycle fields were not returned"

# Closed or merged PRs are terminal; they never report clean or keep waiting for a silent reviewer.
fixture closed
page_head "$HEAD" false "[]" "[]" "[]" "[]" CLOSED false false > "$TEST_ROOT/closed/1.json"
run closed 40 closed --wait 2
[ "$(cat "$TEST_ROOT/closed/count")" = 2 ] || fail "closed: waited after the PR closed"
fixture merged
page_head "$HEAD" false "[]" "[]" "[]" "[]" MERGED false true > "$TEST_ROOT/merged/1.json"
run merged 40 merged --wait 2
[ "$(cat "$TEST_ROOT/merged/count")" = 2 ] || fail "merged: waited after the PR merged"

# Generic loops also stop on lifecycle changes, even with pending reviews or open findings.
for loop in geminiloop copilotloop coderabbitloop qodoloop; do
    SCRIPT="$SKILLS/$loop/scripts/pr-review-state.sh"
    for state in CLOSED MERGED; do
        name="${loop}_${state}"
        fixture "$name"
        merged=false verdict=closed
        [ "$state" != MERGED ] || { merged=true; verdict=merged; }
        page_head "$HEAD" false "[]" "[]" "[$(thread t1 false copilot Bot)]" "[]" "$state" false "$merged" \
            > "$TEST_ROOT/$name/1.json"
        run "$name" 40 "$verdict" --wait 2
        [ "$(cat "$TEST_ROOT/$name/count")" = 2 ] || fail "$name: waited after termination"
    done
    name="${loop}_moving_lifecycle"
    fixture "$name"
    page false "[]" "[]" "[]" > "$TEST_ROOT/$name/1.json"
    page_head "$HEAD" false "[]" "[]" "[]" "[]" CLOSED false false > "$TEST_ROOT/$name/2.json"
    cp "$TEST_ROOT/$name/2.json" "$TEST_ROOT/$name/3.json"
    run "$name" 40 closed
    [ "$(cat "$TEST_ROOT/$name/count")" = 4 ] || fail "$name: did not retry stale lifecycle"
done
SCRIPT="$SKILLS/codexloop/scripts/pr-review-state.sh"

# Lifecycle is checked after paginated thread verification, which can itself race with a close.
fixture lifecycle_during_threads
touch "$TEST_ROOT/lifecycle_during_threads/cursor-map"
touch "$TEST_ROOT/lifecycle_during_threads/close-during-thread-read"
page_head "$HEAD" true "[]" "[]" "[$(thread t1 true chatgpt-codex-connector Bot)]" "[]" OPEN false false \
    > "$TEST_ROOT/lifecycle_during_threads/primary-null-null-1.json"
page_head "$HEAD" false "[]" "[]" "[]" "[]" OPEN false false \
    > "$TEST_ROOT/lifecycle_during_threads/primary-c1-null-1.json"
cp "$TEST_ROOT/lifecycle_during_threads/primary-c1-null-1.json" \
    "$TEST_ROOT/lifecycle_during_threads/primary-c1-comments-start-1.json"
page_head "$HEAD" true "[]" "[]" "[$(thread t1 true chatgpt-codex-connector Bot)]" "[]" CLOSED false false \
    > "$TEST_ROOT/lifecycle_during_threads/primary-null-null-2.json"
page_head "$HEAD" false "[]" "[]" "[]" "[]" CLOSED false false \
    > "$TEST_ROOT/lifecycle_during_threads/primary-c1-null-2.json"
cp "$TEST_ROOT/lifecycle_during_threads/primary-c1-null-2.json" \
    "$TEST_ROOT/lifecycle_during_threads/primary-c1-comments-start-2.json"
page true "[]" "[]" "[$(thread t1 true chatgpt-codex-connector Bot)]" \
    > "$TEST_ROOT/lifecycle_during_threads/threads-null.json"
page false "[]" "[]" "[]" > "$TEST_ROOT/lifecycle_during_threads/threads-c1.json"
jq -n --arg head "$HEAD" '{data:{repository:{pullRequest:{headRefOid:$head,state:"OPEN",isDraft:false,merged:false}}}}' \
    > "$TEST_ROOT/lifecycle_during_threads/head.json"
jq -n --arg head "$HEAD" '{data:{repository:{pullRequest:{headRefOid:$head,state:"CLOSED",isDraft:false,merged:false}}}}' \
    > "$TEST_ROOT/lifecycle_during_threads/head-after-threads.json"
run lifecycle_during_threads 40 closed
[ "$(cat "$TEST_ROOT/lifecycle_during_threads/primary-run")" = 2 ] \
    || fail "lifecycle_during_threads: did not retry after lifecycle changed during thread verification"

# A receipt after large comment bodies is still found without crossing the OS argument-size limit.
fixture large_comments
touch "$TEST_ROOT/large_comments/cursor-map"
large_comments_page=$(jq -nc '[range(0;2) | {author:{login:"alice",__typename:"User"},
  createdAt:"2026-10-12T10:06:00Z",updatedAt:"2026-10-12T10:06:00Z",body:("x" * 50000)}]')
large_receipt=$(receipt_comment chatgpt-codex-connector Bot $HEAD completed false false | \
  jq -c '.body |= (("x" * 50000) + "\n" + .)')
large_receipt_page="[$large_receipt]"
comment_page true "$large_comments_page" "[]" > "$TEST_ROOT/large_comments/primary-null-null-1.json"
comment_page false "$large_receipt_page" "[]" > "$TEST_ROOT/large_comments/primary-threads-end-comments-next-1.json"
jq -n --arg head "$HEAD" '{data:{repository:{pullRequest:{headRefOid:$head,state:"OPEN",isDraft:false,merged:false}}}}' \
    > "$TEST_ROOT/large_comments/head.json"
run large_comments 0 clean

# 2a. The official machine receipt proves a completed, clean review of the exact full SHA.
fixture receiptclean
page false "[]" "[$(receipt_comment chatgpt-codex-connector Bot $HEAD completed false false)]" \
    "[$(thread t1 true chatgpt-codex-connector Bot)]" > "$TEST_ROOT/receiptclean/1.json"
run receiptclean 0 clean

# The documented codex[bot] login is also an official receipt author.
fixture official_codex_receipt
page false "[]" "[$(receipt_comment codex Bot $HEAD completed false false)]" "[]" \
    > "$TEST_ROOT/official_codex_receipt/1.json"
run official_codex_receipt 0 clean --bot '^codex$'

# An anchored codex login regex still requires exact-head proof, not a generic comment.
fixture anchored_codex_activity
page false "[]" "[$(comment codex Bot 2026-10-12T10:06:00Z "Codex review started") ]" "[]" \
    > "$TEST_ROOT/anchored_codex_activity/1.json"
run anchored_codex_activity 20 pending --bot '^codex$'
[ "$(printf '%s' "$LAST_OUT" | jq '.bots[1].activity_after_head and (.bots[1].acted_on_head | not)')" = true ] \
    || fail "anchored_codex_activity: generic codex activity counted as review"

# A Codex receipt cannot satisfy a second requested bot in codexloop's multi-bot mode.
fixture receipt_multibot
cp "$TEST_ROOT/receiptclean/1.json" "$TEST_ROOT/receipt_multibot/1.json"
run receipt_multibot 20 pending --bot gemini-code-assist
[ "$(printf '%s' "$LAST_OUT" | jq '.bots[0].reviewed_head and (.bots[1].reviewed_head | not) and (.bots[1].acted_on_head | not)')" = true ] \
    || fail "receipt_multibot: Codex receipt satisfied the Gemini reviewer"

# Receipts from the wrong author, a stale head, an active review, or unresolved findings are not proof.
for case in spoofed stale_receipt running_receipt unresolved_receipt receiptfindings receipt_user malformed_receipt malformed_schema duplicate_receipt; do fixture "$case"; done
page false "[]" "[$(receipt_comment someoneelse Bot $HEAD completed false false)]" "[]" > "$TEST_ROOT/spoofed/1.json"
page false "[]" "[$(receipt_comment chatgpt-codex-connector Bot $OLD completed false false)]" "[]" > "$TEST_ROOT/stale_receipt/1.json"
page false "[]" "[$(receipt_comment chatgpt-codex-connector Bot $HEAD running false false)]" "[]" > "$TEST_ROOT/running_receipt/1.json"
page false "[]" "[$(receipt_comment chatgpt-codex-connector Bot $HEAD completed true false)]" \
    "[$(thread resolved-finding true chatgpt-codex-connector Bot)]" > "$TEST_ROOT/receiptfindings/1.json"
run receiptfindings 0 clean
page false "[]" "[$(receipt_comment chatgpt-codex-connector Bot $HEAD completed false true)]" "[]" > "$TEST_ROOT/unresolved_receipt/1.json"
page false "[]" "[$(receipt_comment chatgpt-codex-connector User $HEAD completed false false)]" "[]" > "$TEST_ROOT/receipt_user/1.json"
page false "[]" "[$(comment chatgpt-codex-connector Bot 2026-10-12T10:06:00Z '<!-- codex-review-state:v1 {malformed} -->')]" "[]" > "$TEST_ROOT/malformed_receipt/1.json"
scalar=$(jq -nc '{author:{login:"chatgpt-codex-connector",__typename:"Bot"},createdAt:"2026-10-12T10:06:00Z",updatedAt:"2026-10-12T10:06:00Z",body:"<!-- codex-review-state:v1 \"scalar\" -->"}')
page false "[]" "[$scalar]" "[]" > "$TEST_ROOT/malformed_schema/1.json"
duplicate=$(receipt_comment chatgpt-codex-connector Bot $HEAD completed false false | jq -c '.body as $body | .body += "\n" + ($body | split("\n")[1])')
page false "[]" "[$duplicate]" "[]" > "$TEST_ROOT/duplicate_receipt/1.json"
for case in spoofed stale_receipt running_receipt unresolved_receipt receipt_user malformed_receipt malformed_schema duplicate_receipt; do run "$case" 20 pending; done

# 3. Codex requires an exact-head review or official receipt; generic comments are not proof.
fixture noissues
page false "[]" "[$(comment chatgpt-codex-connector Bot 2026-10-12T10:06:00Z "Codex Review: no major issues")]" \
    "[]" > "$TEST_ROOT/noissues/1.json"
run noissues 20 pending
 [ "$(printf '%s' "$LAST_OUT" | jq '.bots[0] | .reviewed_head == false and .activity_after_head == true and .acted_on_head == false')" = true ] \
    || fail "noissues: generic Codex comment counted as an exact-head review"
fixture busy
page false "[]" "[$(comment chatgpt-codex-connector Bot 2026-10-12T10:06:00Z "Codex is busy working")]" \
    "[]" > "$TEST_ROOT/busy/1.json"
run busy 20 pending

# 4. Another bot left an unresolved thread on page 2: the target is clean, the PR is not.
fixture otherbot
touch "$TEST_ROOT/otherbot/cursor-map"
page true "[$(review chatgpt-codex-connector $HEAD 2026-10-12T10:05:00Z)]" "[]" \
    "[$(thread t1 true chatgpt-codex-connector Bot)]" > "$TEST_ROOT/otherbot/primary-null-null.json"
page false "[]" "[]" "[$(thread t2 false greptile-apps Bot)]" > "$TEST_ROOT/otherbot/primary-c1-null.json"
cp "$TEST_ROOT/otherbot/primary-c1-null.json" "$TEST_ROOT/otherbot/primary-c1-comments-start.json"
page true "[]" "[]" "[$(thread t1 true chatgpt-codex-connector Bot)]" > "$TEST_ROOT/otherbot/threads-null.json"
page false "[]" "[]" "[$(thread t2 false greptile-apps Bot)]" > "$TEST_ROOT/otherbot/threads-c1.json"
jq -n --arg head "$HEAD" '{data:{repository:{pullRequest:{headRefOid:$head,state:"OPEN",isDraft:false,merged:false}}}}' > "$TEST_ROOT/otherbot/head.json"
run otherbot 10 findings
[ "$(printf '%s' "$LAST_OUT" | jq '.counts.other_bots')" = 1 ] || fail "otherbot: other_bots count"
[ "$(printf '%s' "$LAST_OUT" | jq -r '.unresolved[0].thread_id')" = t2 ] || fail "otherbot: page-2 thread missing"

# 4a. A valid Codex receipt beyond the first 100 comments still proves the current head.
fixture receipt_comment_page
touch "$TEST_ROOT/receipt_comment_page/cursor-map"
newer_comments=$(jq -nc '[range(0;100) | {author:{login:"someone",__typename:"User"},createdAt:"2026-10-12T10:06:00Z",updatedAt:"2026-10-12T10:06:00Z",body:"later comment"}]')
comment_page true "$newer_comments" "[$(thread t1 false greptile-apps Bot)]" > "$TEST_ROOT/receipt_comment_page/primary-null-null.json"
comment_page true "[$(receipt_comment chatgpt-codex-connector Bot $HEAD completed false false)]" "[]" comments-older \
    > "$TEST_ROOT/receipt_comment_page/primary-threads-end-comments-next.json"
page false "[]" "[]" "[]" > "$TEST_ROOT/receipt_comment_page/threads-null.json"
jq -n --arg head "$HEAD" '{data:{repository:{pullRequest:{headRefOid:$head,state:"OPEN",isDraft:false,merged:false}}}}' > "$TEST_ROOT/receipt_comment_page/head.json"
run receipt_comment_page 10 findings
[ "$(printf '%s' "$LAST_OUT" | jq '.counts.other_bots')" = 1 ] \
    || fail "receipt_comment_page: exhausted thread page was counted twice"

# 4b. A head advance during thread pagination forces a fresh read of the new head.
fixture moving_head
page_head "$HEAD" true "[]" "[]" "[]" > "$TEST_ROOT/moving_head/1.json"
page_head "$HEAD" false "[]" "[]" "[]" > "$TEST_ROOT/moving_head/2.json"
page_head "$OLD" false "[$(review chatgpt-codex-connector $OLD 2026-10-12T10:05:00Z)]" "[]" "[]" \
    > "$TEST_ROOT/moving_head/3.json"
page_head "$OLD" false "[$(review chatgpt-codex-connector $OLD 2026-10-12T10:05:00Z)]" "[]" "[]" \
    > "$TEST_ROOT/moving_head/4.json"
run moving_head 0 clean
[ "$(printf '%s' "$LAST_OUT" | jq -r .head)" = "$OLD" ] || fail "moving_head: stale head was reported"
[ "$(cat "$TEST_ROOT/moving_head/count")" = 6 ] || fail "moving_head: expected a retry after the head changed"

# 4c. A lifecycle change with an unchanged head forces a fresh snapshot.
fixture moving_lifecycle
page_head "$HEAD" false "[$(review chatgpt-codex-connector $HEAD 2026-10-12T10:05:00Z)]" "[]" "[]" "[]" OPEN false false > "$TEST_ROOT/moving_lifecycle/1.json"
page_head "$HEAD" false "[]" "[]" "[]" "[]" CLOSED false true > "$TEST_ROOT/moving_lifecycle/2.json"
page_head "$HEAD" false "[$(review chatgpt-codex-connector $HEAD 2026-10-12T10:05:00Z)]" "[]" "[]" "[]" OPEN false false > "$TEST_ROOT/moving_lifecycle/3.json"
page_head "$HEAD" false "[$(review chatgpt-codex-connector $HEAD 2026-10-12T10:05:00Z)]" "[]" "[]" "[]" OPEN false false > "$TEST_ROOT/moving_lifecycle/4.json"
run moving_lifecycle 0 clean
[ "$(printf '%s' "$LAST_OUT" | jq -r '.pr == {state:"OPEN",is_draft:false,merged:false}')" = true ] \
    || fail "moving_lifecycle: stale lifecycle was reported"
[ "$(cat "$TEST_ROOT/moving_lifecycle/count")" = 4 ] \
    || fail "moving_lifecycle: expected a retry after lifecycle changed"

# Repeated lifecycle changes stop after three snapshots instead of looping forever.
fixture unstable_lifecycle
page_head "$HEAD" false "[]" "[]" "[]" "[]" OPEN false false > "$TEST_ROOT/unstable_lifecycle/1.json"
page_head "$HEAD" false "[]" "[]" "[]" "[]" CLOSED false true > "$TEST_ROOT/unstable_lifecycle/2.json"
cp "$TEST_ROOT/unstable_lifecycle/1.json" "$TEST_ROOT/unstable_lifecycle/3.json"
cp "$TEST_ROOT/unstable_lifecycle/2.json" "$TEST_ROOT/unstable_lifecycle/4.json"
cp "$TEST_ROOT/unstable_lifecycle/1.json" "$TEST_ROOT/unstable_lifecycle/5.json"
cp "$TEST_ROOT/unstable_lifecycle/2.json" "$TEST_ROOT/unstable_lifecycle/6.json"
set +e
PATH="$TEST_ROOT/bin:$PATH" FAKE_GH_DIR="$TEST_ROOT/unstable_lifecycle" \
    bash "$SCRIPT" --repo o/r --pr 7 --bot codex --interval 0 \
    > "$TEST_ROOT/unstable_lifecycle.out" 2> "$TEST_ROOT/unstable_lifecycle.err"
code=$?
set -e
[ "$code" = 1 ] || fail "unstable_lifecycle: exit $code, want bounded error"
[ "$(cat "$TEST_ROOT/unstable_lifecycle/count")" = 6 ] \
    || fail "unstable_lifecycle: retries were not capped at three snapshots"
case "$(cat "$TEST_ROOT/unstable_lifecycle.err")" in
    *"PR head, lifecycle or review threads changed during pagination; retry limit reached"*) ;;
    *) fail "unstable_lifecycle: missing retry-limit error" ;;
esac

# 4d. A thread created between pages is detected by the verification pass and retried.
fixture moving_threads
touch "$TEST_ROOT/moving_threads/cursor-map"
page_head "$HEAD" true "[$(review chatgpt-codex-connector $HEAD 2026-10-12T10:05:00Z)]" "[]" \
    "[$(thread t1 true chatgpt-codex-connector Bot)]" > "$TEST_ROOT/moving_threads/primary-null-null-1.json"
page_head "$HEAD" false "[]" "[]" "[$(thread t2 true greptile-apps Bot)]" > "$TEST_ROOT/moving_threads/primary-c1-null-1.json"
cp "$TEST_ROOT/moving_threads/primary-c1-null-1.json" "$TEST_ROOT/moving_threads/primary-c1-comments-start-1.json"
page_head "$HEAD" true "[$(review chatgpt-codex-connector $HEAD 2026-10-12T10:05:00Z)]" "[]" \
    "[$(thread t1 true chatgpt-codex-connector Bot)]" > "$TEST_ROOT/moving_threads/primary-null-null-2.json"
page_head "$HEAD" false "[]" "[]" "[$(thread t3 false greptile-apps Bot)]" > "$TEST_ROOT/moving_threads/primary-c1-null-2.json"
cp "$TEST_ROOT/moving_threads/primary-c1-null-2.json" "$TEST_ROOT/moving_threads/primary-c1-comments-start-2.json"
page true "[]" "[]" "[$(thread t1 true chatgpt-codex-connector Bot)]" > "$TEST_ROOT/moving_threads/threads-null.json"
page false "[]" "[]" "[$(thread t3 false greptile-apps Bot)]" > "$TEST_ROOT/moving_threads/threads-c1.json"
jq -n --arg head "$HEAD" '{data:{repository:{pullRequest:{headRefOid:$head,state:"OPEN",isDraft:false,merged:false}}}}' > "$TEST_ROOT/moving_threads/head.json"
run moving_threads 10 findings
[ "$(printf '%s' "$LAST_OUT" | jq -r '.unresolved[0].thread_id')" = t3 ] \
    || fail "moving_threads: changed thread snapshot was not retried"

# 5. A human's open thread is reported but neither blocks nor counts as a bot finding.
fixture human
page false "[$(review chatgpt-codex-connector $HEAD 2026-10-12T10:05:00Z)]" "[]" \
    "[$(thread t3 false alice User)]" > "$TEST_ROOT/human/1.json"
run human 0 clean
[ "$(printf '%s' "$LAST_OUT" | jq '.counts.humans')" = 1 ] || fail "human: humans count"

# 6. Rate limit after the head is terminal.
fixture limited
page false "[]" "[$(comment coderabbitai Bot 2026-10-12T10:06:00Z "You have reached your PR review limit")]" \
    "[]" > "$TEST_ROOT/limited/1.json"
run limited 30 limited --bot coderabbitai

# 7. --since moves the cut-off past the commit date: an earlier comment no longer counts.
fixture since
page false "[]" "[$(comment chatgpt-codex-connector Bot 2026-10-12T10:06:00Z "no major issues")]" \
    "[]" > "$TEST_ROOT/since/1.json"
run since 20 pending --since 2026-10-12T10:30:00Z

# 8. --wait polls until the review lands.
fixture wait
cp "$TEST_ROOT/stale/1.json" "$TEST_ROOT/wait/1.json"
cp "$TEST_ROOT/clean/1.json" "$TEST_ROOT/wait/2.json"
run wait 0 clean --wait 30 --settle 0
[ "$(cat "$TEST_ROOT/wait/count")" = 4 ] || fail "wait: expected two paginated reads and head checks"

# 9. --settle re-reads after clean and catches a late finding.
fixture settle
cp "$TEST_ROOT/clean/1.json" "$TEST_ROOT/settle/1.json"
page false "[$(review chatgpt-codex-connector $HEAD 2026-10-12T10:05:00Z)]" "[]" \
    "[$(thread t4 false chatgpt-codex-connector Bot)]" > "$TEST_ROOT/settle/2.json"
run settle 10 findings --wait 30 --settle 1

# 10. Every --bot must act on the head before clean.
fixture twobots
cp "$TEST_ROOT/clean/1.json" "$TEST_ROOT/twobots/1.json"
run twobots 20 pending --bot gemini-code-assist

# 11. Codex's clean signal can be a lone 👍 on the PR; its 👀 and a "**Running**" summary are not.
fixture thumbsup
page false "[]" "[]" "[]" "[$(reaction 'chatgpt-codex-connector[bot]' THUMBS_UP 2026-10-12T10:06:00Z)]" \
    > "$TEST_ROOT/thumbsup/1.json"
run thumbsup 20 pending
[ "$(printf '%s' "$LAST_OUT" | jq '.bots[0].activity_after_head and (.bots[0].acted_on_head | not)')" = true ] \
    || fail "thumbsup: Codex reaction counted as exact-head review proof"
fixture eyes
page false "[]" "[]" "[]" "[$(reaction 'chatgpt-codex-connector[bot]' EYES 2026-10-12T10:06:00Z)]" \
    > "$TEST_ROOT/eyes/1.json"
run eyes 20 pending
fixture running
page false "[]" "[$(comment chatgpt-codex-connector Bot 2026-10-12T10:06:00Z "| Code Review | **Running** since now |")]" \
    "[]" > "$TEST_ROOT/running/1.json"
run running 20 pending
fixture oldthumb
page false "[]" "[]" "[]" "[$(reaction 'chatgpt-codex-connector[bot]' THUMBS_UP 2026-10-12T09:00:00Z)]" \
    > "$TEST_ROOT/oldthumb/1.json"
run oldthumb 20 pending

# 12. A review of an older commit never counts for the head, even if it was submitted later.
fixture oldreview
page false "[$(review chatgpt-codex-connector $OLD 2026-10-12T10:30:00Z)]" "[]" "[]" > "$TEST_ROOT/oldreview/1.json"
run oldreview 20 pending

# 13. --wait keeps polling while the bot has not acted on the head, even with a thread left open.
fixture waitopen
page false "[]" "[]" "[$(thread t5 false greptile-apps Bot)]" > "$TEST_ROOT/waitopen/1.json"
page false "[$(review chatgpt-codex-connector $HEAD 2026-10-12T10:05:00Z)]" "[]" \
    "[$(thread t5 false greptile-apps Bot)]" > "$TEST_ROOT/waitopen/2.json"
run waitopen 10 findings --wait 30
[ "$(cat "$TEST_ROOT/waitopen/count")" = 4 ] || fail "waitopen: expected two paginated reads and head checks"
[ "$(printf '%s' "$LAST_OUT" | jq '.bots[0].acted_on_head')" = true ] || fail "waitopen: head not acted on"

# 14. A walkthrough that merely mentions rate limiting is not a limit notice.
fixture ratetopic
page false "[]" "[$(comment coderabbitai Bot 2026-10-12T10:06:00Z "Adds rate limiting to the API client")]" \
    "[]" > "$TEST_ROOT/ratetopic/1.json"
run ratetopic 20 pending --bot coderabbitai   # pending only because the default --bot codex is silent
[ "$(printf '%s' "$LAST_OUT" | jq '.bots[1] | .limited == false and .acted_on_head')" = true ] \
    || fail "ratetopic: a rate-limiting topic was read as a limit notice"

# 15. Usage errors exit 2.
set +e
bash "$SCRIPT" --pr 7 --bot codex >/dev/null 2>&1
[ $? = 2 ] || fail "missing --repo should exit 2"
set -e

echo "pr-review-state tests passed"
