/* Pipe Loop — rotate tiles to connect source to sink. Procedural spanning-tree puzzles. */
(() => {
'use strict';

const cv = document.getElementById('game'), ctx = cv.getContext('2d');
const $ = id => document.getElementById(id);
const overlay = $('overlay'), ovTitle = $('ovTitle'), ovText = $('ovText'), ovBtn = $('ovBtn');
const levelEl = $('level'), movesEl = $('moves'), timeEl = $('time'), bestEl = $('best'), toastEl = $('toast');

const N = 7;
const NBit = 1, EBit = 2, SBit = 4, WBit = 8;
const DIRS = [
  { bit: NBit, opp: SBit, dx: 0, dy: -1 },
  { bit: EBit, opp: WBit, dx: 1, dy: 0 },
  { bit: SBit, opp: NBit, dx: 0, dy: 1 },
  { bit: WBit, opp: EBit, dx: -1, dy: 0 }
];
let W = 0, H = 0, DPR = 1, cell = 50, ox = 0, oy = 0, boardPx = 0;
function resize() {
  DPR = Math.min(2, devicePixelRatio || 1);
  W = innerWidth; H = innerHeight;
  cv.width = W * DPR; cv.height = H * DPR;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  layout();
}
function layout() {
  boardPx = Math.floor(Math.min(W * 0.94, H * 0.66));
  cell = boardPx / N;
  ox = W / 2 - boardPx / 2;
  oy = H / 2 - boardPx / 2 + 8;
}
window.addEventListener('resize', resize);

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const idx = (x, y) => y * N + x;
const inB = (x, y) => x >= 0 && y >= 0 && x < N && y < N;

let state = 'menu';
let conn, spin, fixed, src, sink, connected, level = 1, moves, elapsed, started, hover, toastT, shake, bestMoves = 0;

function rotCW(mask) { return ((mask << 1) | (mask >> 3)) & 15; }

function gen() {
  conn = Array(N * N).fill(0);
  spin = Array(N * N).fill(0);
  fixed = Array(N * N).fill(false);
  const visited = Array(N * N).fill(false);
  // recursive backtracker (iterative)
  const stack = [(Math.random() * N * N) | 0];
  visited[stack[0]] = true;
  while (stack.length) {
    const i = stack[stack.length - 1];
    const x = i % N, y = (i / N) | 0;
    const options = DIRS.filter(d => inB(x + d.dx, y + d.dy) && !visited[idx(x + d.dx, y + d.dy)]);
    if (!options.length) { stack.pop(); continue; }
    const d = options[(Math.random() * options.length) | 0];
    const nx = x + d.dx, ny = y + d.dy, ni = idx(nx, ny);
    conn[i] |= d.bit; conn[ni] |= d.opp;
    visited[ni] = true; stack.push(ni);
  }
  const mid = (N / 2) | 0;
  src = idx(0, mid); sink = idx(N - 1, mid);
  conn[src] |= WBit; conn[sink] |= EBit;
  fixed[src] = fixed[sink] = true;

  // random rotations, never start solved
  let guard = 0;
  do {
    for (let i = 0; i < N * N; i++) {
      if (fixed[i]) { conn[i] = (i === src) ? (conn[i] | WBit) : (conn[i] | EBit); continue; }
      let r = (Math.random() * 4) | 0;
      let m = conn[i];
      for (let k = 0; k < r; k++) m = rotCW(m);
      conn[i] = m;
    }
    guard++;
  } while (isSolved() && guard < 30);

  moves = 0; elapsed = 0; started = false; hover = null; shake = 0;
  bestMoves = Number(localStorage.getItem('pipe-best-' + level) || 0);
  connected = computeConnected();
  updateHud();
}
function computeConnected() {
  const seen = new Set([src]);
  const stack = [src];
  while (stack.length) {
    const i = stack.pop();
    const x = i % N, y = (i / N) | 0;
    for (const d of DIRS) {
      if (!(conn[i] & d.bit)) continue;
      const nx = x + d.dx, ny = y + d.dy;
      if (!inB(nx, ny)) continue;
      const ni = idx(nx, ny);
      if (seen.has(ni) || !(conn[ni] & d.opp)) continue;
      seen.add(ni); stack.push(ni);
    }
  }
  return seen;
}
function isSolved() { return computeConnected().has(sink); }

function rotate(i) {
  if (state !== 'playing' || fixed[i]) return;
  conn[i] = rotCW(conn[i]);
  spin[i] = -Math.PI / 2;
  moves++;
  if (!started) started = true;
  connected = computeConnected();
  beep(420 + (conn[i] % 4) * 40, .04, 'square', .02);
  updateHud();
  if (connected.has(sink)) win();
}
function updateHud() {
  levelEl.textContent = 'LEVEL ' + level;
  movesEl.textContent = moves + ' MOVES';
  const s = Math.floor(elapsed);
  timeEl.textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  const best = bestMoves;
  bestEl.textContent = best ? 'BEST ' + best + ' MOVES' : 'BEST —';
}
function toast(m) { toastEl.textContent = m; toastEl.classList.add('on'); toastT = 1.5; }

/* ---------- input ---------- */
function toLocal(e) { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * (W / r.width), y: (e.clientY - r.top) * (H / r.height) }; }
function cellAt(x, y) {
  const cx = Math.floor((x - ox) / cell), cy = Math.floor((y - oy) / cell);
  return inB(cx, cy) ? idx(cx, cy) : null;
}
window.addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (k === 'r') { if (state === 'playing' || state === 'won') { gen(); state = 'playing'; overlay.classList.add('hidden'); } }
  if (k === 'enter' && state !== 'playing') ovBtn.click();
});
cv.addEventListener('pointermove', e => { const p = toLocal(e); hover = cellAt(p.x, p.y); });
cv.addEventListener('pointerleave', () => hover = null);
cv.addEventListener('pointerdown', e => {
  const p = toLocal(e), i = cellAt(p.x, p.y);
  if (i !== null) rotate(i);
});
ovBtn.addEventListener('click', () => {
  if (state === 'won') { level++; gen(); state = 'playing'; overlay.classList.add('hidden'); toast('LEVEL ' + level); }
  else { gen(); state = 'playing'; overlay.classList.add('hidden'); }
});

