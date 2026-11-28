# Migration Log — final Next.js-only architecture

## What was removed

- Legacy vanilla `games/*/index.html` + `style.css` + `game.js`.
- Per-game Vite configs, `index.html` entry points and `dist/` output.
- `scripts/build-games.mjs`, legacy `scripts/smoke-test.js`, `scripts/split-repos.sh`.
- Root static hub `index.html`.
- The iframe/static-island approach.

## Final structure

```
apps/hub/app/...                 Next.js App Router
apps/hub/components/GamePlayer   client-only canvas + engine + Preact HUD
apps/hub/games/<slug>/game.ts    all 11 games (TypeScript)
packages/engine                  shared engine
packages/ui                      Preact HUD kit
scripts/smoke-next.ts            jsdom runtime test
```

## How games run

1. Next.js prerenders `/games/<slug>` with `generateStaticParams`.
2. `GamePlayer` mounts a canvas and a Preact UI root.
3. The matching game module is dynamically imported (one chunk per game).
4. A fixed-step loop drives `update`/`draw`; React never owns game state.
5. Cleanup destroys the loop, input, UI and game on unmount.

## Fixes made during migration

- Removed `.js` extensions from shared-package imports (Turbopack cannot resolve them in TS source).
- Moved `theme.css` import to the Next root layout.
- Added `transpilePackages: ['@webgames/engine', '@webgames/ui']`.
- Replaced iframe embedding with a real client component.
- Removed all static/Vite artifacts and legacy tests.

## Verification

- `npm run typecheck` — engine, UI, hub, 11 games.
- `npm test` — jsdom boot + input for all 11 games.
- `npm run build` — Next.js production build, 14 static routes.

## Vercel

`vercel.json` is set to the Next.js framework with `npm install` / `npm run build` / `.next`. Import the repo and deploy with no extra configuration.