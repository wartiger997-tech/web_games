# 03 · Flappy Paddle — PLAN

**Mashup:** Flappy Bird (one-button gravity) + Pong/Pinball (paddle walls, target bumpers).
**Fantasy:** "A vertical Flappy shaft where the walls are your paddles."

## Core loop (10 seconds)
1. Tap/click/space to flap against gravity.
2. The **left paddle follows your pointer Y**; the **right paddle is AI** with limited speed.
3. Every paddle bounce raises the multiplier (×1 → ×9) and adds `5 × mult` score.
4. Smash all glowing wall targets → the **EXIT gate** at the top unlocks.
5. Fly through the gate → next level (more spikes/targets, faster AI).
6. Spikes or falling out the bottom cost a life (3 total).

## Mechanics detail
- **Ball:** gravity 980 px/s², flap sets `vy = -365`, max fall 720, radius 9, speed capped at 780, min horizontal 150 so it never stalls.
- **Paddles:** 14×88 rounded bars at x=16 and x=W−30. Left follows pointer with lerp `dt·16`; right AI speed `250 + 12·level` px/s with a sine error so it is beatable.
- **Bounce:** offset from paddle centre adds `±2.4 × offset` to `vy` (pinball English), horizontal speed ×1.03 + 8.
- **Multiplier:** +1 per paddle hit, cap 9; reset to 1 on life loss.
- **Targets:** 3 + min(3, level) diamonds on alternating walls; collision radius 15; `50 × mult` points.
- **Gate:** locked until all targets are dead; opening it is a full-width 124 px door at top centre.
- **Spikes:** 2 + min(4, level) triangles, 34 px tall, placed with 90 px spacing from each other and 70 px from targets.
- **Lives:** 3 (max 5 on level clear). Brief 1.1 s invulnerability after a reset.
- **Scoring:** paddle 5×mult, target 50×mult, level clear 300.

## UI / UX
- HUD: level, score, multiplier (yellow), life pips.
- Toasts: "GATE OPEN", "SPIKED!", "FELL!", level clear.
- Floating `+points` / `×N` text, particles, screen shake, ball trail.
- Game-over panel with best score and one-click restart.
- Mobile: tap anywhere to flap; drag vertically to steer the left paddle.

## Difficulty curve
| Level | Spikes | Targets | AI paddle speed |
|---|---|---|---|
| 1 | 2 | 3 | 262 |
| 2 | 3 | 4 | 274 |
| 3 | 4 | 5 | 286 |
| 4+ | 5–6 | 6 | 298+ |

## Controls
| Action | Desktop | Touch |
|---|---|---|
| Flap | click / Space | tap |
| Left paddle | mouse Y / W S | drag Y |
| Restart | R / Enter / button | Play Again |

## Portal checklist
- [x] < 100 KB, no external assets
- [x] mouse/keyboard + touch
- [x] WebAudio unlock on first gesture
- [x] one-click restart
- [x] responsive DPR canvas
- [x] localStorage best score
- [x] no server / pointer lock

## Build / deploy
Static folder; monorepo Vercel root or standalone `vercel.json`.

## Possible extensions
- Moving gates, wind zones, paddle shrink timers.
- Daily seed + leaderboard.
- Two-player split shaft (shared keyboard).