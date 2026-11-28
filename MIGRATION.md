# Migration Log — vanilla → TypeScript / Vite / Preact / Next.js

## Decisions

- **Next.js is the shell, not the engine.** Games stay imperative canvas apps; React/Preact only renders HUD, overlays and menus.
- **Preact + htm** for the game UI kit (~4 KB) instead of React in every bundle.
- **Vite** per game, output static `dist/` (standalone) or `public/games/<slug>/` (hub).
- **Legacy `games/` kept** as a rollback baseline and for the zero-build smoke test.

## Phase 0 — pilot

- `packages/engine`: fixed-step loop, DPR canvas stage, input (keyboard/pointer/virtual stick), WebAudio kit, storage, pooled particles, spatial hash, math/tween.
- `packages/ui`: Preact HUD/overlay/toast with CSS design tokens.
- Ports: **2048**, **Merge Breaker**.
- Result: 10.5 / 12.0 KB gzip, typecheck + build green.

## Phase 1 — all games

Ported: Tetromino Survivors, Flappy Paddle, Dungeon Sweeper, Beat Snake, Match Defense, Stack Tower, Wordle, Pipe Loop, Cell Arena.

- Every game now receives a fixed `dt` from the engine loop.
- HUD/overlay/toast all go through `@webgames/ui`.
- Audio is gesture-unlocked and synthesized.
- Wordle uses a canvas board/keyboard (Preact still owns HUD/overlays).
- Result: 11/11 typecheck, 11/11 Vite builds, 11/11 jsdom smoke tests.

## Phase 2 — physics & feel

- Fixed 120 Hz simulation (240 Hz for Merge Breaker).
- Object pooling for particles.
- Spatial hash broad phase for Cell Arena pellets.
- Frame-rate-independent camera/lerp using `1 - exp(-λ·dt)`.
- Bug fixes found during review: Flappy side walls, Dungeon boss placement, 2048 merge indexing, menu-time board initialization.

## Phase 3 — Next.js hub

- `apps/hub` App Router: server-rendered hub, `generateStaticParams` for all 11 games, per-game metadata.
- Games served as static islands via `/games/<slug>/index.html` in a full-height iframe.
- `scripts/build-games.mjs` builds all games with `GAME_BASE=/games/<slug>/`.
- `vercel.json`: `npm run build` → `.next`.
- `next build` prerenders 14 routes (hub + 11 games + not-found).

## Rollback

The legacy static games in `games/` are untouched and still pass `node scripts/smoke-test.js`. Reverting deployment is a matter of pointing Vercel at the repo root with no build command (legacy `vercel.json` is in git history) or deploying any `games/<slug>/` folder directly.

## Known limitations

- No visual browser playtest was possible in this environment; verification is typecheck + build + jsdom runtime smoke.
- The Next.js hub embeds games in an iframe for isolation; if you need same-origin canvas embedding, replace `GameFrame` with a client component that mounts the game bundle into a div.
- Split-repo script produces standalone workspaces but does not run `npm install`/build in CI; run it locally before pushing.