# 05 · Beat Snake — PLAN

**Mashup:** Snake (grid growth) + Rhythm / beat-matcher (movement locked to music).
**Fantasy:** "Snake as a rhythm game — every tile is a beat."

## Core loop (10 seconds)
1. The snake advances **exactly one tile per beat** (starts at 115 BPM).
2. Steer with WASD/arrows/swipe; inputs are queued (max 2) and applied on the next beat.
3. Eat glowing orbs to grow and score. Every 4 orbs the interval shrinks 6% (min 0.26 s); every 5 orbs a new hazard spawns.
4. Press **Space / DASH on the downbeat** (every 4th beat, shown by the yellow dot) to become a slicing invincible snake for ~1 beat.
5. Dashing through a red hazard destroys it (`+50`). Touching one off-beat ends the run.
6. Wall or self collision ends the run.

## Mechanics detail
- **Grid:** 20×20, cell `min((W−26)/20, (H−150)/20)`, min 10 px.
- **Clock:** WebAudio `currentTime` is the master clock (falls back to `performance.now()`), so audio and movement share one timeline. A `while` loop with a 4-step guard prevents spiral-of-death after tab switches.
- **Beat dots:** 4 dots; the active one lights, the downbeat is yellow. The arena border glows yellow during the dash window.
- **Dash window:** `beatIndex % 4 === 0`, or the last 0.2 s before a downbeat (early press forgiveness). Cooldown 8 beats; duration `1.15 × interval`.
- **Hazards:** start with 2, max 8. They move one tile every 2 beats in a random direction if unblocked. Spiky rotating squares.
- **Self-collision:** tail cell is ignored when not growing (standard snake rule).
- **Scoring:** `10 × multiplier` per orb, multiplier `1 + floor(foods/5)`, +50 per sliced hazard.
- **Audio:** synthesized kick (150→45 Hz sine), hi-hat (7 kHz square, 20 ms), bass line `[55, 55, 65.4, 49]` Hz, plus pickup/dash/death SFX. No audio files.
- **Persistence:** best score in `localStorage`.

## UI / UX
- HUD: score, multiplier + BPM, 4 beat dots, dash cooldown bar.
- Yellow border flash when a dash is available; "DASH!" toast.
- Floating score text, particles, screen shake on death.
- Game-over panel names the collision reason and shows best.
- Mobile: swipe to steer, tap or DASH button to dash.

## Difficulty curve
| Foods | BPM | Hazards |
|---|---|---|
| 0 | 115 | 2 |
| 4 | 122 | 2 |
| 8 | 129 | 3 |
| 12 | 137 | 3 |
| 16+ | 145 → 230 cap | 4 → 8 |

## Controls
| Action | Desktop | Touch |
|---|---|---|
| Steer | WASD / arrows | swipe |
| Dash | Space | tap / DASH |
| Restart | R / Enter / button | Play Again |

## Portal checklist
- [x] < 100 KB, no external assets
- [x] mouse/keyboard + touch
- [x] WebAudio unlock on first gesture, fully synthesized
- [x] one-click restart
- [x] responsive DPR canvas
- [x] localStorage best score
- [x] no server / pointer lock

## Build / deploy
Static folder; monorepo Vercel root or standalone `vercel.json`.

## Possible extensions
- Charted levels with note patterns, hold notes, double-time sections.
- Accuracy scoring (early/late dash windows).
- Daily seed + leaderboard.