/* ---------- draw ---------- */
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function draw() {
  ctx.save();
  if (shake > 0) ctx.translate((Math.random() - .5) * shake, (Math.random() - .5) * shake);
  ctx.fillStyle = '#0b0f17'; ctx.fillRect(-20, -20, W + 40, H + 40);
  const g = ctx.createRadialGradient(W / 2, H / 2, 30, W / 2, H / 2, Math.max(W, H) * .7);
  g.addColorStop(0, '#122036'); g.addColorStop(1, '#0b0f17');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = '#0d1523';
  rr(ox - 10, oy - 10, boardPx + 20, boardPx + 20, 14); ctx.fill();
  ctx.strokeStyle = '#22304a'; ctx.lineWidth = 2;
  rr(ox - 10, oy - 10, boardPx + 20, boardPx + 20, 14); ctx.stroke();

  for (let i = 0; i < N * N; i++) {
    const x = i % N, y = (i / N) | 0;
    const px = ox + x * cell, py = oy + y * cell;
    const isSrc = i === src, isSink = i === sink;
    const on = connected.has(i);
    const pad = cell * 0.06;

    ctx.save();
    ctx.translate(px + cell / 2, py + cell / 2);
    if (spin[i] < 0) {
      spin[i] = Math.min(0, spin[i] + 0.18);
      ctx.rotate(spin[i]);
    }
    ctx.translate(-cell / 2, -cell / 2);

    // tile base
    ctx.fillStyle = hover === i && !fixed[i] ? '#1b2b4a' : '#131f31';
    rr(pad, pad, cell - pad * 2, cell - pad * 2, cell * 0.14); ctx.fill();
    ctx.strokeStyle = isSrc ? '#4ade80' : isSink ? '#facc15' : on ? '#5eead455' : '#22304a';
    ctx.lineWidth = isSrc || isSink ? 2.5 : 1;
    rr(pad, pad, cell - pad * 2, cell - pad * 2, cell * 0.14); ctx.stroke();

    // pipes
    const cx = cell / 2, cy = cell / 2;
    const col = isSrc ? '#4ade80' : isSink ? '#facc15' : on ? '#5eead4' : '#3f5170';
    ctx.strokeStyle = col;
    ctx.lineWidth = cell * 0.17;
    ctx.lineCap = 'round';
    if (on || isSrc || isSink) { ctx.shadowColor = col; ctx.shadowBlur = on ? 10 : 4; }
    for (const d of DIRS) {
      if (!(conn[i] & d.bit)) continue;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + d.dx * cell / 2, cy + d.dy * cell / 2);
      ctx.stroke();
    }
    ctx.shadowBlur = 0;
    // hub
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.arc(cx, cy, cell * 0.1, 0, 7); ctx.fill();

    if (isSrc) {
      ctx.fillStyle = '#052e2b';
      ctx.beginPath(); ctx.arc(cx, cy, cell * 0.16, 0, 7); ctx.fill();
      ctx.fillStyle = '#4ade80';
      ctx.font = `bold ${cell * 0.2}px ui-sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('⚡', cx, cy + 1);
    } else if (isSink) {
      ctx.fillStyle = '#3b2f05';
      ctx.beginPath(); ctx.arc(cx, cy, cell * 0.16, 0, 7); ctx.fill();
      ctx.fillStyle = '#facc15';
      ctx.font = `bold ${cell * 0.2}px ui-sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('☀', cx, cy + 1);
    }
    ctx.restore();

    // external stubs
    if (isSrc) {
      ctx.strokeStyle = '#4ade80'; ctx.lineWidth = cell * 0.17; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(px + cell / 2, py + cell / 2); ctx.lineTo(px - cell * 0.25, py + cell / 2); ctx.stroke();
    }
    if (isSink) {
      ctx.strokeStyle = '#facc15'; ctx.lineWidth = cell * 0.17; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(px + cell / 2, py + cell / 2); ctx.lineTo(px + cell * 1.25, py + cell / 2); ctx.stroke();
    }
  }

  ctx.fillStyle = '#93a4c3'; ctx.font = '12px ui-monospace,monospace'; ctx.textAlign = 'center';
  ctx.fillText('GREEN SOURCE → YELLOW BULB', W / 2, oy + boardPx + 34);
  ctx.restore();
}
function loop(t) {
  const dt = Math.min(0.033, (t - (loop.last || t)) / 1000 || 0.016);
  loop.last = t;
  if (state === 'playing') {
    if (started) elapsed += dt;
    shake = Math.max(0, shake - dt * 30);
    toastT -= dt; if (toastT <= 0) toastEl.classList.remove('on');
    updateHud();
  }
  draw();
  requestAnimationFrame(loop);
}

