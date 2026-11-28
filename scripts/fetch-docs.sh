#!/bin/sh
# Download reference material into docs/vendor/ (gitignored: it is Cursor's
# content, not ours to redistribute).
#   - Cursor docs (Agent SDK, SDK, skills, MCP, hooks, self-hosting) as Markdown
#   - github.com/cursor/cookbook
#   - the @grok/agent-sdk and @cursor/sdk packages, unpacked (incl. SDK skills)
set -eu
root=$(cd "$(dirname "$0")/.." && pwd)
mkdir -p "$root/docs/vendor"
cd "$root/docs/vendor"

mkdir -p cursor && cd cursor
curl -fsSL -o llms.txt https://cursor.com/llms.txt
grep -oE 'https://cursor.com/docs/(agent-sdk|sdk|skills|mcp|rules|hooks|subagents|cloud-agent/self-hosted|cloud-agent/api/endpoints|agent/security|api)[^ #)]*\.md' llms.txt \
  | sort -u | while read -r url; do
    path=${url#https://cursor.com/}
    mkdir -p "$(dirname "$path")"
    curl -fsSL -o "$path" "$url" || echo "failed: $url" >&2
  done
cd ..

[ -d cursor-cookbook ] || git clone --quiet --depth 1 https://github.com/cursor/cookbook cursor-cookbook

agent_sdk=$(node -p "require('$root/package.json').dependencies['@grok/agent-sdk']")
mkdir -p pkg && cd pkg
for spec in "@grok/agent-sdk@$agent_sdk" @cursor/sdk; do
  tgz=$(npm pack --silent "$spec")
  dir=${tgz%.tgz}
  mkdir -p "$dir" && tar xzf "$tgz" -C "$dir" --strip-components=1 && rm "$tgz"
done
echo "docs/vendor ready"
