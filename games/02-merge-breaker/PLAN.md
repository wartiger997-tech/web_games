# 02 · Merge Breaker — PLAN

**Mashup:** Suika Game (merge equal tiers) + Brick Breaker / Arkanoid (paddle + ball).
**Fantasy:** "The bricks fight back — they bounce, fuse and explode."

## Core loop (10 seconds)
1. Move the paddle with mouse / drag / arrow keys.
2. Click or tap to launch the ball.
3. The ball knocks numbered blocks around; equal numbers that touch **merge into double**.
4. Chain merges build toward **2048**, which detonates and clears every block in a 120 px radius (512+ blocks chain-react).
5. Clear the board → next level, +1 life (max 5), +500 score.
6. Lose the ball 3 times → game over.

## Mechanics detail
- **Blocks never take damage.** Collision only transfers momentum (`b.vx -= nx*26`), so the board evolves through motion and merging.
- **Merge:** same value, both `lock <= 0`, distance < 0.92·(r₁+r₂) → new block at midpoint, value ×2, averaged velocity, upward pop, 0.14 s merge lock (prevents double-merge jitter).
- **Radius:** `17 + log2(value)·1.7` → 2 = 18.7 px, 2048 = 35.7 px.
- **Detonation:** at 2048, destroy blocks within `120 + r`; destroyed blocks ≥512 enqueue their own explosion (chain reaction). +2048 score plus the value of every cleared block.
- **Ball:** speed 400 + 12/level (cap 760), 3 substeps per frame for stable collisions, 10-point trail.
- **Paddle:** width `clamp(W·0.18, 84, 130)`, English based on hit offset (±1.05 rad), speed +2% per hit.
- **Gravity:** 95 px/s² on blocks, floor at 74% of viewport height, restitution 0.42 — the pile slowly sinks, creating pressure without ending the run.
- **Lives:** 3 (max 5). Ball lost below the screen → reset on paddle.
- **Scoring:** merge = new value, detonation = 2048 + cleared values, level clear = 500.

## UI / UX
- HUD: level, score, 3 heart pips.
- Toast for level clear / detonation / ball lost.
- Aim guide (dashed) while the ball is stuck; "CLICK / TAP TO LAUNCH" prompt.
- Game-over panel with level, score, best (localStorage) and one-click restart.
- Mobile: drag anywhere to move the paddle, tap to launch.

## Difficulty curve
| Level | Rows | Value pool | Ball speed |
|---|---|---|---|
| 1 | 3 | 2,4,8 | 412 |
| 2 | 4 | 2,4,8 | 424 |
| 3–5 | 4–5 | 2,4,8,16 | 436–460 |
| 6+ | 6 | 4,8,16,32 | 472+ |

## Controls
| Action | Desktop | Touch |
|---|---|---|
| Paddle | mouse / ← → / A D | drag |
| Launch | click / Space | tap |
| Restart | R / Enter / button | Play Again |

## Portal checklist
- [x] < 100 KB, no external assets, instant boot
- [x] mouse + keyboard + touch
- [x] WebAudio unlock on first gesture, synthesized SFX
- [x] one-click restart
- [x] responsive DPR canvas
- [x] localStorage best score
- [x] no server / pointer lock

## Build / deploy
Static folder `games/02-merge-breaker/`; monorepo Vercel root or standalone via its own `vercel.json`.

## Possible extensions
- Bomb blocks, wildcard blocks, moving paddle zones.
- Boss blocks with HP that only merge at 1 HP.
- Daily seeded board + global leaderboard (edge function).