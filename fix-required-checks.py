#!/usr/bin/env python3
"""Update required status checks for all 37 repos to use lucos/build instead of old names."""

import subprocess
import json
import sys
import time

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

# These were already merged successfully
ALREADY_MERGED = {"lucos_docker_health", "lucos_docker_mirror"}

GH_AS_AGENT = "/home/lucas.linux/sandboxes/lucos_agent/gh-as-agent"
OLD_BUILD_NAMES = {
    "ci/circleci: lucos/build-amd64",
    "ci/circleci: lucos/build-multiplatform",
    "ci/circleci: build-amd64",
    "ci/circleci: build-multiplatform",
}
NEW_BUILD_NAME = "ci/circleci: lucos/build"

def run(cmd, check=True):
    result = subprocess.run(cmd, shell=True, capture_output=True, text=True)
    if check and result.returncode != 0:
        raise RuntimeError(f"Command failed: {cmd}\nSTDOUT: {result.stdout}\nSTDERR: {result.stderr}")
    return result.stdout.strip()

def get_required_checks(repo):
    result = run(
        f'{GH_AS_AGENT} --app lucos-system-administrator '
        f'repos/lucas42/{repo}/branches/main/protection/required_status_checks'
    )
    return json.loads(result)

def update_required_checks(repo, contexts):
    """Update required status checks with new context list."""
    # Build field args
    fields = ["--field strict=false"]
    for ctx in contexts:
        fields.append(f'--field "contexts[]={ctx}"')

    result = run(
        f'{GH_AS_AGENT} --app lucos-system-administrator '
        f'repos/lucas42/{repo}/branches/main/protection/required_status_checks '
        f'--method PATCH '
        f'{" ".join(fields)}'
    )
    return json.loads(result)

def get_pr_head_sha(repo):
    """Get the head SHA of our PR."""
    with open("/tmp/circleci-rollout-prs.json") as f:
        pr_map = json.load(f)
    pr_num = pr_map.get(repo)
    if not pr_num:
        return None, None

    result = run(
        f'{GH_AS_AGENT} --app lucos-system-administrator '
        f'repos/lucas42/{repo}/pulls/{pr_num}'
    )
    pr = json.loads(result)
    return pr_num, pr["head"]["sha"]

def rerun_failed_workflow(repo, sha):
    """Find and re-run the convention-check workflow for the PR."""
    result = run(
        f'{GH_AS_AGENT} --app lucos-system-administrator '
        f'repos/lucas42/{repo}/actions/runs?head_sha={sha}&event=pull_request'
    )
    runs = json.loads(result).get("workflow_runs", [])

    convention_run = None
    for r in runs:
        if "convention" in r.get("name", "").lower():
            convention_run = r
            break

    if not convention_run:
        print(f"  No convention-check workflow run found for SHA {sha[:8]}")
        return False

    run_id = convention_run["id"]
    print(f"  Re-running workflow run {run_id} ({convention_run['name']})")
    run(
        f'{GH_AS_AGENT} --app lucos-system-administrator '
        f'repos/lucas42/{repo}/actions/runs/{run_id}/rerun '
        f'--method POST',
        check=False
    )
    return True

def check_ci_status(repo, sha):
    """Check if CI checks are passing for a given SHA."""
    result = run(
        f'{GH_AS_AGENT} --app lucos-system-administrator '
        f'repos/lucas42/{repo}/commits/{sha}/check-runs'
    )
    checks = json.loads(result)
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
    failing = [(r["name"], r["conclusion"]) for r in runs
               if r["conclusion"] not in ("success", "skipped", "neutral", None)]
    return "failing", failing

def merge_pr(repo, pr_num):
    result = run(
        f'{GH_AS_AGENT} --app lucos-system-administrator '
        f'repos/lucas42/{repo}/pulls/{pr_num}/merge '
        f'--method PUT '
        f'-f merge_method="squash"'
    )
    return json.loads(result)

