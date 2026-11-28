---
description: Use when someone asks how something works in our code, where it lives, or why it changed.
---

# Investigate a question about our code

1. Call `list_repos` and pick the repos that plausibly hold the answer. Say
   which you picked if it isn't obvious.
2. Search with `rg` (shell) or Grep, starting from the narrowest names in the
   question: identifiers, error strings, config keys, route paths.
3. Read the hits in context. Follow calls one or two hops, not the whole graph.
4. For "why" or "when" questions, use `git log -L`, `git log -S`, or
   `git blame` on the lines you found, and quote the commit hash and subject.
5. Answer with the conclusion first, then `repo/path/to/file.ts:123` links and
   any commit hashes. Mention how fresh the checkout is if `list_repos` shows
   it is more than a day old.
