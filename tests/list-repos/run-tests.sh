#!/bin/bash
# Tests list-repos and the scripts which use it, with a stub gh / gh-projects / get-token in a temp copy.
set -euo pipefail
SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
SCRIPTS="get-issues-for-triage get-prs-for-review get-dependabot-alerts get-security-scanning-alerts"
(cd "$SRC" && cp list-repos $SCRIPTS personas.json "$T/")
printf '#!/bin/bash\necho stub-token\n' > "$T/get-token"
printf '#!/bin/bash\necho %s\n' "'{\"data\":{\"node\":{\"items\":{\"pageInfo\":{\"hasNextPage\":false},\"nodes\":[]}}}}'" > "$T/gh-projects"
mkdir -p "$T/bin"
# Applies --jq to one fixture per endpoint. A missing fixture is a failed request.
cat > "$T/bin/gh" <<'STUB'
#!/bin/bash
filter=. path=
while [[ $# -gt 0 ]]; do
    case "$1" in
        --jq) filter="$2"; shift ;;
        -H) shift ;;
        /*) path="$1" ;;
    esac
    shift
done
case "$path" in
    /installation/repositories*) f=repos ;;
    /search/issues*) f=search ;;
    *) exit 1 ;;
esac
[[ -f "$T_STUB_DIR/$f.json" ]] || exit 1
jq -rc "$filter" "$T_STUB_DIR/$f.json"
STUB
chmod +x "$T"/get-token "$T"/gh-projects "$T"/bin/gh

run() { T_STUB_DIR="$T" PATH="$T/bin:$PATH" "$T/$@" 2>/dev/null; }
fail=0
check() { # name, expected, actual
    [[ "$2" == "$3" ]] && echo "ok - $1" || { echo "FAIL - $1 (expected '$2', got '$3')"; fail=1; }
}

cat > "$T/repos.json" <<'JSON'
{"repositories":[
  {"full_name":"lucas42/example_public","private":false,"archived":false},
  {"full_name":"lucas42/example_private","private":true,"archived":false},
  {"full_name":"lucas42/example_archived","private":true,"archived":true}
]}
JSON
issue() { echo "{\"number\":$2,\"title\":\"t\",\"body\":\"a\u0085b\",\"labels\":[],\"html_url\":\"https://github.com/$1/issues/$2\",\"repository_url\":\"https://api.github.com/repos/$1\"}"; }
echo "{\"items\":[$(issue lucas42/example_private 1),$(issue lucas42/example_archived 2)]}" > "$T/search.json"

check "private repos listed, archived skipped" "lucas42/example_public lucas42/example_private" \
    "$(run list-repos --app x | paste -sd' ')"
check "triage includes an off-board issue in a private repo" "lucas42/example_private" \
    "$(run get-issues-for-triage | jq -r '[.[].repo] | join(" ")')"

expect_failure() { # name, script
    local out status=0
    out="$(run "$2" --app x)" || status=$?
    check "$2 fails when $1" "failed, no output" "$([[ $status -ne 0 ]] && echo failed || echo passed), ${out:-no output}"
}

mv "$T/search.json" "$T/search.ok"
expect_failure "the issue search fails" get-issues-for-triage
mv "$T/search.ok" "$T/search.json"

echo '{"repositories":[]}' > "$T/repos.json"
for s in list-repos $SCRIPTS; do expect_failure "no repos are found" "$s"; done
rm "$T/repos.json"
for s in list-repos $SCRIPTS; do expect_failure "the repo lookup fails" "$s"; done
exit $fail
