#!/usr/bin/env bash
# Creates the dockerfile-version-arg branch + PR for a single repo.
# Usage: ./dockerfile_version_rollout.sh <short_repo_name> <dockerfile1> [dockerfile2...]
# Example: ./dockerfile_version_rollout.sh lucos_authentication Dockerfile

set -euo pipefail

REPO_NAME="$1"; shift
DOCKERFILES=("$@")
BRANCH="dockerfile-version-arg"
GH_AS_AGENT="$HOME/sandboxes/lucos_agent/gh-as-agent"
GIT_AS_AGENT="$HOME/sandboxes/lucos_agent/git-as-agent"
SCRIPT="$HOME/sandboxes/add_version_arg.py"

WORK_DIR=$(mktemp -d)
trap 'rm -rf "$WORK_DIR"' EXIT

echo "=== $REPO_NAME ==="

# Clone
git clone --quiet "git@github.com:lucas42/${REPO_NAME}.git" "$WORK_DIR"
cd "$WORK_DIR"

# Check if branch already exists remotely
if git ls-remote --exit-code origin "$BRANCH" &>/dev/null; then
    echo "  Branch $BRANCH already exists on remote — skipping"
    exit 0
fi

git checkout -b "$BRANCH"

# Edit each Dockerfile
any_changed=false
for df in "${DOCKERFILES[@]}"; do
    python3 "$SCRIPT" "$df" && any_changed=true || true
done

if [ "$any_changed" = "false" ]; then
    echo "  No changes needed — all Dockerfiles already compliant"
    exit 0
fi

# Stage and commit
git add -A
"$GIT_AS_AGENT" --app lucos-system-administrator commit -m "$(cat <<'MSG'
Add ARG VERSION and ENV VERSION=\$VERSION to Dockerfile(s)

The deploy orb passes VERSION=\$NEXT_VERSION at docker compose build time.
Without ARG VERSION declared in the Dockerfile, Docker silently ignores the
build arg. Without ENV VERSION=\$VERSION, the value is unavailable at runtime
(e.g. via the /_info endpoint).

Refs lucas42/lucos_repos#328
MSG
)"

git push origin "$BRANCH"

# Create PR
"$GH_AS_AGENT" --app lucos-system-administrator "repos/lucas42/${REPO_NAME}/pulls" \
    --method POST \
    -f title="Add ARG VERSION and ENV VERSION=\$VERSION to Dockerfile(s)" \
    --field body="$(cat <<'BODY'
Adds `ARG VERSION` and `ENV VERSION=$VERSION` to all service Dockerfile(s) in this repo.

**Why:** The deploy orb passes `VERSION=$NEXT_VERSION` at `docker compose build` time. Without `ARG VERSION`, Docker silently ignores the build arg. Without `ENV VERSION=$VERSION`, the value is unavailable at runtime (e.g. via the `/_info` endpoint).

Closes #$(echo "") <!-- no individual issue — tracked in convention -->

Part of the estate-wide rollout. Refs lucas42/lucos_repos#328.
BODY
)" \
    -f head="$BRANCH" \
    -f base="main" \
    --jq '{number: .number, url: .html_url}'

echo "  Done."
