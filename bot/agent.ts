import { defineAgent } from "@grok/agent-sdk";

import { STATE_ROOT } from "./lib/paths.js";

export default defineAgent({
  description: "Answers questions in Slack using internal repos, mounted files, and internal data.",

  // The default is grok-4.7 with reasoning_effort=high, fast=true. Pin it so an
  // SDK upgrade does not change the model under you.
  model: {
    id: "grok-4.7",
    params: [
      { id: "reasoning_effort", value: "high" },
      { id: "fast", value: "true" },
    ],
  },

  local: {
    // Features over tight sandboxing: shell has network and the whole
    // container filesystem, and Slack follow-ups can steer a running turn.
    // The container is the boundary: non-root, no capabilities, :ro mounts,
    // and no credentials that can write to our systems. See README.
    sandbox: false,
    // Session workspaces (one per Slack thread) live on the state volume.
    cwd: `${STATE_ROOT}/workspaces`,
  },

  // `tools` is omitted on purpose: the agent gets Cursor's full standard
  // toolset, including new platform tools as they ship.

  // Caps concurrent model turns across all threads; extra turns queue.
  concurrency: { maxRunningTurns: 4 },

  builtinTools: { reminders: true },
});
