# Slack agent (Cursor Agent SDK, self-hosted in Docker)

An internal, read-only Slack agent. People mention or DM it, and it answers from
our repos, mounted files, and internal data. It replies with clickable links and
can send Excel files into the thread. Excel is the only document format.

**Hosting rule:** everything runs in our Docker. The only traffic to Cursor is the
model calls. The Slack app is ours, and no agent, secret, connector, or state lives
on Cursor's platform. See [The Cursor boundary](#the-cursor-boundary).

It's built on Cursor's **Agent SDK** (`@grok/agent-sdk` 0.7.3, formerly `@cursor/bdk`),
which wraps `@cursor/sdk`. The SDK supplies the Slack channel, skills, MCP connections,
sessions, and `agent-sdk serve`. This project supplies the instructions, tools,
and config.

Status:

- `tsc`, `agent-sdk validate`, and `docker build` pass.
- In the running container, the server starts and the Slack channel waits for
  tokens.
- `list_repos` and `create_spreadsheet` were called directly in the container,
  and their output was checked: links, frozen header, filter, and number
  formats all came through.
- The internal-data MCP server is a placeholder. The connection is `optional`,
  so the agent runs without it.
- **Not yet run:** a real Slack turn and a real `send_file` upload. Both need a
  Cursor API key and the Slack app.

## Architecture

```text
 Slack ◀──(Socket Mode WSS + Web API, outbound only)──┐
                                                      │
┌──────────────── agent container ────────────────────┴─────┐
│ agent-sdk serve  (Node 22, non-root, no capabilities)     │
│   bot/channels/slack.ts     thread ⇄ session, streamed    │
│   bot/instructions.md       always-on system prompt       │
│   bot/skills/*              loaded on demand              │
│   bot/tools/                list_repos, create_spreadsheet│
│                             send_file                     │
│   bot/mcp-connections/      internal-data (read tools)    │
│ Full Cursor toolset, shell unsandboxed (network on)       │
│ Python 3 + pandas + openpyxl for data work                │
│ mounts: /repos:ro  /data/*:ro  /var/lib/agent-sdk (state) │
└───────┬───────────────────────────────┬───────────────────┘
        │ internal network              │ HTTPS: model calls only
        ▼                               ▼
  internal-data MCP              api.cursor.com / api2.cursor.sh
  (placeholder; will hold creds)
        ▲
  repo-sync (holds git token) ──writes──▶ repos volume
```

## How each requirement is met

| Requirement      | How                                                                                                                                                                                                                                         | Files                                                     |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| Slack            | `slackChannel` over Socket Mode, so there's no ingress. Each thread is one session, a follow-up continues it, and `@agent stop` interrupts.                                                                                                  | `bot/channels/slack.ts`, `deploy/slack-manifest.json`     |
| Clickable links  | Stream mode posts Slack `markdown_text`, so `[label](url)` renders as a link. `list_repos` returns a commit-pinned `browseUrl` (GitHub, GitLab, or Bitbucket), and the instructions require a link for every cited file, commit, or sent file. | `bot/lib/links.ts`, `bot/instructions.md`                 |
| Excel            | `create_spreadsheet` (exceljs): typed rows, tabs, number formats, `{text, url}` hyperlink cells, a frozen header, and an autofilter. For big or computed tables, the agent writes the workbook from Python (pandas/openpyxl) in its workspace. | `bot/tools/create_spreadsheet.ts`, `Dockerfile`           |
| Sending files    | `send_file` uploads with `files.uploadV2` into the current thread and returns the permalink. It accepts files from the session workspace, `/data`, or `/repos`, and only xlsx, csv, PDF, text, and image types.                                 | `bot/tools/send_file.ts`, `bot/lib/outputs.ts`            |
| Skills           | `bot/skills/<name>/SKILL.md`, where only the description stays in context until the model loads the skill.                                                                                                                                   | `bot/skills/repo-investigation/`                          |
| Local repos      | The `repo-sync` sidecar clones and pulls into a volume, which the agent mounts `:ro`. The git token stays in the sidecar.                                                                                                                    | `deploy/repos.txt`, `deploy/repo-sync.sh`                 |
| File mounts      | Bind-mount anything under `/data/<name>:ro`, and give it a line in `instructions.md`.                                                                                                                                                        | `compose.yaml`                                            |
| Internal data    | **Placeholder.** It's planned as an MCP server in its own container, filtered to `effects: "read"`, with the agent holding only a narrow bearer token for it. The connection is `optional: true` until the server exists.                    | `bot/mcp-connections/internal-data.ts`, `compose.yaml`    |
| Read-only        | Repo and data mounts are `:ro`, and MCP is filtered to read tools. The only credentials in the container are Cursor's and the Slack bot's, so it can't write to our systems.                                                                  |                                                           |

Why build file uploads ourselves: the SDK's built-in `post-file` tool (agentic reply
mode) hardcodes an extension allowlist without `.xlsx`.

## The Cursor boundary

These parts of the SDK put things on Cursor's platform. **Don't use them:**

| Avoid                                                           | Why                                                                        | Use instead                                                        |
| --------------------------------------------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `agent-sdk slack create`                                        | Creates the Slack app through Cursor's dashboard, as a Cursor-managed app   | Our own app from `deploy/slack-manifest.json`                       |
| `agent-sdk deploy`, `secret set`, `deployment …`                | Cursor-managed hosting and secret storage                                   | `docker compose`, with `.env` files from your secret store          |
| `defineConnection({ cursorAccount: true })`, per-user connections | MCP tools run on Cursor's backend with OAuth tokens stored there            | Self-hosted MCP servers on the internal network                     |
| `defineConnection({ agent: "<slug>" })` to hosted peers           | Calls agents deployed on Cursor                                             | Multiple agents in one `serve --dir`, which keeps peers local       |
| Cloud runtime / `extensions/cursor-cloud-agents`                 | Runs the agent on Cursor VMs                                                | Local runtime (the default)                                         |

