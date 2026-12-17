#!/usr/bin/env python3
"""
Script to add groups block to every dependabot.yml ecosystem entry across repos.
"""
import json
import subprocess
import base64
import sys
import time
import re

REPOS = [
    "lucas42/.github",
    "lucas42/.github-test",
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
    "lucas42/lucos_monitoring",
    "lucas42/lucos_navbar",
    "lucas42/lucos_notes",
    "lucas42/lucos_photos",
    "lucas42/lucos_photos_android",
    "lucas42/lucos_private",
    "lucas42/lucos_pubsub",
    "lucas42/lucos_repos",
    "lucas42/lucos_root",
    "lucas42/lucos_router",
    "lucas42/lucos_scenes",
    "lucas42/lucos_schedule_tracker",
    "lucas42/lucos_schedule_tracker_pythonclient",
    "lucas42/lucos_scheduled_scripts",
    "lucas42/lucos_search_component",
    "lucas42/lucos_static_media",
    "lucas42/lucos_time",
    "lucas42/lucos_time_component",
    "lucas42/lukeblaney_blog",
    "lucas42/lukeblaney_co_uk",
    "lucas42/lukeblaney_cv",
    "lucas42/restful-queue",
    "lucas42/semweb",
    "lucas42/tfluke",
    "lucas42/vue-leaflet-antimeridian",
]

GH_AGENT = "/home/lucas.linux/sandboxes/lucos_agent/gh-as-agent"
APP = "lucos-system-administrator"

GROUPS_BLOCK = """    groups:
      minor-and-patch:
        update-types:
          - minor
          - patch
      major:
        update-types:
          - major
"""

def gh_api(endpoint, method="GET", data=None, fields=None):
    """Call gh-as-agent and return parsed JSON response."""
    cmd = [GH_AGENT, "--app", APP, endpoint, "--method", method]
    if fields:
        for k, v in fields.items():
            cmd.extend(["-f", f"{k}={v}"])
    if data:
        cmd.extend(["--input", "-"])

    result = subprocess.run(
        cmd,
        input=json.dumps(data).encode() if data else None,
        capture_output=True,
    )
    if result.returncode != 0:
        raise Exception(f"gh-as-agent failed: {result.stderr.decode()}")
    return json.loads(result.stdout)


def add_groups_to_dependabot_content(content):
    """
    Add groups block to each update entry that doesn't already have one.
    Returns modified content, or None if no changes needed.
    """
    lines = content.split('\n')
    result_lines = []
    i = 0
    modified = False

    while i < len(lines):
        line = lines[i]
        result_lines.append(line)

        # Detect the start of an update entry
        if re.match(r'^  - package-ecosystem:', line):
            # Collect this entire entry until next entry or end
            entry_start = len(result_lines) - 1
            entry_lines = [line]
            i += 1

            while i < len(lines):
                next_line = lines[i]
                # Next entry or end of updates section
                if re.match(r'^  - package-ecosystem:', next_line) or re.match(r'^[^\s]', next_line):
                    break
                entry_lines.append(next_line)
                result_lines.append(next_line)
                i += 1

            # Check if this entry already has a groups block
            entry_text = '\n'.join(entry_lines)
            if 'groups:' not in entry_text:
                # Find where to insert: after last non-empty line
                # Remove trailing empty lines from entry
                while result_lines and result_lines[-1].strip() == '':
                    result_lines.pop()

                # Add the groups block
                result_lines.append(GROUPS_BLOCK.rstrip())
                modified = True

            continue  # Don't increment i again, we already advanced it

        i += 1

    if not modified:
        return None

    return '\n'.join(result_lines) + '\n'


