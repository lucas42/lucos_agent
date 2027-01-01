#!/bin/bash
# Tests loganne-event in a temp copy, with a stub curl in place of aithne and Loganne.
set -uo pipefail
SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
cp "$SRC/loganne-event" "$SRC/personas.json" "$T/"
# Records each call's arguments and stdin.  Status comes from $T/<name>_status;
# the word "down" makes it fail as an unreachable host would.
cat > "$T/curl" <<'STUB'
#!/bin/bash
D="$(dirname "$0")"
args=("$@")
[[ "${args[-1]}" == */oauth2/token ]] && name=aithne || name=loganne
printf '%s\n' "$@" > "$D/${name}_args"
cat > "$D/${name}_stdin"
while [[ $# -gt 0 ]]; do [[ "$1" == -o ]] && out="$2"; shift; done
status="$(cat "$D/${name}_status")"
[[ "$status" == down ]] && { printf 000; exit 7; }
if [[ $name == aithne ]]; then echo '{"access_token":"test-token"}' > "$out"; else echo > "$out"; fi
printf '%s' "$status"
STUB
chmod +x "$T/curl"

VAR=LUCOS_SYSTEM_ADMINISTRATOR_AITHNE_CLIENT_SECRET
unset $VAR
fail=0
check() { [[ "$2" == "$3" ]] && echo "ok - $1" || { echo "FAIL - $1 (expected '$2' got '$3')"; fail=1; }; }
run() { # aithne_status loganne_status args... ; sets $rc and $out
    rm -f "$T"/aithne_* "$T"/loganne_args "$T"/loganne_stdin "$T"/loganne_status
    echo "$1" > "$T/aithne_status"; echo "$2" > "$T/loganne_status"; shift 2
    out="$(PATH="$T:$PATH" "$T/loganne-event" "$@" 2>&1)"; rc=$?
}
send() { run "$1" "$2" --app lucos-system-administrator testType "Something happened"; }
sent() { [[ -f "$T/loganne_args" ]] && echo yes || echo no; }
leaks() { printf '%s' "$out" | grep -c -e secret -e test-token; }

export $VAR="env secret&"
send 200 202
check "success -> exit 0" 0 "$rc"
check "success -> no output" "" "$out"
check "secret from environment, on stdin" "env secret&" "$(cat "$T/aithne_stdin")"
check "client_id is the persona" 1 "$(grep -c '^client_id=lucos-system-administrator$' "$T/aithne_args")"
check "token on stdin" "Authorization: Bearer test-token" "$(cat "$T/loganne_stdin")"
check "source is the persona" 1 "$(grep -c '"source": "lucos-system-administrator"' "$T/loganne_args")"
check "secret and token not on command line" 0 "$(cat "$T"/*_args | grep -c -e 'env secret' -e test-token)"
check "redirects not followed" 0 "$(cat "$T"/*_args | grep -c -x -e -L -e --location)"
check "both requests time out" 2 "$(cat "$T"/*_args | grep -c -x -e --max-time)"

unset $VAR
printf 'OTHER="x"\n%s="file-secret"\n' $VAR > "$T/.env"
send 200 202
check "secret from .env -> exit 0" 0 "$rc"
check "secret from .env" "file-secret" "$(cat "$T/aithne_stdin")"

export $VAR=env-secret
send 401 202
check "aithne refuses -> exit 1" 1 "$rc"
check "aithne refusal reported" "loganne-event: getting a token from aithne failed with status 401" "$out"
check "aithne refuses -> nothing sent" no "$(sent)"
send down 202
check "aithne down -> exit 1" 1 "$rc"
check "aithne down -> nothing sent" no "$(sent)"
send 200 403
check "Loganne refuses -> exit 1" 1 "$rc"
check "Loganne refusal reported" "loganne-event: sending the event to Loganne failed with status 403" "$out"
check "no secret or token in output" 0 "$(leaks)"
send 200 302
check "redirect -> exit 1" 1 "$rc"
send 200 down
check "Loganne down -> exit 1" 1 "$rc"
check "no secret or token in output when down" 0 "$(leaks)"
unset $VAR

rm "$T/.env"
send 200 202
check "no secret -> exit 1" 1 "$rc"
check "no secret reported" "loganne-event: no secret: $VAR is not set" "$out"

run 200 202 testType "Something happened"
check "missing --app -> exit 1" 1 "$rc"
check "missing --app -> nothing sent" no "$(sent)"
run 200 202 --app nobody testType "Something happened"
check "unknown persona -> exit 1" 1 "$rc"
check "unknown persona reported" "loganne-event: unknown persona: nobody" "$out"
exit $fail
