# 06 · Match Defense — PLAN

**Mashup:** Tower Defense (lane, base, waves) + Match-3 (swap-to-fire board).
**Fantasy:** "Your tower battery is a match-3 board — every match is a salvo."

## Core loop (10 seconds)
1. Enemies march right → left along the lane toward your base.
2. The 6×6 board at the bottom is your tower grid. Click a tile, then an adjacent tile (or drag) to swap.
3. A run of 3+ matching colours fires **every tower in the run** at the enemy closest to the base.
4. Matched tiles vanish, gravity refills, cascades resolve with a rising combo multiplier.
5. Same-colour towers orthogonally adjacent to a match gain **+1 tier** (max T4), increasing damage.
6. Survive escalating waves; every 5th wave spawns a boss. Base HP 0 → game over.

## Mechanics detail
- **Board:** 6×6, 4 colours, no initial matches (generation rejects a colour that would complete a run of 3).
- **Swap validation:** if the swap creates no run, it swaps back with a shake + low buzz (no move penalty).
- **Match resolution:** runs are detected horizontally and vertically; a tile in two runs fires once with the longer run's bonus.
- **Damage:** `4 × tier × (1 + 0.4 × (runLength − 3))` per tower. T1 match-3 = 4 dmg; T4 match-5 = 4×4×1.8 = 28.8.
- **Upgrades:** after a match, each orthogonal neighbour with the same colour and tier < 4 gains +1 tier (white glow). This is the "upgrade adjacent turrets" twist.
- **Cascade:** 0.17 s between resolution steps; combo increments per cascade and multiplies score (`matched × 10 × combo`).
- **Enemies:** grunt HP `18 + 4·wave`, speed `22–34 + 1.6·wave`; boss HP `320 + 40·wave`, speed 16, 30 base damage. Spawn interval `max(0.42, 1.5 − 0.07·wave)`, cap 42 alive.
- **Projectiles:** speed 760 px/s, retarget the leftmost enemy if the target dies, 2.2 s lifetime.
- **Base:** 100 HP; grunt leak −8, boss leak −30. +15 HP and +4 shield are NOT present here (that's game 04) — instead score is the only meta.
- **Waves:** 18 s each; wave 5/10/15… boss.

## UI / UX
- HUD: wave, base HP bar, score, combo.
- Lane with dashed march line, glowing base that turns red at low HP.
- Enemies with eyes + HP bars, boss glow; projectile trails; damage floaters.
- Tile pop animation, white glow on upgrade, selection/hover outlines.
- Toasts for waves and boss kills; game-over panel with best score.
- Mobile: tap-tap or drag to swap; board scales to 94% width / 44% height.

## Difficulty curve
| Wave | Enemy HP | Spawn interval | Boss |
|---|---|---|---|
| 1 | 22 | 1.43 s | — |
| 3 | 30 | 1.29 s | — |
| 5 | 38 | 1.15 s | 520 HP |
| 8 | 50 | 0.94 s | — |
| 10 | 58 | 0.80 s | 720 HP |

## Controls
| Action | Desktop | Touch |
|---|---|---|
| Select / swap | click two adjacent tiles | tap-tap |
| Drag swap | drag | drag |
| Restart | R / button | Defend Again |

## Portal checklist
- [x] < 100 KB, no external assets
- [x] mouse + touch (pointer events)
- [x] WebAudio unlock on first gesture
- [x] one-click restart
- [x] responsive DPR canvas
- [x] localStorage best score
- [x] no server / pointer lock

## Build / deploy
Static folder; monorepo Vercel root or standalone `vercel.json`.

## Possible extensions
- Colour-specific tower abilities (slow, splash, chain lightning).
- Boss that scrambles the board.
- Hero unit + cooldown ability.
- Daily seed + leaderboard.