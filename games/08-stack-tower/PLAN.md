# 08 · Stack Tower — PLAN

**Clone:** Stack / Timberman — single-button timing, procedural colour shifts, escalating speed.

## Core loop
1. A block slides horizontally above the tower.
2. Tap / click / Space drops it.
3. Only the **overlap** with the block below survives; the overhang is sliced off.
4. Land within 4 px of the block below → **PERFECT**: full width kept, combo +1, bonus points.
5. Miss completely → the block falls, run over.
6. Speed rises every block; best height persists.

## Mechanics detail
- **World:** block height 30 px, ground at `H − 74`; camera scrolls up (`lerp dt·6`) once the tower passes 40% of the screen.
- **Moving block:** speed `min(560, 175 + 7·blocks)`, bounces off both walls, direction randomised per spawn.
- **Overlap:** `left = max(mx, px)`, `right = min(mx+mw, px+pw)`, width `right − left`; ≤ 0 triggers a falling animation (gravity 1400) then game over.
- **Perfect:** `|mx − px| ≤ 4` → snap to the previous x/width, `score += 2 + combo`, golden flash + particles.
- **Scoring:** +1 per placed block, perfect bonus `2 + combo`. Height = blocks placed.
- **Colours:** hue `(i·9 + 190) % 360` — a smooth procedural ramp, no assets.
- **Persistence:** `stack-tower-best` in `localStorage`.

## UI / UX
- HUD: height, best, perfect combo.
- Dashed drop guide, glowing moving block, top-face highlight for a 2.5D look.
- Particles, screen shake on a miss, gold screen flash on perfect.
- Menu / game-over overlays with one-click restart.
- Mobile: tap anywhere.

## Difficulty curve
| Blocks | Speed px/s |
|---|---|
| 0 | 175 |
| 10 | 245 |
| 25 | 350 |
| 50 | 525 |
| 55+ | 560 (cap) |

## Controls
| Action | Desktop | Touch |
|---|---|---|
| Drop | Space / click | tap |
| Restart | R / Enter / button | Build Again |

## Portal checklist
- [x] < 100 KB, no external assets
- [x] mouse/keyboard + touch
- [x] WebAudio unlock on first gesture
- [x] one-click restart
- [x] responsive DPR canvas
- [x] localStorage best
- [x] no server / pointer lock

## Build / deploy
Static folder; monorepo Vercel root or standalone `vercel.json`.

## Possible extensions
- Moving background parallax, wind, shrinking blocks, two-colour split blocks.
- Daily seed + leaderboard.