`agent-sdk login` isn't needed: `serve` uses `CURSOR_API_KEY`. `ctx.host.kv`,
`ctx.host.files`, sessions, and traces live under `--state-root` on our volume.

**Enforce this at the network, not just in config.** Give the agent container an
egress allowlist at your firewall or egress proxy:

- Cursor, for model calls: `api.cursor.com`, `api2.cursor.sh`. These are the API
  hosts referenced in the SDK bundles. Confirm them on the first real turn by
  watching the firewall log, and tighten the list after.
- Slack: `slack.com`, `wss-primary.slack.com`, `wss-backup.slack.com`,
  `files.slack.com`.
- Nothing else. Internal data is reached over the Docker `internal` network.

Note that Cursor still sees prompts, tool outputs, and file contents that go into
model context, under your team's Privacy Mode setting. That's inherent to "LLM calls
on Cursor".

## Security posture: features over sandboxing

`local.sandbox` is **off**, and `tools` is omitted, so the agent gets Cursor's full
standard toolset. Shell has network access and can read the whole container. In
return:

- Docker's default seccomp and AppArmor profiles stay on. Turning the sandbox on
  needs both set to `unconfined`; I tested this, and the defaults block the
  sandbox's user namespaces.
- Slack follow-ups can steer a turn that's already running. The SDK only allows
  this when the sandbox is off.
- The agent can `curl` internal services, run pandas, and so on.

The container is the boundary:

- **Non-root.** The agent runs as non-root with `cap_drop: ALL` and
  `no-new-privileges`.
- **Read-only mounts.** `/repos` and `/data` are mounted `:ro`.
- **Credentials kept out.** The git token and (later) data credentials live in
  sidecars, so the agent can't read them. **Assume anyone who can message the
  bot can extract `CURSOR_API_KEY` and the Slack bot token** (shell inherits the
  environment). Scope the Slack app to this bot, and rotate both if a thread
  looks like an extraction attempt.
- **Network allowlist.** This is now the main control. With network-enabled
  shell, the firewall decides what the agent can reach. Allow Cursor, Slack, and
  only the internal hosts it should read.
- **Everything it can read can be posted.** `send_file` can send anything under
  `/data` and `/repos` to whoever is in the thread, so only mount what everyone
  who can reach the bot may see.

To tighten it later, set `local.sandbox: true` and add
`security_opt: [seccomp=unconfined, apparmor=unconfined]`. I tested the result:
writes go only to the session workspace, the network is blocked, and reads and
env stay open.

## Set up

### 1. Create the Slack app (ours, not Cursor-managed)

1. Go to api.slack.com/apps → **Create New App** → **From a manifest**, and paste
   `deploy/slack-manifest.json`. It's Socket Mode, with the SDK's standard scope
   set, including `files:write`. It was generated offline by
   `agent-sdk slack manifest --dry-run`.
2. **Basic Information → App-Level Tokens:** create one with `connections:write`.
   That's the `xapp-…` token.
3. **Install to Workspace**, and copy the `xoxb-…` bot token. If your workspace
   needs admin approval, request it here.
4. Optionally run `npx agent-sdk slack doctor --prefix SLACK_AGENT`, which checks
   the tokens against Slack.

### 2. Configure and run

```bash
npm install
cp .env.example .env                      # CURSOR_API_KEY, bearer, Slack tokens
cp .env.repo-sync.example .env.repo-sync  # read-only git token
$EDITOR deploy/repos.txt                  # repos to sync
docker compose up --build
```

To iterate without Docker, run `npx agent-sdk serve --dir . --dev`. That opens the
playground at `http://127.0.0.1:3000/app/playground`, with the Slack channel live
if its tokens are set. Without the sandbox, the agent can read
your laptop's files and env, so use a throwaway user or Docker.

To call one tool with no model turn and no API key:
`curl -H "authorization: Bearer $AGENT_SDK_BEARER_TOKEN" -d '{"input":{}}' http://127.0.0.1:3000/app/v1/tools/list_repos`

## Open decisions

1. **Internal data.** What sources and which queries? That decides the MCP
   sidecar's tools. The sidecar is still a placeholder in `compose.yaml`.
2. **Who can talk to it.** `blockExternals: true` keeps Slack Connect guests out.
   Limiting it to channels or a user group needs an `onAppMention`/`onDirectMessage`
   filter. This matters more now that shell is unsandboxed.
3. **Model.** It's pinned to the SDK default, `grok-4.7`, in `bot/agent.ts`.

## Local docs

Run `scripts/fetch-docs.sh` to download these into `docs/vendor/`, which is
gitignored because it's Cursor's content.


- `docs/vendor/cursor/`: 71 Markdown pages from cursor.com/docs. Start with
  `docs/agent-sdk/guides/slack.md`, `docs/agent-sdk/reference/*`, and the
  "Self-host securely" section of `docs/agent-sdk/deployment.md`.
- `docs/vendor/cursor-cookbook/`: Cursor's examples.
- `docs/vendor/pkg/grok-agent-sdk-0.7.3/skills/`: the SDK's own agent skills
  (`create-agent`, `setup-slack`, `debug`, `evals`). Ignore their `deploy` and
  `slack create` steps.
- `node_modules/@grok/agent-sdk/dist/*.d.ts`: types are the source of truth
  when they disagree with the docs.