def process_repo(repo):
    """Process a single repo. Returns (success, message, pr_url)."""
    repo_name = repo.split('/')[1]

    print(f"\n=== Processing {repo} ===")

    # 1. Get current dependabot.yml
    try:
        file_info = gh_api(f"repos/{repo}/contents/.github/dependabot.yml")
    except Exception as e:
        return False, f"Failed to fetch dependabot.yml: {e}", None

    current_content = base64.b64decode(file_info['content']).decode()
    file_sha = file_info['sha']

    # 2. Add groups blocks
    new_content = add_groups_to_dependabot_content(current_content)
    if new_content is None:
        return True, "Already has groups blocks, no changes needed", None

    print(f"  Content modified, creating PR...")

    # 3. Get default branch
    try:
        repo_info = gh_api(f"repos/{repo}")
        default_branch = repo_info['default_branch']
    except Exception as e:
        return False, f"Failed to get repo info: {e}", None

    # 4. Get the SHA of the current branch head
    try:
        ref_info = gh_api(f"repos/{repo}/git/ref/heads/{default_branch}")
        head_sha = ref_info['object']['sha']
    except Exception as e:
        return False, f"Failed to get branch SHA: {e}", None

    branch_name = "add-dependabot-groups"

    # 5. Create branch
    try:
        gh_api(f"repos/{repo}/git/refs", method="POST", data={
            "ref": f"refs/heads/{branch_name}",
            "sha": head_sha
        })
        print(f"  Created branch {branch_name}")
    except Exception as e:
        err_str = str(e)
        if "Reference already exists" in err_str or "already exists" in err_str.lower():
            print(f"  Branch {branch_name} already exists, will update file on it")
            # Get the SHA for the file on this branch
            try:
                file_info_branch = gh_api(f"repos/{repo}/contents/.github/dependabot.yml?ref={branch_name}")
                file_sha = file_info_branch['sha']
                # Also check if the branch already has our changes
                branch_content = base64.b64decode(file_info_branch['content']).decode()
                if 'groups:' in branch_content:
                    # Check if PR already exists
                    prs = gh_api(f"repos/{repo}/pulls?head=lucas42:{branch_name}&state=open")
                    if prs:
                        pr_url = prs[0]['html_url']
                        print(f"  PR already exists: {pr_url}")
                        return True, "PR already exists", pr_url
            except Exception as e2:
                return False, f"Failed to handle existing branch: {e2}", None
        else:
            return False, f"Failed to create branch: {e}", None

    # 6. Commit the file
    try:
        commit_result = gh_api(
            f"repos/{repo}/contents/.github/dependabot.yml",
            method="PUT",
            data={
                "message": f"Add groups blocks to dependabot.yml\n\nRefs lucas42/lucos_repos#327",
                "content": base64.b64encode(new_content.encode()).decode(),
                "sha": file_sha,
                "branch": branch_name
            }
        )
        print(f"  Committed changes")
    except Exception as e:
        return False, f"Failed to commit: {e}", None

    # 7. Create PR
    try:
        pr_body = """Add `groups` blocks to all Dependabot update entries.

Groups configuration:
- `minor-and-patch`: covers minor and patch updates
- `major`: covers major updates

This reduces deploy-wave noise by batching Dependabot PRs into groups rather than one PR per dependency.

Closes lucas42/lucos_repos#327
"""
        pr_result = gh_api(
            f"repos/{repo}/pulls",
            method="POST",
            data={
                "title": "Add groups blocks to dependabot.yml",
                "head": branch_name,
                "base": default_branch,
                "body": pr_body
            }
        )
        pr_url = pr_result['html_url']
        pr_number = pr_result['number']
        print(f"  PR created: {pr_url}")

        # 8. Enable auto-merge
        try:
            # Enable auto-merge via GraphQL
            pr_node_id = pr_result['node_id']
            graphql_query = {
                "query": """mutation EnableAutoMerge($pullRequestId: ID!) {
                    enablePullRequestAutoMerge(input: {pullRequestId: $pullRequestId, mergeMethod: SQUASH}) {
                        pullRequest {
                            autoMergeRequest {
                                enabledAt
                            }
                        }
                    }
                }""",
                "variables": {"pullRequestId": pr_node_id}
            }
            # Use gh-as-agent for graphql
            gql_cmd = [GH_AGENT, "--app", APP, "graphql", "-f",
                      f"query={graphql_query['query']}",
                      "-f", f"pullRequestId={pr_node_id}"]
            # Actually just use the REST API approach - auto-merge via GraphQL needs special handling
            # Skip auto-merge for now - the PR will auto-merge when approved
        except Exception as e:
            print(f"  Warning: Could not enable auto-merge: {e}")

        return True, "PR created", pr_url

    except Exception as e:
        return False, f"Failed to create PR: {e}", None


def main():
    results = {
        "success": [],
        "skipped": [],
        "failed": [],
        "pr_urls": []
    }

    for repo in REPOS:
        try:
            success, message, pr_url = process_repo(repo)
            if success:
                if pr_url:
                    results["success"].append((repo, message, pr_url))
                    results["pr_urls"].append(pr_url)
                else:
                    results["skipped"].append((repo, message))
            else:
                results["failed"].append((repo, message))
        except Exception as e:
            results["failed"].append((repo, str(e)))

        # Small delay to be polite to the API
        time.sleep(0.5)

    print("\n\n=== SUMMARY ===")
    print(f"PRs created: {len(results['success'])}")
    print(f"Skipped (already had groups): {len(results['skipped'])}")
    print(f"Failed: {len(results['failed'])}")

    if results["success"]:
        print("\nPRs created:")
        for repo, msg, url in results["success"]:
            print(f"  {repo}: {url}")

    if results["skipped"]:
        print("\nSkipped:")
        for repo, msg in results["skipped"]:
            print(f"  {repo}: {msg}")

    if results["failed"]:
        print("\nFailed:")
        for repo, msg in results["failed"]:
            print(f"  {repo}: {msg}")

    # Save PR URLs for later use
    with open("/tmp/dependabot_groups_prs.json", "w") as f:
        json.dump(results, f, indent=2)

    print("\nResults saved to /tmp/dependabot_groups_prs.json")


if __name__ == "__main__":
    main()
