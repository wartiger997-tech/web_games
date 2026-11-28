# 11 · Cell Arena — PLAN

**Clone:** Agar.io / Slither.io single-player bot arena — no server, no multiplayer costs.

## Core loop
1. Move toward the pointer (mouse) or drag (touch).
2. Eat glowing pellets (+1 mass) and any cell at least 15% smaller than you.
3. Flee anything 15%+ bigger — contact means game over.
4. Bots also eat pellets and each other, so the arena evolves.
5. Climb the live top-5 leaderboard; peak mass is your score.

## Mechanics detail
- **World:** 2600×2600 with a red boundary; 460 pellets; 18 named bots.
- **Radius:** `sqrt(mass) · 4` (mass 20 → 18 px, mass 200 → 57 px).
- **Speed:** `max(82, 250 · (20/mass)^0.22)` — bigger cells are slower.
- **Eat rule:** `mass > other.mass · 1.15` and `dist < r_big − r_small·0.4`.
- **Bot AI:** re-thinks every 0.3–0.7 s. Priority: flee the nearest bigger cell within 360 px → chase the nearest smaller cell within 420 px → nearest pellet within 600 px → random wander. Bots respawn at 14–70 mass when eaten.
- **Camera:** lerps to the player (`dt·8`); zoom `clamp(1.05·(20/mass)^0.18, 0.42, 1.15)` lerped at `dt·4`.
- **Leaderboard:** top 5 by mass, drawn on canvas; player highlighted.
- **Persistence:** peak mass in `localStorage` (`cell-arena-best`).
- **Audio:** synthesized eat/death blips, unlocked on first gesture.

## UI / UX
- HUD: current mass, best.
- Dark grid with world border, glowing cells, shine + name + mass labels, particle bursts.
- Leaderboard panel, vignette, screen shake on death.
- Menu / game-over overlays with one-click restart.
- Mobile: drag anywhere to steer; no virtual joystick needed.

## Difficulty curve
| Player mass | Speed | Zoom |
|---|---|---|
| 20 | 250 | 1.05 |
| 60 | 194 | 0.82 |
| 150 | 156 | 0.68 |
| 400 | 124 | 0.55 |
| 1000 | 99 | 0.45 |

Bots start 14–90 mass, so early game has both prey and predators.

## Controls
| Action | Desktop | Touch |
|---|---|---|
| Move | mouse | drag |
| Restart | R / button | Play Again |

## Portal checklist
- [x] < 100 KB, no external assets
- [x] mouse + touch
- [x] WebAudio unlock on first gesture
- [x] one-click restart
- [x] responsive DPR canvas
- [x] localStorage best
- [x] no server / no real multiplayer

## Build / deploy
Static folder; monorepo Vercel root or standalone `vercel.json`.

## Possible extensions
- Split/eject mechanics, viruses, speed boosts, daily arena seed.
- WebSocket multiplayer (out of scope for static hosting).