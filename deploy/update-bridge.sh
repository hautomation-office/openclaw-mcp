#!/usr/bin/env bash
# Installs the newest chatgpt-bridge commit into the deploy checkout and restarts the bridge.
# Started weekly by openclaw-mcp-update.timer. Safe to run by hand.
# Deploys only a commit that installs, type-checks, passes the tests, builds and answers MCP.
# On failure it goes back to the previous commit and opens an issue in the fork.
# The whole body is one function: bash reads it before git changes this file.

main() {
  set -euo pipefail
  local dir="${OPENCLAW_MCP_DIR:-$HOME/.local/opt/openclaw-mcp}"
  local service="${BRIDGE_SERVICE:-chatgpt-bridge.service}"
  local repo='hautomation-office/openclaw-mcp'
  cd "$dir"

  git fetch --quiet origin chatgpt-bridge
  local current target
  current=$(git rev-parse HEAD)
  target=$(git rev-parse FETCH_HEAD)
  if [ "$current" = "$target" ]; then
    echo "Up to date: $(git log -1 --format='%h %s' "$current")"
    return 0
  fi
  echo "Updating $(git rev-parse --short "$current") -> $(git rev-parse --short "$target")"
  git log --format='  %h %s' "$current..$target"

  if build "$target"; then
    systemctl --user restart "$service"
    echo "Deployed $(git rev-parse --short "$target"), restarted $service."
    return 0
  fi

  echo "Update failed. Going back to $(git rev-parse --short "$current")." >&2
  build "$current" || echo "Rebuild of the previous commit failed too." >&2
  if command -v gh >/dev/null; then
    gh issue create --repo "$repo" --title "Local bridge update failed on $(hostname)" \
      --body "Target $target did not pass the local checks. Still running $current. Log: journalctl --user -u openclaw-mcp-update.service" \
      >/dev/null || true
  fi
  return 1
}

# Check out a commit, install, check and build it, then start it once over stdio.
build() {
  git checkout --quiet --detach "$1"
  npm ci --no-audit --no-fund --loglevel=error
  npm run --silent typecheck
  npm run --silent test:run
  npm run --silent build
  smoke_test
}

# The built server must answer initialize and list openclaw_chat. It makes no Gateway call.
smoke_test() {
  local init='{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"update-bridge","version":"1"}}}'
  local list='{"jsonrpc":"2.0","id":2,"method":"tools/list"}'
  local out
  out=$({ printf '%s\n%s\n' "$init" "$list"; sleep 3; } \
    | OPENCLAW_URL=http://127.0.0.1:9 timeout 20 node dist/index.js --transport stdio 2>/dev/null) || true
  grep -q '"openclaw_chat"' <<<"$out"
}

main "$@"
