#!/usr/bin/env python3
"""
Estate-wide migration: update dependabot-auto-merge workflow to pass secrets.
- Pin to 68508cfc58d01f36f9968751041416a352405173
- Add CODE_REVIEWER_APP_ID and CODE_REVIEWER_PRIVATE_KEY secrets block
"""
import subprocess
import json
import sys
import time
import base64

NEW_PIN = "68508cfc58d01f36f9968751041416a352405173"
BRANCH = "fix/dependabot-auto-merge-secrets"
GH_AGENT = "/home/lucas.linux/sandboxes/lucos_agent/gh-as-agent"
APP = "lucos-system-administrator"
FILENAMES = ["dependabot-auto-merge.yml", "auto-merge.yml"]


def gh(endpoint, *args):
    result = subprocess.run(
        [GH_AGENT, "--app", APP, endpoint] + list(args),
        capture_output=True, text=True
    )
    if result.returncode != 0:
        raise RuntimeError(result.stderr[:400].strip())
    return json.loads(result.stdout) if result.stdout.strip() else {}


def migrate_repo(owner_repo):
    print(f"\n  [{owner_repo}] Starting...")

    # Find the workflow file on main
    workflow_file = None
    workflow_path = None
    current_content = None
    file_sha = None

    for fname in FILENAMES:
        path = f".github/workflows/{fname}"
        try:
            data = gh(f"repos/{owner_repo}/contents/{path}")
            if "content" in data:
                workflow_file = fname
                workflow_path = path
                current_content = base64.b64decode(data["content"]).decode()
                file_sha = data["sha"]
                break
        except Exception:
            continue

    if not workflow_file:
        print(f"  [{owner_repo}] ERROR: no workflow file found")
        return False, "no workflow file found"

    # Check if already up to date
    if NEW_PIN in current_content and "CODE_REVIEWER_APP_ID" in current_content:
        print(f"  [{owner_repo}] Already up to date, skipping")
        return True, "already updated"

    # Rebuild file: replace uses: line and any existing secrets block
    lines = current_content.split('\n')
    new_lines = []
    i = 0
    replaced = False
    while i < len(lines):
        line = lines[i]
        if '    uses: lucas42/.github/.github/workflows/dependabot-auto-merge.yml@' in line:
            new_lines.append(f"    uses: lucas42/.github/.github/workflows/dependabot-auto-merge.yml@{NEW_PIN}")
            i += 1
            # Skip any existing secrets: block
            if i < len(lines) and lines[i].strip() == 'secrets:':
                i += 1
                while i < len(lines) and lines[i].startswith('      '):
                    i += 1
            # Add new secrets block
            new_lines.append("    secrets:")
            new_lines.append("      CODE_REVIEWER_APP_ID: ${{ secrets.CODE_REVIEWER_APP_ID }}")
            new_lines.append("      CODE_REVIEWER_PRIVATE_KEY: ${{ secrets.CODE_REVIEWER_PRIVATE_KEY }}")
            replaced = True
        else:
            new_lines.append(line)
            i += 1

    if not replaced:
        print(f"  [{owner_repo}] ERROR: could not find uses: line")
        return False, "uses: line not found"

    new_content = '\n'.join(new_lines)

    # Get main branch SHA
    try:
        main_ref = gh(f"repos/{owner_repo}/git/ref/heads/main")
        main_sha = main_ref["object"]["sha"]
    except Exception as e:
        print(f"  [{owner_repo}] ERROR getting main SHA: {e}")
        return False, "could not get main SHA"

    # Create branch (may already exist)
    branch_existed = False
    try:
        gh(f"repos/{owner_repo}/git/refs",
           "--method", "POST",
           "-f", f"ref=refs/heads/{BRANCH}",
           "-f", f"sha={main_sha}")
        print(f"  [{owner_repo}] Created branch {BRANCH}")
    except Exception as e:
        if "already exists" in str(e).lower():
            print(f"  [{owner_repo}] Branch already exists")
            branch_existed = True
        else:
            print(f"  [{owner_repo}] ERROR creating branch: {e}")
            return False, "could not create branch"

    # Get file SHA on the branch using ?ref= query param in URL
    branch_file_sha = file_sha  # default to main's SHA
    if branch_existed:
        try:
            branch_data = gh(f"repos/{owner_repo}/contents/{workflow_path}?ref={BRANCH}")
            if "sha" in branch_data:
                branch_file_sha = branch_data["sha"]
                branch_content = base64.b64decode(branch_data["content"]).decode()
                # If branch already has the correct content, skip commit
                if NEW_PIN in branch_content and "CODE_REVIEWER_APP_ID" in branch_content:
                    print(f"  [{owner_repo}] Branch already has correct content")
                    # Check if PR exists
                    try:
                        prs = gh(f"repos/{owner_repo}/pulls",
                                 "-f", f"head=lucas42:{BRANCH}",
                                 "-f", "state=open")
                        if prs and len(prs) > 0:
                            pr_url = prs[0].get("html_url", "unknown")
                            print(f"  [{owner_repo}] PR already exists: {pr_url}")
                            return True, pr_url
                    except Exception:
                        pass
        except Exception as e:
            print(f"  [{owner_repo}] WARNING: could not read branch file, using main SHA: {e}")

    # Commit updated file to branch
    encoded = base64.b64encode(new_content.encode()).decode()
    commit_msg = (
        f"Pass Code Reviewer secrets to dependabot-auto-merge workflow\n\n"
        f"Update pin to {NEW_PIN} and add secrets block. Without these secrets,\n"
        f"the shared workflow falls back to GITHUB_TOKEN which suppresses push\n"
        f"events and prevents CodeQL from running on merge commits."
    )
    try:
        gh(f"repos/{owner_repo}/contents/{workflow_path}",
           "--method", "PUT",
           "-f", f"message={commit_msg}",
           "-f", f"content={encoded}",
           "-f", f"sha={branch_file_sha}",
           "-f", f"branch={BRANCH}")
        print(f"  [{owner_repo}] File committed")
    except Exception as e:
        print(f"  [{owner_repo}] ERROR committing: {e}")
        return False, f"commit failed: {str(e)[:100]}"

    # Create PR
    pr_body = (
        f"Update `{workflow_file}` to pass Code Reviewer App secrets to the shared reusable workflow.\n\n"
        f"Without these secrets, the shared workflow falls back to `GITHUB_TOKEN` for the actual merge. "
        f"GITHUB_TOKEN-based merges don't trigger `push` events, so CodeQL never runs on the merge commit "
        f"— causing the `valid-required-status-checks` convention to fail persistently.\n\n"
        f"Also updates the pin to `{NEW_PIN}` (current HEAD of `lucas42/.github`) which declares these "
        f"secrets in its `workflow_call` definition. The old pin predated that declaration and caused "
        f"`startup_failure` for non-Dependabot PRs when secrets were passed."
    )
    try:
        pr = gh(f"repos/{owner_repo}/pulls",
                "--method", "POST",
                "-f", "title=Pass Code Reviewer secrets to dependabot-auto-merge workflow",
                "-f", f"head={BRANCH}",
                "-f", "base=main",
                "--field", f"body={pr_body}")
        pr_url = pr.get("html_url", "unknown")
        print(f"  [{owner_repo}] PR: {pr_url}")
        return True, pr_url
    except Exception as e:
        # PR might already exist
        err_str = str(e)
        if "already exists" in err_str.lower() or "A pull request already exists" in err_str:
            print(f"  [{owner_repo}] PR already exists")
            try:
                prs = gh(f"repos/{owner_repo}/pulls",
                         "--jq", f'.[] | select(.head.ref == "{BRANCH}") | .html_url')
                return True, "PR already existed"
            except Exception:
                return True, "PR already existed"
        print(f"  [{owner_repo}] ERROR creating PR: {e}")
        return False, f"PR creation failed"


