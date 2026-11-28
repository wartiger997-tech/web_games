#!/usr/bin/env node
/* Builds every game in games-next/ into public/games/<slug>/ for the Next.js hub.
   Each build uses GAME_BASE=/games/<slug>/ and an absolute OUT_DIR. */
import { readdirSync, mkdirSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve, join } from 'node:path';

const root = resolve(new URL('..', import.meta.url).pathname);
const gamesDir = join(root, 'games-next');
const publicDir = join(root, 'public', 'games');

const games = readdirSync(gamesDir, { withFileTypes: true })
  .filter((d) => d.isDirectory() && existsSync(join(gamesDir, d.name, 'src', 'game.ts')))
  .map((d) => d.name)
  .sort();

if (!games.length) {
  console.error('No games found in games-next/');
  process.exit(1);
}

console.log(`Building ${games.length} games → public/games/`);
for (const slug of games) {
  const outDir = join(publicDir, slug);
  mkdirSync(outDir, { recursive: true });
  const res = spawnSync('npx', ['vite', 'build'], {
    cwd: join(gamesDir, slug),
    env: {
      ...process.env,
      GAME_BASE: `/games/${slug}/`,
      OUT_DIR: outDir,
    },
    stdio: 'inherit',
  });
  if (res.status !== 0) {
    console.error(`Build failed: ${slug}`);
    process.exit(res.status || 1);
  }
}
console.log('All games built.');