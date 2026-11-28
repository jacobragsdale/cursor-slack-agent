import { defineConnection } from "@grok/agent-sdk/connections";

// Internal data lives behind an MCP server in a separate container. The agent
// container holds only this narrow token, never the database or API creds,
// because the agent's shell can read its own environment.
//
// `${NAME}` templates resolve when the connection opens, not at import time.
export default defineConnection({
  url: "http://internal-data:8000/mcp",
  headers: { authorization: "Bearer ${INTERNAL_DATA_TOKEN}" },
  advertiseTools: true,
  // Expose read tools only. Write tools stay invisible to the model.
  effects: "read",
  // Start without the sidecar while it is still being built.
  optional: true,
});
