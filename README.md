# Arcade Eleven

Eleven complete HTML5 games — six two-mechanic mashups and five classic clones — built as a **single Next.js application**. No iframe, no static HTML game shells, no Vite build step: every game is a TypeScript module mounted directly into a Next.js client component.

| # | Game | Mashup / Clone | Route |
|---|------|----------------|-------|
| 01 | Tetromino Survivors | Vampire Survivors + Tetris | `/games/01-tetromino-survivors` |
| 02 | Merge Breaker | Suika + Brick Breaker | `/games/02-merge-breaker` |
| 03 | Flappy Paddle | Flappy Bird + Pong/Pinball | `/games/03-flappy-paddle` |
| 04 | Dungeon Sweeper | Minesweeper + Roguelike | `/games/04-dungeon-sweeper` |
| 05 | Beat Snake | Snake + Rhythm | `/games/05-beat-snake` |
| 06 | Match Defense | Tower Defense + Match-3 | `/games/06-match-defense` |
| 07 | 2048 | Classic clone | `/games/07-2048` |
| 08 | Stack Tower | Stack/Timberman clone | `/games/08-stack-tower` |
| 09 | Wordle | Classic clone | `/games/09-wordle` |
| 10 | Pipe Loop | Loop/Pipe-connect clone | `/games/10-pipe-loop` |
| 11 | Cell Arena | Agar.io/Slither.io bot clone | `/games/11-cell-arena` |

---

## Quick start

```bash
npm install
npm run dev      # http://localhost:3000
npm run build    # next build (Vercel production build)
npm test         # typecheck + jsdom runtime smoke test
```

Vercel settings are already in `vercel.json`:

- Framework: **Next.js**
- Install: `npm install`
- Build: `npm run build`
- Output: `.next`

Import the GitHub repo at [vercel.com/new](https://vercel.com/new) and deploy — no environment variables or build tweaks required.

---

## Architecture

```
apps/hub/
  app/
    layout.tsx                 metadata + global CSS + UI theme
    page.tsx                   arcade hub (server component)
    games/[slug]/page.tsx      static params for all 11 games
  components/GamePlayer.tsx    "use client" — mounts canvas + engine + Preact HUD
  games/<slug>/game.ts         the actual game (TypeScript, imperative canvas)
  lib/games.ts                 metadata
  lib/loaders.ts               dynamic import registry (code-splits each game)
packages/engine/               fixed-step loop, input, audio, storage, particles,
                               spatial hash, canvas stage, math, tween
packages/ui/                   Preact + htm HUD / overlay / toast + design tokens
scripts/smoke-next.ts          jsdom runtime test for all 11 games
```

### How a game is mounted

`GamePlayer` is a client component. On mount it:

1. Creates a DPR-aware canvas stage and input manager.
2. Creates the gesture-unlocked `AudioKit` and Preact UI root.
3. Dynamically imports only that game's module.
4. Starts a fixed-timestep loop (120 Hz; 240 Hz for Merge Breaker).
5. Cleans everything up on unmount (StrictMode safe).

Game state never lives in React state, so there are no re-render storms or input-lag issues.

### Engine highlights

| Module | Purpose |
|---|---|
| `loop.ts` | accumulator, interpolation alpha, tab auto-pause, spiral guard |
| `input.ts` | keyboard, pointer, touch virtual stick, swipe, action callbacks |
| `audio.ts` | WebAudio unlock, tone/noise/chord, shared clock for rhythm games |
| `particles.ts` | pooled particles, zero allocation during play |
| `spatial.ts` | uniform-grid broad phase (Cell Arena pellets) |
| `canvas.ts` | DPR-aware stage, resize, client→world coordinates |
| `storage.ts` | safe localStorage helpers |

---

## Progression

Every game has a persistent **core-upgrade tree** stored in `localStorage`:

- Earn **cores** at the end of a run (score / floor / wave dependent).
- Open **⚙ Upgrades** from the HUD or any menu / game-over panel.
- Each game has 2–3 upgrades that change its core mechanic (extra life, wider paddle, +ATK, extra Wordle guess, starting mass, etc.).
- Upgrades are permanent per browser and apply immediately on the next run.

The shared implementation lives in `packages/ui/src/progression.ts` and injects the upgrade button/panel into every game automatically.

## Testing

```bash
npm run typecheck   # engine, UI, hub, all 11 games
npm test            # typecheck + jsdom boot/input test for all 11 games
npm run build       # production Next.js build
```

The smoke test uses jsdom with canvas/WebAudio stubs, mounts each game module, runs fixed updates, fires keyboard/pointer events and fails on uncaught errors.

---

## Portal checklist

- [x] Fast boot — no external assets, game code code-split per route
- [x] Dual controls — keyboard/mouse + touch (stick, swipe, tap)
- [x] Audio unlock on first gesture, fully synthesized
- [x] One-click restart, no menu friction
- [x] Responsive DPR canvas, safe-area padding
- [x] localStorage best/stats with try/catch
- [x] No server APIs, no pointer lock, no fullscreen requirement

## License

Apache-2.0 (see `LICENSE`). All code, art and audio are original.