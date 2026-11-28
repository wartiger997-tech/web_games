#!/usr/bin/env bash
# Split this monorepo into one standalone, deployable repo per game.
#
# Usage:
#   ./scripts/split-repos.sh                 # dry run, prints plan
#   SPLIT_DIR=../split ./scripts/split-repos.sh
#   GITHUB_USER=me SPLIT_DIR=../split ./scripts/split-repos.sh --push
#
# Each output folder contains index.html, style.css, game.js, PLAN.md, vercel.json
# and its own git repo with a single commit, ready for `vercel import`.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SPLIT_DIR="${SPLIT_DIR:-$ROOT/../web-games-split}"
GITHUB_USER="${GITHUB_USER:-}"
PUSH=0
[[ "${1:-}" == "--push" ]] && PUSH=1

echo "Source : $ROOT"
echo "Output : $SPLIT_DIR"
echo "Push   : $PUSH (user: ${GITHUB_USER:-unset})"
echo

mkdir -p "$SPLIT_DIR"
for dir in "$ROOT"/games/*/; do
  name="$(basename "$dir")"
  out="$SPLIT_DIR/$name"
  echo "→ $name"
  if [[ $PUSH -eq 0 ]]; then
    echo "    [dry-run] would create $out and commit $(ls "$dir" | tr '\n' ' ')"
    continue
  fi
  rm -rf "$out"
  mkdir -p "$out"
  cp "$dir"index.html "$dir"style.css "$dir"game.js "$dir"PLAN.md "$dir"vercel.json "$out"/ 2>/dev/null || true
  (
    cd "$out"
    git init -q
    git add -A
    git -c user.name="web-games-bot" -c user.email="bot@example.com" commit -qm "Initial release: $name"
    if [[ -n "$GITHUB_USER" ]]; then
      git branch -M main
      git remote add origin "https://github.com/$GITHUB_USER/$name.git"
      git push -u origin main
    fi
  )
  echo "    created $out"
done

echo
echo "Done. Import each folder as a Vercel project (Framework: Other, Build: none, Output: .)."