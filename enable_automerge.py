#!/usr/bin/env python3
"""
Enable auto-merge on all dependabot-groups PRs.
For estate rollout: use GraphQL to enable auto-merge on each PR.
"""
import json
import subprocess
import sys
import time

GH_AGENT = "/home/lucas.linux/sandboxes/lucos_agent/gh-as-agent"
APP = "lucos-system-administrator"

def gh_api(endpoint, method="GET", data=None):
    cmd = [GH_AGENT, "--app", APP, endpoint, "--method", method]
    result = subprocess.run(
        cmd,
        input=json.dumps(data).encode() if data else None,
        capture_output=True,
    )
    if result.returncode != 0:
        raise Exception(f"gh-as-agent failed: {result.stderr.decode()}")
    return json.loads(result.stdout)

def graphql(query, variables):
    """Run a GraphQL query via gh-as-agent."""
    # Write the query to a temp file since gh graphql uses stdin
    import tempfile, os

    payload = {"query": query, "variables": variables}

    cmd = [GH_AGENT, "--app", APP, "graphql",
           "-f", f"query={query}"]
    for k, v in variables.items():
        cmd.extend(["-f", f"{k}={v}"])

    result = subprocess.run(cmd, capture_output=True)
    if result.returncode != 0:
        raise Exception(f"GraphQL failed: {result.stderr.decode()}")
    return json.loads(result.stdout)

def merge_pr_squash(repo, pr_number, pr_title, head_sha):
    """Merge a PR directly using the REST API."""
    try:
        result = gh_api(
            f"repos/{repo}/pulls/{pr_number}/merge",
            method="PUT",
            data={
                "merge_method": "squash",
                "commit_title": pr_title,
                "sha": head_sha
            }
        )
        return True, "Merged successfully"
    except Exception as e:
        return False, str(e)

with open("/tmp/dependabot_groups_prs.json") as f:
    results = json.load(f)

merged = []
failed = []
needs_ci = []

for repo, msg, pr_url in results["success"]:
    parts = pr_url.split("/")
    repo_name = f"{parts[3]}/{parts[4]}"
    pr_number = parts[-1]

    try:
        pr_data = gh_api(f"repos/{repo_name}/pulls/{pr_number}")
        state = pr_data.get("state")
        merged_at = pr_data.get("merged_at")
        mergeable_state = pr_data.get("mergeable_state")
        head_sha = pr_data["head"]["sha"]
        pr_title = pr_data["title"]

        if merged_at:
            print(f"  {repo}: already merged")
            merged.append(repo)
            continue

        if state != "open":
            print(f"  {repo}: state={state}, skipping")
            continue

        print(f"  {repo}: mergeable_state={mergeable_state}", end="")

        if mergeable_state == "clean":
            # Merge directly - no blocking checks
            ok, msg_out = merge_pr_squash(repo_name, pr_number, pr_title, head_sha)
            if ok:
                print(f" -> MERGED")
                merged.append(repo)
            else:
                print(f" -> FAILED: {msg_out}")
                failed.append((repo, msg_out))
        elif mergeable_state == "blocked":
            # Has CI checks - need to wait or approve first
            print(f" -> needs CI / review")
            needs_ci.append((repo, pr_url, mergeable_state))
        else:
            print(f" -> unknown state, skipping")
            needs_ci.append((repo, pr_url, mergeable_state))

    except Exception as e:
        print(f"  {repo}: ERROR: {e}")
        failed.append((repo, str(e)))

    time.sleep(0.3)

print(f"\n=== RESULTS ===")
print(f"Merged now: {len(merged)}")
print(f"Needs CI/review: {len(needs_ci)}")
print(f"Failed: {len(failed)}")

if needs_ci:
    print("\nNeeds CI/review:")
    for repo, url, ms in needs_ci:
        print(f"  {repo} ({ms}): {url}")

if failed:
    print("\nFailed:")
    for repo, msg in failed:
        print(f"  {repo}: {msg}")

# Save needs_ci for later
with open("/tmp/dependabot_groups_needs_ci.json", "w") as f:
    json.dump(needs_ci, f, indent=2)
