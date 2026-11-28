import { readFile } from "node:fs/promises";
import { basename } from "node:path";

import { prompt } from "@grok/agent-sdk";
import { defineTool } from "@grok/agent-sdk/tools";
import { z } from "zod";

import { resolveSendable } from "../lib/outputs.js";

// The SDK's own post-file tool only accepts types Slack previews inline (no
// .xlsx), so this uploads directly with the bot token.
export default defineTool({
  description: prompt`
    Upload a file into the current Slack thread right away and return its permalink.
    Works for files you created (create_spreadsheet, or shell output in your
    workspace) and for files under /data or /repos.
    Use an absolute path. Mention the file in your reply; link it as [name](permalink) if useful.
  `,
  inputSchema: z.object({
    path: z.string().min(1).describe("Absolute path to the file."),
    title: z.string().max(250).optional().describe("Title shown in Slack. Defaults to the file name."),
    comment: z.string().max(1000).optional().describe("Short text posted with the file."),
  }),
  async execute({ path, title, comment }, ctx) {
    const real = await resolveSendable(path, ctx.workspaceDir);
    const attributes = ctx.session.auth?.attributes ?? {};
    const channelId = attributes["channel_id"];
    const threadTs = attributes["thread_ts"];
    if (typeof channelId !== "string" || typeof threadTs !== "string") {
      return { content: [{ type: "text", text: "Not in a Slack thread, so there is nowhere to send the file." }], isError: true };
    }
    const filename = basename(real);
    const client = await ctx.host.slack.getClient();
    const result = await client.filesUploadV2({
      channel_id: channelId,
      thread_ts: threadTs,
      file: await readFile(real),
      filename,
      title: title ?? filename,
      ...(comment === undefined ? {} : { initial_comment: comment }),
    });
    return { sent: filename, permalink: permalinkOf(result) };
  },
});

// filesUploadV2 nests per-file completions: { files: [{ files: [{ permalink }] }] }.
function permalinkOf(result: unknown): string | undefined {
  const outer = (result as { files?: { files?: { permalink?: string }[] }[] }).files;
  return outer?.[0]?.files?.[0]?.permalink;
}
