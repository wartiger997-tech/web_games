# 09 · Wordle — PLAN

**Clone:** Wordle (Josh Wardle) — daily + endless, duplicate-aware scoring, local stats.

## Core loop
1. Guess a 5-letter word; 6 attempts.
2. Tiles resolve **green** (right letter, right spot), **yellow** (in word, wrong spot), **gray** (not in word).
3. Duplicate letters are scored with a two-pass count so a single answer letter cannot light up twice.
4. Solve → stats + streak; 6 misses → answer reveal.
5. **Daily** uses a date-seeded word (same for everyone that day); **Endless** is random.

## Mechanics detail
- **Word list:** ~350 curated common 5-letter words embedded in `game.js`, filtered at runtime with `/^[a-z]{5}$/` and de-duplicated.
- **Guess validation:** lenient — any 5-letter alphabetic string is accepted (documented; avoids rejecting valid words missing from the compact list). `Not enough letters` and a board shake for short guesses.
- **Scoring:** first pass marks exact matches and decrements a per-letter count of remaining answer letters; second pass marks `present` only while count > 0.
- **Daily seed:** `floor((now − 2024-01-01) / 86400000) mod WORDS.length`.
- **Stats:** `{played, won, streak, maxStreak, dist[6]}` in `localStorage` (`wordle-stats`), shown on the end panel.
- **Keyboard:** on-screen QWERTY + physical keyboard; key colours take the best status seen for that letter (correct > present > absent).
- **Reveal animation:** per-tile `rotateX` flip with 90 ms stagger.
- **Audio:** synthesized blips, unlocked on first gesture.

## UI / UX
- Responsive board `min(100%, 330px)`, 6×5 grid, aspect-ratio tiles.
- Header with Daily/Endless toggle + stats button.
- Toast messages, shake on invalid, end panel with played/win%/streak/max.
- One-click Play Again; no menu friction after a run.
- Mobile-first layout, safe-area padding, `max-height` media query for short screens.

## Portal checklist
- [x] < 100 KB, no external requests (words embedded)
- [x] mouse/keyboard + touch
- [x] WebAudio unlock on first gesture
- [x] instant restart
- [x] responsive, no canvas blur
- [x] localStorage stats
- [x] no server

## Build / deploy
Static folder; monorepo Vercel root or standalone `vercel.json`.

## Possible extensions
- Hard mode, 4/6-letter variants, shareable emoji grid, daily streak calendar.
- Serverless daily word + leaderboard (Vercel Edge Function).