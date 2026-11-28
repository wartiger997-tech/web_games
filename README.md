# Web Games Arcade

Eleven complete HTML5 games — six two-mechanic mashups and five classic clones — rebuilt on a **TypeScript + Vite + shared engine + Preact HUD + Next.js** stack.

| # | Game | Mashup / Clone | Stack entry |
|---|------|----------------|-------------|
| 01 | Tetromino Survivors | Vampire Survivors + Tetris | `games-next/01-tetromino-survivors/` |
| 02 | Merge Breaker | Suika + Brick Breaker | `games-next/02-merge-breaker/` |
| 03 | Flappy Paddle | Flappy Bird + Pong/Pinball | `games-next/03-flappy-paddle/` |
| 04 | Dungeon Sweeper | Minesweeper + Roguelike | `games-next/04-dungeon-sweeper/` |
| 05 | Beat Snake | Snake + Rhythm | `games-next/05-beat-snake/` |
| 06 | Match Defense | Tower Defense + Match-3 | `games-next/06-match-defense/` |
| 07 | 2048 | Classic clone | `games-next/07-2048/` |
| 08 | Stack Tower | Stack/Timberman clone | `games-next/08-stack-tower/` |
| 09 | Wordle | Classic clone | `games-next/09-wordle/` |
| 10 | Pipe Loop | Loop/Pipe-connect clone | `games-next/10-pipe-loop/` |
| 11 | Cell Arena | Agar.io/Slither.io bot clone | `games-next/11-cell-arena/` |

The original zero-dependency vanilla builds remain in `games/` as a **rollback baseline** and for the legacy static smoke test.

---

## Quick start

```bash
npm install
npm run dev          # Next.js hub + builds games first → http://localhost:3000
npm run build        # builds all 11 games into public/games/, then next build
npm test             # legacy smoke + typecheck + build + real-DOM smoke
```

Run a single game in isolation:

```bash
npm run dev --workspace=@webgames/game-2048
# → http://localhost:5173
```

---

## Architecture

```
apps/hub/                  Next.js App Router (hub, metadata, /games/[slug])
packages/engine/           fixed-step loop, input, audio, storage, particles,
                           spatial hash, canvas stage, math, tween
packages/ui/               Preact + htm HUD / overlay / toast kit + design tokens
games-next/<slug>/         Vite + TypeScript game (src/game.ts, src/main.ts)
scripts/build-games.mjs    builds every game → public/games/<slug>/
scripts/smoke-next.mjs     jsdom + canvas-stub runtime test for built games
scripts/split-repos.sh     monorepo → standalone per-game repos
```

### Why this stack

- **TypeScript** catches integration bugs across 11 games and the shared engine.
- **Fixed 120 Hz simulation** (240 Hz for Merge Breaker) makes physics frame-rate independent.
- **Preact + htm** gives component HUD/overlays at ~4 KB instead of a full React runtime in every game.
- **Next.js is only the shell** — routing, metadata and static islands. Game state never lives in React state; each game is an imperative canvas app in an iframe.
- **No image/audio assets** — every visual is canvas/CSS, every sound is synthesized with WebAudio.

### Engine highlights

| Module | Purpose |
|---|---|
| `loop.ts` | accumulator, interpolation alpha, tab auto-pause, spiral guard |
| `input.ts` | keyboard, pointer, touch virtual stick, swipe, action callbacks |
| `audio.ts` | gesture-unlocked WebAudio, tone/noise/chord, shared clock for rhythm games |
| `particles.ts` | pooled particles, zero allocation during play |
| `spatial.ts` | uniform-grid broad phase (used by Cell Arena pellets) |
| `canvas.ts` | DPR-aware stage, resize, client→world coordinates |
| `storage.ts` | safe localStorage JSON/number helpers |

---

## Deployment

### A. One repo, one Vercel project (recommended)

1. Import the repo at [vercel.com/new](https://vercel.com/new).
2. Framework preset: **Next.js** (or **Other** with build `npm run build`, output `.next`).
3. Deploy. Hub at `/`, games at `/games/<slug>/`.

`vercel.json` sets the build command, output directory and security headers. `npm run build` builds all games into `public/games/` before `next build`.

### B. One repo per game

```bash
GITHUB_USER=your-user SPLIT_DIR=../web-games-split ./scripts/split-repos.sh --push
```

Each output is a self-contained npm workspace (`packages/engine`, `packages/ui`, `game/`) with its own `vercel.json` (`npm run build` → `game/dist`). Import each repo into Vercel separately.

### C. Legacy static deploy

The `games/` folders are still plain `index.html` + `style.css` + `game.js` with their own `vercel.json`, so they can be deployed from any static host without a build.

---

## Testing

```bash
npm run typecheck                 # every workspace
npm run build:games               # all 11 Vite builds
node scripts/smoke-next.mjs       # jsdom boot + input for built games
node scripts/smoke-test.js        # legacy zero-build games
```

The jsdom harness stubs canvas 2D and WebAudio, boots the real bundles, runs animation frames, fires keyboard/pointer events and fails on uncaught errors. CI runs all of it plus structure checks.

---

## Migration status

| Phase | Scope | Status |
|---|---|---|
| 0 | TS + Vite + engine + Preact HUD pilot (2048, Merge Breaker) | ✅ |
| 1 | Port all 11 games | ✅ |
| 2 | Fixed timestep, pooling, spatial hash, juice | ✅ |
| 3 | Next.js hub, static islands, metadata, Vercel pipeline | ✅ |

See `MIGRATION.md` for the detailed phase log and rollback notes.

---

## Portal checklist (implemented)

- [x] Fast boot — 10–13 KB gzip per game, no external requests
- [x] Dual controls — keyboard/mouse + touch (stick, swipe, tap)
- [x] Audio unlock on first gesture, fully synthesized
- [x] One-click restart, no menu friction
- [x] Responsive DPR canvas, safe-area padding
- [x] localStorage best/stats with try/catch
- [x] No server, no pointer lock, no fullscreen requirement

## License

Apache-2.0 (see `LICENSE`). All code, art and audio are original.