REPOS_TODO = [
    "lucas42/lucos",
    "lucas42/lucos_agent",
    "lucas42/lucos_agent_coding_sandbox",
    "lucas42/lucos_antigravity_config",
    "lucas42/lucos_arachne",
    "lucas42/lucos_authentication",
    "lucas42/lucos_backups",
    "lucas42/lucos_claude_config",
    "lucas42/lucos_comhra",
    "lucas42/lucos_configy",
    "lucas42/lucos_contacts",
    "lucas42/lucos_contacts_fb_import",
    "lucas42/lucos_contacts_googlesync_import",
    "lucas42/lucos_contacts_gphotos_import",
    "lucas42/lucos_creds",
    "lucas42/lucos_deploy_orb",
    "lucas42/lucos_dns",
    "lucas42/lucos_docker_health",
    "lucas42/lucos_eolas",
    "lucas42/lucos_locations",
    "lucas42/lucos_loganne",
    "lucas42/lucos_loganne_pythonclient",
    "lucas42/lucos_mail",
    "lucas42/lucos_media_import",
    "lucas42/lucos_media_linuxplayer",
    "lucas42/lucos_media_manager",
    "lucas42/lucos_media_metadata_api",
    "lucas42/lucos_media_metadata_manager",
    "lucas42/lucos_media_seinn",
    "lucas42/lucos_media_weightings",
    "lucas42/lucos_mockauthentication",
    "lucas42/lucos_monitoring",
    "lucas42/lucos_navbar",
    "lucas42/lucos_notes",
    "lucas42/lucos_photos",
    "lucas42/lucos_photos_android",
    "lucas42/lucos_private",
    "lucas42/lucos_pubsub",
    "lucas42/lucos_root",
    "lucas42/lucos_router",
    "lucas42/lucos_scenes",
    "lucas42/lucos_schedule_tracker",
    "lucas42/lucos_schedule_tracker_pythonclient",
    "lucas42/lucos_scheduled_scripts",
    "lucas42/lucos_static_media",
    "lucas42/lucos_time",
    "lucas42/lucos_time_component",
    "lucas42/lukeblaney_blog",
    "lucas42/lukeblaney_co_uk",
    "lucas42/lukeblaney_cv",
    "lucas42/semweb",
    "lucas42/vue-leaflet-antimeridian",
]

