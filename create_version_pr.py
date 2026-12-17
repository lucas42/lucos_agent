#!/usr/bin/env python3
"""
Creates a dockerfile-version-arg branch + PR for a single repo.
Usage: python3 create_version_pr.py <repo_name> <dockerfile1> [dockerfile2 ...]
"""
import subprocess, sys, os, tempfile, shutil

GH_AS_AGENT = os.path.expanduser("~/sandboxes/lucos_agent/gh-as-agent")
GIT_AS_AGENT = os.path.expanduser("~/sandboxes/lucos_agent/git-as-agent")
ADD_SCRIPT = os.path.expanduser("~/sandboxes/add_version_arg.py")
BRANCH = "dockerfile-version-arg"

def run(cmd, cwd=None, check=True):
    result = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True)
    if check and result.returncode not in (0, 2):  # 2 = no changes (from add script)
        print(f"STDERR: {result.stderr}", file=sys.stderr)
        result.check_returncode()
    return result

def main():
    repo = sys.argv[1]
    dockerfiles = sys.argv[2:]

    print(f"\n=== {repo} ===")

    # Check if branch already exists on remote
    check = subprocess.run(
        [GH_AS_AGENT, "--app", "lucos-system-administrator",
         f"repos/lucas42/{repo}/branches/{BRANCH}"],
        capture_output=True, text=True
    )
    if check.returncode == 0 and '"name"' in check.stdout:
        print(f"  Branch {BRANCH} already exists — checking for existing PR")
        # Check for existing PR
        pr_check = subprocess.run(
            [GH_AS_AGENT, "--app", "lucos-system-administrator",
             f"repos/lucas42/{repo}/pulls?head=lucas42:{BRANCH}&state=open",
             "--jq", "[.[] | {number:.number, url:.html_url}]"],
            capture_output=True, text=True
        )
        print(f"  Existing PRs: {pr_check.stdout.strip()}")
        return

    workdir = tempfile.mkdtemp()
    try:
        # Clone
        run(["git", "clone", "--quiet", f"git@github.com:lucas42/{repo}.git", workdir])

        # Branch
        run(["git", "checkout", "-b", BRANCH], cwd=workdir)

        # Modify Dockerfiles
        any_changed = False
        for df in dockerfiles:
            r = subprocess.run(["python3", ADD_SCRIPT, df], cwd=workdir, capture_output=True, text=True)
            print(f"  {r.stdout.strip()}")
            if r.returncode == 0:
                any_changed = True
            elif r.returncode != 2:
                print(f"  WARNING: script exited {r.returncode} for {df}: {r.stderr}", file=sys.stderr)

        if not any_changed:
            print(f"  No changes needed")
            return

        # Commit
        run(["git", "add", "-A"], cwd=workdir)
        commit_msg = (
            "Add ARG VERSION and ENV VERSION=$VERSION to Dockerfile(s)\n\n"
            "The deploy orb passes VERSION=$NEXT_VERSION at docker compose build time.\n"
            "Without ARG VERSION declared in the Dockerfile, Docker silently ignores\n"
            "the build arg. Without ENV VERSION=$VERSION, the value is unavailable at\n"
            "runtime (e.g. via the /_info endpoint).\n\n"
            "Refs lucas42/lucos_repos#328"
        )
        run([GIT_AS_AGENT, "--app", "lucos-system-administrator", "commit", "-m", commit_msg], cwd=workdir)

        # Push
        run(["git", "push", "origin", BRANCH], cwd=workdir)

        # Create PR
        pr_body = (
            "Adds `ARG VERSION` and `ENV VERSION=$VERSION` to all service Dockerfile(s) in this repo.\n\n"
            "**Why:** The deploy orb passes `VERSION=$NEXT_VERSION` at `docker compose build` time. "
            "Without `ARG VERSION`, Docker silently ignores the build arg. "
            "Without `ENV VERSION=$VERSION`, the value is unavailable at runtime "
            "(e.g. via the `/_info` endpoint).\n\n"
            "Part of the estate-wide rollout. Refs lucas42/lucos_repos#328."
        )
        result = subprocess.run(
            [GH_AS_AGENT, "--app", "lucos-system-administrator",
             f"repos/lucas42/{repo}/pulls",
             "--method", "POST",
             "-f", f"title=Add ARG VERSION and ENV VERSION=$VERSION to Dockerfile(s)",
             "-f", f"body={pr_body}",
             "-f", f"head={BRANCH}",
             "-f", "base=main",
             "--jq", "{number:.number, url:.html_url}"],
            capture_output=True, text=True
        )
        print(f"  PR created: {result.stdout.strip()}")
        if result.returncode != 0:
            print(f"  PR creation stderr: {result.stderr}", file=sys.stderr)

    finally:
        shutil.rmtree(workdir, ignore_errors=True)


if __name__ == "__main__":
    main()