/* ---------- flow ---------- */
function win() {
  if (state !== 'playing') return;
  state = 'won';
  const bestKey = 'pipe-best-' + level;
  const prev = bestMoves;
  if (!prev || moves < prev) { bestMoves = moves; try { localStorage.setItem(bestKey, moves); } catch (_) {} }
  beep(660, .1, 'sine', .04);
  setTimeout(() => beep(990, .18, 'sine', .04), 110);
  ovTitle.textContent = 'Circuit Complete!';
  ovText.innerHTML = `Level <b>${level}</b> · Moves <b>${moves}</b> · Time <b>${Math.floor(elapsed / 60)}:${String(Math.floor(elapsed % 60)).padStart(2, '0')}</b><br>Every puzzle is generated from a spanning tree — always solvable.`;
  ovBtn.textContent = 'Next Level →';
  overlay.classList.remove('hidden');
}

/* ---------- audio ---------- */
let actx = null;
function unlockAudio() {
  if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (_) {} }
  if (actx && actx.state === 'suspended') actx.resume();
}
window.addEventListener('pointerdown', unlockAudio, { once: true });
window.addEventListener('keydown', unlockAudio, { once: true });
function beep(freq = 440, dur = .06, type = 'square', vol = .03) {
  if (!actx) return;
  const o = actx.createOscillator(), g = actx.createGain();
  o.type = type; o.frequency.value = freq; g.gain.value = vol;
  o.connect(g); g.connect(actx.destination); o.start();
  g.gain.exponentialRampToValueAtTime(.0001, actx.currentTime + dur);
  o.stop(actx.currentTime + dur);
}

resize(); gen(); state = 'menu';
requestAnimationFrame(loop);
})();