BATCH_SIZE = 5
results = {}

for batch_start in range(0, len(REPOS_TODO), BATCH_SIZE):
    batch = REPOS_TODO[batch_start:batch_start + BATCH_SIZE]
    batch_num = batch_start // BATCH_SIZE + 1
    total_batches = (len(REPOS_TODO) + BATCH_SIZE - 1) // BATCH_SIZE
    print(f"\n=== Batch {batch_num}/{total_batches} ({batch_start+1}-{min(batch_start+BATCH_SIZE, len(REPOS_TODO))} of {len(REPOS_TODO)}) ===")
    for repo in batch:
        success, detail = migrate_repo(repo)
        results[repo] = (success, detail)
        sys.stdout.flush()

    if batch_start + BATCH_SIZE < len(REPOS_TODO):
        print(f"\nWaiting 60s before next batch...")
        sys.stdout.flush()
        time.sleep(60)

print("\n\n=== MIGRATION SUMMARY ===")
success_count = sum(1 for s, _ in results.values() if s)
fail_count = len(results) - success_count
already_done = sum(1 for s, d in results.values() if s and "already" in d)
new_prs = success_count - already_done
print(f"Total: {len(results)} | New PRs: {new_prs} | Already done: {already_done} | Failed: {fail_count}")
print()
for repo, (success, detail) in results.items():
    status = "✓" if success else "✗"
    print(f"  {status} {repo}: {detail}")
