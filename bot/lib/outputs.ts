import { mkdir, realpath } from "node:fs/promises";
import { extname, join, sep } from "node:path";

import { DATA_DIR, REPOS_DIR } from "./paths.js";

/** Generated files land here, inside the session (Slack thread) workspace. */
export async function outputPath(workspaceDir: string, filename: string, ext: string): Promise<string> {
  const stem = filename
    .replace(/\.[A-Za-z0-9]+$/, "")
    .replace(/[^A-Za-z0-9._ -]+/g, "-")
    .trim()
    .slice(0, 100);
  const dir = join(workspaceDir, "outputs");
  await mkdir(dir, { recursive: true });
  return join(dir, `${stem || "file"}${ext}`);
}

/** Types people open from Slack. Executables and archives are left out on purpose. */
export const SENDABLE_EXTENSIONS = new Set([
  ".xlsx", ".csv", ".pdf",
  ".md", ".txt", ".json", ".log", ".html",
  ".png", ".jpg", ".jpeg", ".gif", ".svg",
]);

/**
 * Resolve `path` (after symlinks) and confirm it sits under the session
 * workspace or a read-only mount. Anything under /data or /repos can be sent
 * to whoever is in the thread, so only mount what everyone may see.
 */
export async function resolveSendable(path: string, workspaceDir: string): Promise<string> {
  const real = await realpath(path);
  const roots = [await realpath(workspaceDir), DATA_DIR, REPOS_DIR];
  if (!roots.some((root) => real === root || real.startsWith(`${root}${sep}`))) {
    throw new Error(`${path} is outside the workspace, ${DATA_DIR}, and ${REPOS_DIR}.`);
  }
  const ext = extname(real).toLowerCase();
  if (!SENDABLE_EXTENSIONS.has(ext)) {
    throw new Error(`${ext || "No extension"} is not sendable. Allowed: ${[...SENDABLE_EXTENSIONS].join(", ")}.`);
  }
  return real;
}
