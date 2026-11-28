# Web Games Arcade

Eleven complete, dependency-free HTML5 games in one static monorepo.

| # | Game | Mashup / Clone | Folder |
|---|------|----------------|--------|
| 01 | Tetromino Survivors | Vampire Survivors + Tetris | `games/01-tetromino-survivors/` |
| 02 | Merge Breaker | Suika + Brick Breaker | `games/02-merge-breaker/` |
| 03 | Flappy Paddle | Flappy Bird + Pong/Pinball | `games/03-flappy-paddle/` |
| 04 | Dungeon Sweeper | Minesweeper + Roguelike | `games/04-dungeon-sweeper/` |
| 05 | Beat Snake | Snake + Rhythm | `games/05-beat-snake/` |
| 06 | Match Defense | Tower Defense + Match-3 | `games/06-match-defense/` |
| 07 | 2048 | Classic clone | `games/07-2048/` |
| 08 | Stack Tower | Stack/Timberman clone | `games/08-stack-tower/` |
| 09 | Wordle | Classic clone | `games/09-wordle/` |
| 10 | Pipe Loop | Loop/Pipe-connect clone | `games/10-pipe-loop/` |
| 11 | Cell Arena | Agar.io/Slither.io bot clone | `games/11-cell-arena/` |

Every game has its own `PLAN.md` (mechanics, UI, level curve, controls, portal checklist) and is **fully self-contained**: `index.html` + `style.css` + `game.js`. No bundler, no npm install, no external assets. Total repo weight is well under the 20 MB portal budget.

---

## Run locally

```bash
# any static server works
python3 -m http.server 8080
# open http://localhost:8080/games/01-tetromino-survivors/
```

Opening `index.html` via `file://` mostly works, but a server is recommended (audio unlock and some browsers restrict modules — we use none, so it is fine either way).

---

## Deployment: one repo or many?

Both are supported. Pick one:

### Option A — one repo, one Vercel project (recommended to start)

1. Push this repo to GitHub.
2. Import it at [vercel.com/new](https://vercel.com/new).
3. Framework preset: **Other**. Build command: **none**. Output directory: **`.`** (root).
4. Deploy. The hub is `/`, every game is `/games/<slug>/`.

`vercel.json` at the root enables clean URLs and security headers. No rewrite rules are needed because every game is a real folder with `index.html`.

### Option B — one repo per game, one Vercel project per game

Each `games/<slug>/` folder is a complete site. To split:

```bash
# dry run (default): prints what would happen
./scripts/split-repos.sh

# actually create local split repos under ../web-games-split
SPLIT_DIR=../web-games-split ./scripts/split-repos.sh --push
# optional: push each to its own GitHub repo
GITHUB_USER=your-user ./scripts/split-repos.sh --push
```

Then in Vercel: **Add New → Project → Import Git Repository** for each split repo. Framework **Other**, build **none**, output `.`. Each gets its own domain, e.g. `merge-breaker.vercel.app`.

For per-game standalone deploys, every game folder also contains a minimal `vercel.json`, so you can drag-and-drop or `vercel deploy --prod` from inside the folder.

### Option C — subpaths on one domain

Already works: `your-domain.vercel.app/games/09-wordle/`. If you want clean `/wordle` paths, add rewrites to `vercel.json`:

```json
{ "rewrites": [
  { "source": "/wordle", "destination": "/games/09-wordle/index.html" }
] }
```

---

## Portal publishing checklist (implemented in every game)

- [x] **Fast boot** — no external requests, no images/fonts; first playable frame < 1 s, bundle < 100 KB per game.
- [x] **Dual controls** — keyboard/mouse and touch (virtual joystick / swipe / tap) everywhere.
- [x] **Audio unlock** — WebAudio context is created/resumed on the first pointer/key event; all SFX are synthesized (no audio files).
- [x] **Instant restart** — one click/tap or `R` restarts from the game-over screen, no menus.
- [x] **Responsive canvas** — devicePixelRatio-aware, letterboxed to the viewport, safe on mobile portrait/landscape.
- [x] **Local persistence** — best score / stats in `localStorage` with try/catch (private mode safe).
- [x] **No pointer lock, no fullscreen requirement, no server** — portal-friendly.

Suggested portal order: **itch.io** (instant) → **Newgrounds** (community) → **CrazyGames** (QA + Basic Launch) → **Poki** (exclusivity decision) → **GameDistribution/GamePix** (syndication).

---

## Structure

```
index.html               hub / arcade
vercel.json              clean URLs + headers
package.json             scripts (start / test / split)
games/<slug>/
  index.html             canvas + HUD + overlays
  style.css              responsive shell
  game.js                all mechanics (IIFE, no globals)
  PLAN.md                design + level curve + QA checklist
  vercel.json            standalone deploy config
scripts/split-repos.sh   monorepo → per-game repos
scripts/smoke-test.js    headless DOM/canvas runtime test
.github/workflows/ci.yml syntax + smoke + structure checks
```

## Testing

```bash
npm test          # headless smoke test: boots all 11 games, runs frames,
                  # fires keyboard/pointer events, fails on runtime errors
node --check games/07-2048/game.js   # per-file syntax check
```

The smoke test stubs the DOM and canvas, so it catches missing element IDs,
null references, bad property access and per-frame exceptions without a browser.

## License

Apache-2.0 (see `LICENSE`). Game names are used descriptively; all code and art are original.