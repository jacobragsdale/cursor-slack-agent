import { slackChannel } from "@grok/agent-sdk/channels/slack";

// Socket Mode: the container only dials out to Slack, so it needs no public
// ingress. The Slack app is ours, created from deploy/slack-manifest.json at
// api.slack.com (not through Cursor's dashboard wizard). Reads
// SLACK_AGENT_SLACK_BOT_TOKEN (xoxb-) and SLACK_AGENT_SLACK_APP_TOKEN (xapp-).
export default slackChannel({
  envPrefix: "SLACK_AGENT",

  // Each top-level DM gets its own session and thread, rather than one long
  // session per person.
  continuation: "slack.dmthread/v2",

  // Stream mode sends Slack `markdown_text`, so [label](url) renders as a
  // clickable link. Files go up through the send_file tool.
  reply: {
    mode: "stream",
    reasoningCard: true,
    toolCards: true,
  },

  policy: {
    // Slack Connect guests cannot drive the agent.
    blockExternals: true,
    // Anyone in the thread can continue it ("thread", the default). Use
    // "author" to keep it between the agent and whoever started it.
    respondTo: "thread",
  },

  suggestedPrompts: [
    { title: "Find code", message: "Where do we handle authentication in our services?" },
    { title: "Explain a repo", message: "Give me a tour of one of the repos you can see." },
    { title: "Pull data", message: "What internal data can you query?" },
  ],
});
