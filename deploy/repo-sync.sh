#!/bin/sh
# Clone each repo in /sync/repos.txt into /repos/<name>, then fetch and hard
# reset it every SYNC_INTERVAL_SECONDS. Credentials come from GIT_TOKEN, used
# through a credential helper so they never land in .git/config.
set -eu

if [ -n "${GIT_TOKEN:-}" ]; then
  git config --global credential.helper \
    '!f() { echo username=x-access-token; echo "password=$GIT_TOKEN"; }; f'
fi

sync_once() {
  grep -vE '^\s*(#|$)' /sync/repos.txt | while read -r name url branch; do
    dest="/repos/$name"
    branch="${branch:-main}"
    if [ ! -d "$dest/.git" ]; then
      echo "clone $name"
      git clone --quiet --branch "$branch" --single-branch "$url" "$dest" || continue
    else
      git -C "$dest" fetch --quiet origin "$branch" \
        && git -C "$dest" reset --quiet --hard "origin/$branch" \
        || echo "sync failed: $name"
    fi
  done
}

while true; do
  sync_once
  sleep "${SYNC_INTERVAL_SECONDS:-300}"
done
