# ChatGPT bridge: this fork and how it stays current

This fork of [freema/openclaw-mcp](https://github.com/freema/openclaw-mcp) lets ChatGPT talk to OpenClaw
agents: one agent, or several through one server. Each ChatGPT chat gets its own OpenClaw session (`OPENCLAW_SESSION_PREFIX`, see
[configuration](../docs/configuration.md)).

## Branches
| Branch           | Holds                                                         |
|------------------|---------------------------------------------------------------|
| `main`           | An exact copy of upstream `main`. Never commit to it.         |
| `chatgpt-bridge` | `main` plus our commits. The default branch. Deploys from it. |

See our commits: `git log main..chatgpt-bridge`.

## How it stays current
1. GitHub, Mondays 04:00 UTC: `.github/workflows/sync-upstream.yml` rebases `chatgpt-bridge` on upstream
   `main`. It runs lint, format check, type check, tests and build. Then it pushes `main` and `chatgpt-bridge`.
2. The host, Tuesdays 06:00: `openclaw-mcp-update.timer` runs `deploy/update-bridge.sh`. The script checks out
   the new `chatgpt-bridge`, installs, type-checks, tests, builds and starts the server once. Then it restarts
   `chatgpt-bridge.service`.
3. If a step fails, nothing goes live. GitHub pushes nothing; the host goes back to the previous commit.
   Both open an issue in this repo.

Upstream release workflows are disabled in this fork (`ci.yml`, `publish.yml`, `publish-mcp-registry.yml`,
`release.yml`). This fork publishes nothing.

## Token for the sync
GitHub refuses a push that changes a workflow file unless the token has the Workflows permission.
`GITHUB_TOKEN` cannot get it. Upstream changes `.github/workflows/` often.
- Create a fine-grained token. Owner: `hautomation-office`. Repository: `openclaw-mcp` only.
  Permissions: Contents read and write, Workflows read and write.
- Save it as the Actions secret `SYNC_TOKEN`: `gh secret set SYNC_TOKEN -R hautomation-office/openclaw-mcp`.
- Without it, the sync works until upstream changes a workflow file. Then it fails and opens an issue.

## Fix a failed sync by hand
```bash
git fetch upstream && git switch chatgpt-bridge
git rebase upstream/main        # resolve conflicts, then: git rebase --continue
npm ci && npm run lint && npm run typecheck && npm run test:run && npm run build
git push origin upstream/main:main
git push --force-with-lease origin chatgpt-bridge
```

## Set up a host
1. Install OpenAI `tunnel-client` in `~/.local/opt/tunnel-client`. Set up the profile `openclaw-jen`. Its MCP
   command is `~/.config/chatgpt-bridge/run-mcp.sh`.
2. Check out the deploy copy as a worktree of a clone of this repo:
   `git worktree add --detach ~/.local/opt/openclaw-mcp origin/chatgpt-bridge`.
3. Build it once: `cd ~/.local/opt/openclaw-mcp && npm ci && npm run build`.
4. `run-mcp.sh` sets the environment, then runs `node ~/.local/opt/openclaw-mcp/dist/index.js --transport stdio`.
   Read the Gateway token from a mode 600 file. Never put it on the command line.
   - One agent: `OPENCLAW_URL`, `OPENCLAW_GATEWAY_TOKEN`, `OPENCLAW_AGENT_ID`,
     `OPENCLAW_SESSION_PREFIX=agent:<agentId>:chatgpt`.
   - Several agents: `OPENCLAW_INSTANCES` with one instance per agent, all on the same Gateway, each with its own
     `name` and `agentId`, and `OPENCLAW_SESSION_PREFIX='agent:{agent}:chatgpt'`. Leave `OPENCLAW_MODEL` unset.
     ChatGPT picks the agent with the tools' `instance` parameter. Example:
     `OPENCLAW_INSTANCES='[{"name":"pam","url":"http://127.0.0.1:18789","token":"'"$TOKEN"'","agentId":"main","default":true},{"name":"moss","url":"http://127.0.0.1:18789","token":"'"$TOKEN"'","agentId":"moss"}]'`
5. Copy `deploy/systemd/*` to `~/.config/systemd/user/`. Then run
   `systemctl --user daemon-reload && systemctl --user enable --now chatgpt-bridge.service openclaw-mcp-update.timer`.
6. On the OpenClaw Gateway, set `gateway.http.endpoints.chatCompletions.enabled` to `true`.
