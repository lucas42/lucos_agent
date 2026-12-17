#!/usr/bin/env python3
"""Apply CircleCI convention changes across 37 repos and create PRs."""

import subprocess
import re
import os
import time
import json
import sys

REPOS = [
    "lucos_arachne", "lucos_authentication", "lucos_backups", "lucos_comhra",
    "lucos_configy", "lucos_contacts", "lucos_contacts_googlesync_import",
    "lucos_creds", "lucos_dns", "lucos_docker_health", "lucos_docker_mirror",
    "lucos_eolas", "lucos_locations", "lucos_loganne", "lucos_mail",
    "lucos_media_import", "lucos_media_linuxplayer", "lucos_media_manager",
    "lucos_media_metadata_api", "lucos_media_metadata_manager", "lucos_media_seinn",
    "lucos_media_weightings", "lucos_monitoring", "lucos_notes", "lucos_photos",
    "lucos_private", "lucos_repos", "lucos_root", "lucos_router", "lucos_scenes",
    "lucos_schedule_tracker", "lucos_static_media", "lucos_time",
    "lukeblaney_blog", "lukeblaney_co_uk", "semweb", "tfluke",
]

SANDBOXES = os.path.expanduser("~/sandboxes")
GH_AS_AGENT = os.path.expanduser("~/sandboxes/lucos_agent/gh-as-agent")
GIT_AS_AGENT = os.path.expanduser("~/sandboxes/lucos_agent/git-as-agent")
BRANCH = "update-circleci-build-serial-group"

def run(cmd, cwd=None, check=True):
    result = subprocess.run(cmd, shell=True, capture_output=True, text=True, cwd=cwd)
    if check and result.returncode != 0:
        raise RuntimeError(f"Command failed: {cmd}\nSTDOUT: {result.stdout}\nSTDERR: {result.stderr}")
    return result.stdout.strip()

def transform_config(content):
    is_multiplatform = "lucos/build-multiplatform:" in content

    # Fix deploy serial groups for all three hosts
    for host in ["avalon", "xwing", "salvare"]:
        content = content.replace(
            f"serial-group: << pipeline.project.slug >>/deploy-{host}",
            f"serial-group: deploy-{host}"
        )

    # Fix requires list references regardless of indentation
    content = re.sub(r"(- )lucos/build-amd64\n", r"- lucos/build\n", content)
    content = re.sub(r"(- )lucos/build-multiplatform\n", r"- lucos/build\n", content)

    if is_multiplatform:
        def replace_multiplatform(m):
            lead = m.group(1)   # e.g. "      - "
            after = m.group(2)  # rest of file after job definition line
            # Detect param indentation from first following line
            next_match = re.match(r"( +)", after)
            if next_match:
                param_indent = next_match.group(1)
            else:
                # Fallback: indent is lead-length + 2 (strip "- ")
                param_indent = " " * (len(lead) + 2)
            return f"{lead}lucos/build:\n{param_indent}platform: \"linux/amd64,linux/arm64\"\n{after}"

        content = re.sub(
            r"([ \t]*- )lucos/build-multiplatform:\n([\s\S]*)",
            replace_multiplatform,
            content,
            count=1
        )
    else:
        content = content.replace("lucos/build-amd64:", "lucos/build:")

    return content

def create_pr(repo):
    repo_path = os.path.join(SANDBOXES, repo)
    config_path = os.path.join(repo_path, ".circleci", "config.yml")

    if not os.path.exists(config_path):
        print(f"  SKIP: no .circleci/config.yml")
        return None

    # Pull latest main
    run("git checkout main", cwd=repo_path)
    run("git pull origin main", cwd=repo_path)

    # Read and transform
    with open(config_path) as f:
        original = f.read()

    transformed = transform_config(original)

    if transformed == original:
        print(f"  SKIP: no changes needed")
        return None

    # Write changes
    with open(config_path, "w") as f:
        f.write(transformed)

    # Create branch (delete if exists from prior run)
    run(f"git branch -D {BRANCH}", cwd=repo_path, check=False)
    run(f"git checkout -b {BRANCH}", cwd=repo_path)
    run("git add .circleci/config.yml", cwd=repo_path)

    # Commit
    run(
        f'{GIT_AS_AGENT} --app lucos-system-administrator commit -m '
        f'"Update CircleCI: use lucos/build job + bare serial-group names\n\n'
        f'Refs lucos_deploy_orb#123 and lucos_deploy_orb#154"',
        cwd=repo_path
    )

    # Push (force in case branch exists on remote from prior attempt)
    run(f"git push -f origin {BRANCH}", cwd=repo_path)

    # Check if PR already exists
    existing = run(
        f'{GH_AS_AGENT} --app lucos-system-administrator repos/lucas42/{repo}/pulls'
        f' -X GET -f head="lucas42:{BRANCH}" -f state="open"',
        cwd=repo_path
    )
    existing_prs = json.loads(existing)
    if existing_prs:
        pr = existing_prs[0]
        print(f"  Existing PR #{pr['number']}: {pr['html_url']}")
        return pr["number"]

    # Create PR via gh-as-agent
    pr_body = (
        "Update CircleCI config to match new deploy orb conventions:\n\n"
        "1. Replace `lucos/build-amd64` / `lucos/build-multiplatform` with unified `lucos/build` job "
        "(adds `platform: \"linux/amd64,linux/arm64\"` where multi-platform builds are needed)\n"
        "2. Use bare serial-group names (`deploy-avalon`, `deploy-xwing`, `deploy-salvare`) "
        "instead of project-slug-prefixed format\n\n"
        "Closes any related convention violations from `lucos_repos` audit."
    )

    result = run(
        f'{GH_AS_AGENT} --app lucos-system-administrator repos/lucas42/{repo}/pulls '
        f'--method POST '
        f'-f title="Update CircleCI: lucos/build job + bare serial-group names" '
        f'--field body="$(cat <<\'ENDBODY\'\n{pr_body}\nENDBODY\n)" '
        f'-f head="{BRANCH}" '
        f'-f base="main"',
        cwd=repo_path
    )

    pr_data = json.loads(result)
    pr_number = pr_data["number"]
    pr_url = pr_data["html_url"]
    print(f"  Created PR #{pr_number}: {pr_url}")
    return pr_number

