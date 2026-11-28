# 07 · 2048 — PLAN

**Clone:** 2048 (Gabriele Cirulli) — pure grid math, no physics, no assets.

## Core loop
1. Swipe / arrow keys slide all tiles in one direction.
2. Equal neighbours merge into one doubled tile; score increases by the new value.
3. A random 2 (90%) or 4 (10%) spawns after every valid move.
4. Reach 2048 → win overlay with **Keep Playing**; no moves left → game over.
5. Best score persists in `localStorage`.

## Mechanics detail
- **Board:** 4×4 array of tile objects `{v, x, y, rx, ry, pop}`; `rx/ry` are render coordinates lerped 24%/frame toward `x/y` for sliding.
- **Move:** lines are built from the edge being moved toward; tiles are compressed, paired once (no double-merge in one move), then written back. Merged tiles spawn at the target with `rx/ry` at the source so they slide in.
- **Spawn:** 90% 2, 10% 4, uniform empty cell.
- **Game over:** no empty cells and no orthogonally equal pair.
- **Win:** any tile ≥ 2048, once per run; `keepPlaying` resumes.
- **Colours:** 2–2048 mapped to a cool→warm ramp; 1024+ glow.
- **Persistence:** `2048-best` in `localStorage` (try/catch).

## UI / UX
- HUD: score + best, New Game button.
- Rounded tiles, pop animation, glow on high tiles, responsive square board (`min(W−32, H−170)`).
- Menu / win / game-over overlays, one-click restart.
- Keyboard arrows/WASD, swipe on touch, `R` restart.

## Portal checklist
- [x] < 100 KB, no external assets
- [x] keyboard + touch
- [x] no audio required (no autoplay issues)
- [x] instant restart
- [x] responsive DPR canvas
- [x] localStorage best
- [x] no server

## Build / deploy
Static folder; monorepo Vercel root or standalone `vercel.json`.

## Possible extensions
- Undo (single step), 3×3/5×5 modes, daily seeded board, dark/light themes.