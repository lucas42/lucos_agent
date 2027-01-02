# lucos_agent

A GitHub App used by AI agents to interact with GitHub on the [lucos](https://github.com/lucas42/lucos) infrastructure.

Actions taken with these credentials appear as bot accounts in the GitHub UI (e.g. `lucos-agent[bot]`), keeping bot activity clearly distinct from human activity.

## Contents

- **`get-token`** — shell script that generates a short-lived GitHub installation access token (valid 1 hour), printed to stdout
- **`gh-as-agent`** — wrapper around `gh api` that handles token generation internally; use this instead of calling `gh api` directly
- **`git-hooks/commit-msg`** — strips `Co-Authored-By` trailers using the harness's `noreply@anthropic.com` address from every commit message (warns on stderr, never blocks). Enforced via a global hooks path rather than in `git-as-agent`/`commit-claude-main`, because a hook sees the final message however it arrived (`-m`, `-F`, amend, cherry-pick, ...). Install with `git config --global core.hooksPath ~/sandboxes/lucos_agent/git-hooks` (also set by `lucos_agent_coding_sandbox`'s `lima.yaml`). Limitations: it replaces per-repo `.git/hooks/`, so `pre-commit install` will error in a repo until that's reconciled; and it fails open if the path is missing.
- **`commit-agent-memory.sh`**, **`prune-inboxes.sh`**, **`prune-worktrees.sh`**, **`refresh-sandboxes.sh`**, **`return-to-main.sh`** — maintenance jobs for the agent VM, run from cron (set up by `lucos_agent_coding_sandbox`). Logs and state are in `~/.local/state/lucos_agent/`
- **`post-turn-hook.sh`** — Claude Code Stop hook, registered in `~/.claude/settings.json`
- **`provision-repo-ci-secrets.sh`** — run by hand to set up secrets and settings on a new repo
- **`check-dependent`**, **`list-ready-issues`** — helpers for the coordinator's dispatch and unattended skills

The cron jobs and hook run from this checkout, so whatever is checked out here is what runs.

## Usage

Pull credentials from lucos_creds, then use `gh-as-agent` to make GitHub API calls:

```bash
scp -P 2202 "creds.l42.eu:lucos_agent/development/.env" .
./gh-as-agent repos/lucas42/{repo}/issues \
    --method POST \
    -f title="Issue title" \
    -f body="Issue body"
```

All `gh api` flags and arguments are passed through directly. There is no need to generate or manage tokens manually.

## How it works

`get-token` implements the [GitHub App authentication flow](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-an-installation-access-token-for-a-github-app):

1. Builds a short-lived JWT signed with the app's RSA private key (read from `APP_PEM` in `.env`)
2. Exchanges the JWT for an installation access token via the GitHub API

See `CLAUDE.md` for more technical detail, including notes on how the private key is stored in lucos_creds.


## Instructions for adding a new app/persona

1. Create the GitHub App and note the app_id (from the App's General settings page)
2. Install it on the lucas42 org and note the installation_id (from the installation URL)
3. Look up bot_user_id: curl -s 'https://api.github.com/users/<slug>%5Bbot%5D' | jq .id
4. Check the login field in the same response for exact bot_name casing
5. Add the private key to lucos_creds under a new variable
6. Add the entry to ~/sandboxes/lucos_agent/personas.json