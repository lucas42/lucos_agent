#!/bin/bash
# Tests gh-as-agent's recursion guard using a stub get-token and stub gh in a temp dir.
set -u
REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
T=$(mktemp -d)
trap 'rm -rf "$T"' EXIT
mkdir "$T/bin"
cp "$REPO/gh-as-agent" "$T/"
printf '#!/bin/bash\necho fake-token\n' > "$T/get-token"
unset GH_AS_AGENT_ACTIVE
fail=0

check() {
    if [[ "$2" == "$3" ]]; then echo "PASS: $1"; else echo "FAIL: $1 (expected '$3', got '$2')"; fail=1; fi
}

# Recursive stub. It gives up after 3 calls, so a broken guard can't exhaust memory.
cat > "$T/bin/gh" <<STUB
#!/bin/bash
echo x >> "$T/calls"
[[ \$(wc -l < "$T/calls") -ge 3 ]] && exit 99
exec "$T/gh-as-agent" --app test repos/o/r
STUB
chmod +x "$T/bin/gh" "$T/get-token"

err=$(PATH="$T/bin:$PATH" timeout 10 "$T/gh-as-agent" --app test repos/o/r 2>&1); status=$?
check "recursion exits 1" "$status" 1
check "stub gh runs only once" "$(wc -l < "$T/calls" | tr -d ' ')" 1
grep -q "calling back into gh-as-agent" <<<"$err" && found=yes || found=no
check "error explains the recursion" "$found" yes

# Normal stub: arguments pass through.
printf '#!/bin/bash\nprintf "%%s\\n" "$@"\n' > "$T/bin/gh"
out=$(PATH="$T/bin:$PATH" "$T/gh-as-agent" --app test repos/o/r --paginate 2>&1); status=$?
check "normal call succeeds" "$status" 0
check "arguments pass through" "$(tr '\n' ' ' <<<"$out")" "api -H Authorization: token fake-token repos/o/r --paginate "

exit $fail
