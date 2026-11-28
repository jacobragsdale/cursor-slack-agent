import { execFile } from "node:child_process";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";

import { defineTool } from "@grok/agent-sdk/tools";
import { z } from "zod";

import { browseUrlFor } from "../lib/links.js";
import { REPOS_DIR } from "../lib/paths.js";

const run = promisify(execFile);

type RepoSummary = {
  name: string;
  path: string;
  branch: string;
  head: string;
  lastCommit: string;
  /** Prefix for clickable file links: `${browseUrl}/path/to/file.ts#L10`. */
  browseUrl: string | null;
};


async function git(dir: string, ...args: string[]): Promise<string> {
  // safe.directory: the repos are owned by the sync container's user.
  const { stdout } = await run("git", ["-c", `safe.directory=${dir}`, "-C", dir, ...args]);
  return stdout.trim();
}

export default defineTool({
  description:
    "List the repositories mounted under /repos with their branch, HEAD commit, last commit time, and browseUrl for building clickable file links. Call this before searching code.",
  inputSchema: z.object({}),
  async execute() {
    const entries = await readdir(REPOS_DIR, { withFileTypes: true });
    const repos: RepoSummary[] = [];
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const path = join(REPOS_DIR, entry.name);
      try {
        const [branch, sha, lastCommit, remote] = await Promise.all([
          git(path, "rev-parse", "--abbrev-ref", "HEAD"),
          git(path, "rev-parse", "HEAD"),
          git(path, "log", "-1", "--format=%cI %s"),
          git(path, "remote", "get-url", "origin").catch(() => ""),
        ]);
        repos.push({
          name: entry.name,
          path,
          branch,
          head: sha.slice(0, 12),
          lastCommit,
          browseUrl: browseUrlFor(remote, sha),
        });
      } catch {
        // Not a git checkout (yet). The sync container may still be cloning it.
      }
    }
    return { repos };
  },
});
