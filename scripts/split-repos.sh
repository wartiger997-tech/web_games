#!/usr/bin/env bash
# Split the TypeScript monorepo into one standalone, deployable repo per game.
#
# Usage:
#   ./scripts/split-repos.sh                 # dry run, prints plan
#   SPLIT_DIR=../split ./scripts/split-repos.sh
#   GITHUB_USER=me SPLIT_DIR=../split ./scripts/split-repos.sh --push
#
# Each output is a self-contained npm workspace:
#   package.json (workspaces: packages/*, game)
#   packages/engine, packages/ui
#   game/ (index.html, src, vite.config.ts)
#   vercel.json (build: npm run build, output: game/dist)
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
for dir in "$ROOT"/games-next/*/; do
  name="$(basename "$dir")"
  out="$SPLIT_DIR/$name"
  echo "→ $name"
  if [[ $PUSH -eq 0 ]]; then
    echo "    [dry-run] would create $out with engine + ui + game/$name"
    continue
  fi

  rm -rf "$out"
  mkdir -p "$out/packages" "$out/game"
  cp -R "$ROOT/packages/engine" "$out/packages/engine"
  cp -R "$ROOT/packages/ui" "$out/packages/ui"
  cp -R "$dir"/. "$out/game/"
  rm -rf "$out/game/node_modules" "$out/game/dist"

  cat > "$out/package.json" <<EOF
{
  "name": "web-game-$name",
  "private": true,
  "workspaces": ["packages/*", "game"],
  "scripts": {
    "build": "npm run build --workspace=game",
    "dev": "npm run dev --workspace=game"
  },
  "devDependencies": {
    "typescript": "^5.7.0",
    "vite": "^7.0.0"
  }
}
EOF

  cat > "$out/tsconfig.base.json" <<'EOF'
{
  "compilerOptions": {
    "target": "ES2020",
    "lib": ["ES2020", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "strict": true,
    "noEmit": true,
    "skipLibCheck": true,
    "esModuleInterop": true,
    "forceConsistentCasingInFileNames": true,
    "resolveJsonModule": true,
    "isolatedModules": true,
    "useDefineForClassFields": true
  }
}
EOF

  cat > "$out/game/tsconfig.json" <<'EOF'
{
  "extends": "../tsconfig.base.json",
  "include": ["src", "vite.config.ts"]
}
EOF

  cat > "$out/vercel.json" <<'EOF'
{
  "buildCommand": "npm run build",
  "outputDirectory": "game/dist",
  "framework": "other"
}
EOF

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
echo "Done. Import each folder as a Vercel project (Framework: Other, Build: npm run build, Output: game/dist)."