# 04 · Dungeon Sweeper — PLAN

**Mashup:** Minesweeper (grid deduction, numbers) + Roguelike dungeon crawler (floors, loot, boss).
**Fantasy:** "Minesweeper, but the numbers are monsters and your sword is the flag."

## Core loop (10 seconds)
1. Click/tap a hidden tile to reveal it.
2. A revealed number = **total enemy attack power in the 8 surrounding tiles** (including still-hidden ones).
3. Revealing an enemy tile triggers an encounter: `raw = max(0, power·4 − ATK)`, then SHIELD absorbs what it can, the rest hits HP.
4. Safe (0-power) tiles may contain loot: **A** = ATK +2, **S** = SHIELD +8, **H** = HP +22, **G** = +25 gold.
5. At 50% revealed, the exit door appears. Reach it to descend. Floor 5 has a boss (☠, power 6) sealing the exit.
6. Clear 5 floors → victory. HP 0 → run over.

## Mechanics detail
- **Grid:** 9×9 = 81 tiles. Tile size `min((W−28)/9, (H−150)/9)`, min 24 px, centred at 55% height.
- **Generation:** each tile gets power 1–3 with probability `0.13 + 0.012·floor` (plus smaller tails for 2 and 3). Exit is a random corner with power 0. Loot 13% on safe tiles.
- **Flood fill:** standard Minesweeper — 0-power tiles auto-reveal neighbours, stopping at numbered tiles. Encounters only happen on manual reveals, so the number is information, not a trap.
- **Encounter math:** ATK is flat mitigation per fight, SHIELD is a depleting pool. Boss = power 6 → 24 raw.
- **Exit:** revealed at 50% tiles; locked on floor 5 until the boss tile is revealed. Clicking the door descends, heals 15 HP and grants 4 shield.
- **Death/victory:** HP ≤ 0 → game over; floor 5 exit → victory. Best gold/score in `localStorage`.
- **Scoring:** gold from tiles/loot/boss (100) + 500 clear bonus.

## UI / UX
- HUD: floor, HP bar, ATK/SHIELD/GOLD, tiles remaining.
- Colour-coded numbers (1 blue → 6 purple), skull on hidden boss, glowing door (red locked / green open).
- Hover highlight, keyboard cursor (dashed), reveal pop animation, particles, floating combat text, screen shake.
- Toasts for exit reveal, boss slain, floor transitions.
- Game-over / victory panel with one-click restart.
- Mobile: tap tiles; the layout scales to portrait.

## Difficulty curve
| Floor | Enemy density | Notes |
|---|---|---|
| 1 | 13% | learn numbers + loot |
| 2 | 14.2% | more 2s |
| 3 | 15.4% | shield economy matters |
| 4 | 16.6% | route planning |
| 5 | 17.8% + boss | boss power 6 seals exit |

## Controls
| Action | Desktop | Touch |
|---|---|---|
| Reveal | click | tap |
| Cursor | arrows | — |
| Reveal at cursor | Enter / Space | — |
| Restart | R / button | Play Again |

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
- Weapon durability, curses, shrines, random events between floors.
- Seeded daily dungeon + leaderboard.
- Fog-of-war reveal radius around the player token.