def get_pr_state(repo, pr_number):
    """Get CI state for a PR."""
    result = run(
        f'{GH_AS_AGENT} --app lucos-system-administrator '
        f'repos/lucas42/{repo}/pulls/{pr_number}'
    )
    pr = json.loads(result)
    mergeable = pr.get("mergeable")
    state = pr.get("state")
    return pr, mergeable, state

def check_ci_status(repo, pr_number):
    """Check if CI checks are passing for a PR's head commit."""
    pr_result = run(
        f'{GH_AS_AGENT} --app lucos-system-administrator '
        f'repos/lucas42/{repo}/pulls/{pr_number}'
    )
    pr = json.loads(pr_result)
    sha = pr["head"]["sha"]

    status_result = run(
        f'{GH_AS_AGENT} --app lucos-system-administrator '
        f'repos/lucas42/{repo}/commits/{sha}/check-runs'
    )
    checks = json.loads(status_result)
    runs = checks.get("check_runs", [])

    if not runs:
        return "pending", []

    statuses = [(r["name"], r["status"], r["conclusion"]) for r in runs]
    all_complete = all(r["status"] == "completed" for r in runs)
    if not all_complete:
        return "running", statuses

    all_pass = all(r["conclusion"] in ("success", "skipped", "neutral") for r in runs)
    if all_pass:
        return "passing", statuses
    else:
        failing = [r for r in runs if r["conclusion"] not in ("success", "skipped", "neutral", None)]
        return "failing", statuses

def merge_pr(repo, pr_number):
    """Merge a PR."""
    result = run(
        f'{GH_AS_AGENT} --app lucos-system-administrator '
        f'repos/lucas42/{repo}/pulls/{pr_number}/merge '
        f'--method PUT '
        f'-f merge_method="squash"'
    )
    return json.loads(result)

if __name__ == "__main__":
    mode = sys.argv[1] if len(sys.argv) > 1 else "create"

    if mode == "create":
        print("=== Creating PRs for all repos ===\n")
        pr_map = {}
        for repo in REPOS:
            print(f"\n=== {repo} ===")
            try:
                pr_num = create_pr(repo)
                if pr_num:
                    pr_map[repo] = pr_num
            except Exception as e:
                print(f"  ERROR: {e}")

        print(f"\n=== PR Summary ===")
        print(json.dumps(pr_map, indent=2))
        # Save for merge step
        with open("/tmp/circleci-rollout-prs.json", "w") as f:
            json.dump(pr_map, f)
        print(f"\nSaved PR map to /tmp/circleci-rollout-prs.json")

    elif mode == "merge":
        with open("/tmp/circleci-rollout-prs.json") as f:
            pr_map = json.load(f)

        print(f"=== Merging {len(pr_map)} PRs (one at a time, 60s intervals) ===\n")
        merged = []
        failed = []

        for repo, pr_num in pr_map.items():
            print(f"\n=== Merging {repo} PR #{pr_num} ===")

            # Wait for CI
            for attempt in range(30):  # up to 5 minutes
                ci_state, statuses = check_ci_status(repo, pr_num)
                print(f"  CI: {ci_state}")
                if ci_state == "passing":
                    break
                elif ci_state == "failing":
                    print(f"  FAIL: CI failing for {repo} #{pr_num}")
                    for s in statuses:
                        print(f"    {s}")
                    failed.append((repo, pr_num, "CI failing"))
                    break
                time.sleep(10)
            else:
                print(f"  TIMEOUT: CI didn't complete for {repo} #{pr_num}")
                failed.append((repo, pr_num, "CI timeout"))
                continue

            if ci_state == "failing":
                continue

            # Merge
            try:
                merge_pr(repo, pr_num)
                print(f"  Merged!")
                merged.append((repo, pr_num))
            except Exception as e:
                print(f"  ERROR merging: {e}")
                failed.append((repo, pr_num, str(e)))

            if len(merged) + len(failed) < len(pr_map):
                print(f"  Waiting 60s before next merge...")
                time.sleep(60)

        print(f"\n=== Merge Summary ===")
        print(f"Merged: {len(merged)}")
        print(f"Failed: {len(failed)}")
        for f in failed:
            print(f"  FAIL: {f}")

    elif mode == "status":
        if os.path.exists("/tmp/circleci-rollout-prs.json"):
            with open("/tmp/circleci-rollout-prs.json") as f:
                pr_map = json.load(f)
            print(json.dumps(pr_map, indent=2))
        else:
            print("No PR map found")