if __name__ == "__main__":
    mode = sys.argv[1] if len(sys.argv) > 1 else "update-checks"

    with open("/tmp/circleci-rollout-prs.json") as f:
        pr_map = json.load(f)

    if mode == "update-checks":
        print("=== Updating required status checks for all repos ===\n")
        for repo in REPOS:
            if repo in ALREADY_MERGED:
                print(f"{repo}: already merged, skipping")
                continue
            print(f"\n{repo}:")
            try:
                data = get_required_checks(repo)
                contexts = data.get("contexts", [])
                print(f"  Current: {contexts}")

                # Replace old build names with new one
                new_contexts = []
                changed = False
                build_added = False
                for ctx in contexts:
                    if ctx in OLD_BUILD_NAMES:
                        if not build_added:
                            new_contexts.append(NEW_BUILD_NAME)
                            build_added = True
                        changed = True
                    else:
                        new_contexts.append(ctx)

                if not changed:
                    print(f"  No change needed")
                    continue

                print(f"  New: {new_contexts}")
                update_required_checks(repo, new_contexts)
                print(f"  Updated!")
            except Exception as e:
                print(f"  ERROR: {e}")

    elif mode == "rerun-checks":
        print("=== Re-running convention-check workflows ===\n")
        for repo in REPOS:
            if repo in ALREADY_MERGED:
                continue
            pr_num = pr_map.get(repo)
            if not pr_num:
                continue
            print(f"\n{repo} PR #{pr_num}:")
            try:
                _, sha = get_pr_head_sha(repo)
                if not sha:
                    print(f"  No PR found")
                    continue
                rerun_failed_workflow(repo, sha)
            except Exception as e:
                print(f"  ERROR: {e}")

    elif mode == "merge":
        print("=== Merging PRs (waiting for CI to pass) ===\n")
        merged = []
        failed = []

        for repo in REPOS:
            if repo in ALREADY_MERGED:
                print(f"\n{repo}: already merged, skipping")
                continue
            pr_num = pr_map.get(repo)
            if not pr_num:
                print(f"\n{repo}: no PR")
                continue

            print(f"\n=== {repo} PR #{pr_num} ===")

            # Get head SHA
            result = run(
                f'{GH_AS_AGENT} --app lucos-system-administrator '
                f'repos/lucas42/{repo}/pulls/{pr_num}'
            )
            pr = json.loads(result)
            if pr["state"] != "open":
                print(f"  PR is {pr['state']}, skipping")
                if pr["state"] == "closed":
                    merged.append((repo, pr_num))
                continue

            sha = pr["head"]["sha"]

            # Wait for CI
            for attempt in range(60):  # up to 10 minutes
                ci_state, statuses = check_ci_status(repo, sha)
                print(f"  CI: {ci_state} (attempt {attempt+1})")
                if ci_state == "passing":
                    break
                elif ci_state == "failing":
                    failing_names = [s[0] for s in statuses]
                    print(f"  Failing: {failing_names}")
                    failed.append((repo, pr_num, f"CI failing: {failing_names}"))
                    break
                time.sleep(10)
            else:
                print(f"  TIMEOUT")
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

            if len(merged) + len(failed) < len([r for r in REPOS if r not in ALREADY_MERGED]):
                print(f"  Waiting 60s...")
                time.sleep(60)

        print(f"\n=== Summary ===")
        print(f"Merged: {len(merged)} + 2 already merged = {len(merged)+2} total")
        print(f"Failed: {len(failed)}")
        for f in failed:
            print(f"  FAIL: {f}")

    elif mode == "check-status":
        print("=== Checking CI status for all open PRs ===\n")
        for repo in REPOS:
            if repo in ALREADY_MERGED:
                print(f"{repo}: already merged")
                continue
            pr_num = pr_map.get(repo)
            if not pr_num:
                continue
            try:
                result = run(
                    f'{GH_AS_AGENT} --app lucos-system-administrator '
                    f'repos/lucas42/{repo}/pulls/{pr_num}'
                )
                pr = json.loads(result)
                sha = pr["head"]["sha"]
                ci_state, statuses = check_ci_status(repo, sha)
                print(f"{repo} #{pr_num}: {ci_state}")
                if ci_state == "failing":
                    for s in statuses:
                        print(f"  FAIL: {s}")
            except Exception as e:
                print(f"{repo}: ERROR {e}")
