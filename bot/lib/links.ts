/**
 * Web URL for a file tree at one commit, for GitHub, GitHub Enterprise,
 * GitLab, and Bitbucket-style hosts. Pinning the commit keeps a link valid
 * after the branch moves. Returns null when the remote is not recognizable.
 */
export function browseUrlFor(remote: string, sha: string): string | null {
  const match =
    /^(?:https?:\/\/(?:[^@/]+@)?|ssh:\/\/git@|git@)([^/:]+)[/:](.+?)(?:\.git)?\/?$/.exec(remote.trim());
  if (match === null) return null;
  const [, host, repoPath] = match;
  if (host === undefined || repoPath === undefined) return null;
  const base = `https://${host}/${repoPath}`;
  if (host.includes("gitlab")) return `${base}/-/blob/${sha}`;
  if (host.includes("bitbucket")) return `${base}/src/${sha}`;
  return `${base}/blob/${sha}`;
}
