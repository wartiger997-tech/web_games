# 10 · Pipe Loop — PLAN

**Clone:** Loop / Pipe-connect — rotate tiles to complete a circuit, procedural always-solvable levels.

## Core loop
1. A green generator (left) and yellow bulb (right) sit on a 7×7 grid of pipe tiles.
2. Click/tap a tile to rotate it 90° clockwise.
3. Connected tiles glow cyan; the goal is a continuous reciprocal pipe path from source to sink.
4. Solve → moves + time recorded, best moves per level saved, **Next Level**.
5. `R` restarts the current level.

## Mechanics detail
- **Generation:** iterative recursive-backtracker (depth-first) carves a **spanning tree** over all 49 cells, so every cell is reachable and a source→sink path always exists. Source gets a west stub, sink an east stub.
- **Solvability:** tiles are then randomly rotated 0–3 times. Because a rotation is reversible, the original tree is always a valid solution. The generator re-rolls if the scrambled board is already solved.
- **Connectivity:** BFS from the source following reciprocal bits (`conn[i] & dir` **and** `conn[neighbour] & opposite`). `connected` is recomputed after every rotation and used for the glow.
- **Rotation:** `((mask << 1) | (mask >> 3)) & 15` (N→E→S→W). Source/sink are fixed so their external stubs stay put.
- **Animation:** each tile stores a `spin` offset of −90° that eases to 0, so the pipe visibly turns into place.
- **Scoring:** moves (lower is better) + elapsed time; best moves per level in `localStorage` (`pipe-best-<level>`).
- **Timer:** starts on the first rotation, stops on win.

## UI / UX
- HUD: level, moves, timer, best.
- Rounded tiles, glowing connected pipes, ⚡ source / ☀ sink, external stubs.
- Hover highlight, rotation animation, toast, win panel with Next Level.
- Mobile: tap tiles; board is `min(94vw, 66vh)`.
- Synthesized rotate/win SFX unlocked on first gesture.

## Difficulty curve
| Level | Grid | Notes |
|---|---|---|
| 1–2 | 7×7 | spanning tree, 1 path |
| 3+ | 7×7 | same size, more decoy branches |
| ∞ | 7×7 | procedural, no repeat guarantee |

## Controls
| Action | Desktop | Touch |
|---|---|---|
| Rotate | click | tap |
| Restart | R | — |
| Next level | button / Enter | button |

## Portal checklist
- [x] < 100 KB, no external assets
- [x] mouse + touch
- [x] WebAudio unlock on first gesture
- [x] instant restart / next level
- [x] responsive DPR canvas
- [x] localStorage best per level
- [x] no server

## Build / deploy
Static folder; monorepo Vercel root or standalone `vercel.json`.

## Possible extensions
- 5×5/9×9 difficulty tiers, timed mode, move-limited mode.
- Daily seed + leaderboard.
- Rotating tiles that are locked until adjacent tiles are powered.