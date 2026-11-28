# 01 · Tetromino Survivors — PLAN

**Mashup:** Vampire Survivors (auto-shooting wave survival) + Tetris (tetromino inventory packing).
**Fantasy:** "Every enemy you kill becomes a weapon you have to Tetris into your backpack."

## Core loop (10 seconds)
1. Move with WASD/stick — auto-fire targets the nearest enemy, no aiming.
2. Enemies die and drop glowing tetromino pickups; walk over them to collect.
3. Press `E` / 🎒 → time slows to 12% and the backpack opens.
4. Select a queued piece, press `R` to rotate, click a grid cell to pack it.
5. Orthogonally adjacent pieces of the same type **merge**: both tiers +1 (max 5), score bonus.
6. Close the bag, survive the next wave. Every 5th wave is a boss.

## Mechanics detail
- **Arena:** full-viewport, camera fixed, grid backdrop. Player is a 14 px circle.
- **Auto-fire:** nearest-target, `stats.rate` seconds, bullet speed 540 px/s.
- **Stats derived from the grid** (`computeStats`):
  - `R` Overcharge → +2.2 damage per tier
  - `B` Rapid Fire → fire-rate divisor `1 + 0.07·tiers`
  - `G` Vitality → +9 max HP and 0.35 HP/s regen per tier
  - `Y` Multishot → +1 projectile per 3 tiers (spread 0.16 rad)
  - `P` Pierce → +1 pierce per 2 tiers (cap 4)
  - Bullet colour = dominant type in the bag.
- **Grid:** 6×4 = 24 cells. Queue holds 3 pieces; a 4th pickup converts to +15 score.
- **Merge rule:** after placement, every orthogonal neighbour of the same type increments both tiers and emits particles. No chain reaction (keeps it readable).
- **Waves:** wave 1 = 8 enemies; each wave adds 3; spawn interval shrinks from 0.95 s toward 0.22 s. Enemy HP `18 + 5·wave`, speed `38–62 + 2.2·wave`.
- **Boss:** every 5th wave, 34 px, `260 + 45·wave` HP, 22 contact damage, drops a piece and heals 25 on death.
- **Economy:** kill = 10 pts (boss 250), wave clear = 50, merge = 25 per merge, full-bag pickup = 15.
- **Fail state:** HP ≤ 0 → run over, best score in `localStorage`.

## UI / UX
- HUD: HP bar, wave, score, bag button with total piece count.
- Toasts for pickups, merges, wave clears.
- Game-over panel: wave, score, best, one-click **Play Again** (also `R` / `Enter`).
- Menu panel doubles as the control legend.
- Mobile: left-half drag = virtual stick (appears where you touch), 🎒 button = bag. Bag interactions are tap-based.

## Level / difficulty curve
| Wave | Enemies | New threat |
|---|---|---|
| 1–2 | 8–11 | slow swarm, first drops |
| 3–4 | 14–17 | faster spawns, first merges matter |
| 5 | 20 + boss | boss + minions |
| 6+ | +3/wave | HP/speed scaling, bag pressure |

## Controls
| Action | Desktop | Touch |
|---|---|---|
| Move | WASD / arrows | left-half drag stick |
| Backpack | `E` or 🎒 | 🎒 button |
| Rotate piece | `R` | select piece, tap ⟳ (rotate button in bag header — desktop `R`) |
| Place | click grid cell | tap grid cell |
| Restart | `R` / `Enter` / button | Play Again |

## Portal checklist
- [x] < 100 KB, no external requests, first frame < 1 s
- [x] mouse/keyboard + touch
- [x] WebAudio unlocked on first gesture (SFX synthesized)
- [x] one-click restart, no menu friction
- [x] responsive DPR canvas, safe-area padding
- [x] localStorage best score, try/catch
- [x] no server, no pointer lock

## Build / deploy
- Static: `games/01-tetromino-survivors/` (index.html + style.css + game.js).
- Monorepo: Vercel root, no build command.
- Standalone: folder has its own `vercel.json`; import as its own project.

## Possible extensions (post-launch)
- Curved tetromino shapes, bomb pieces, "lock delay" like real Tetris.
- Boss modifiers that scramble the bag.
- Daily seed + leaderboard via a tiny edge function.