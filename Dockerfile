# Agent SDK needs Node 22.13+ (never Bun). It ships per-platform binaries,
# so build on the same arch you deploy to. Python + pandas/openpyxl let the
# agent analyze data and write richer workbooks from its shell.
FROM node:22-bookworm-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends git ca-certificates curl jq ripgrep tini \
    python3 python3-pandas python3-openpyxl \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY bot ./bot

# Non-root, with a home for the SDK's cache. /repos and /data are mounted :ro.
RUN mkdir -p /var/lib/agent-sdk && chown -R node:node /var/lib/agent-sdk /app
USER node
ENV NODE_ENV=production

EXPOSE 3000
ENTRYPOINT ["/usr/bin/tini", "--"]
# The HTTP API (playground, /v1/sessions) is bearer-protected. Slack does not
# use it: the Slack channel connects out over Socket Mode.
CMD ["sh", "-c", "exec node_modules/.bin/agent-sdk serve --dir /app --host 0.0.0.0 --port 3000 --state-root /var/lib/agent-sdk --bearer-token \"$AGENT_SDK_BEARER_TOKEN\""]
