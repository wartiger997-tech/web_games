/* 2048 — grid math, tweened tiles, local best. */
(() => {
'use strict';

const cv = document.getElementById('game'), ctx = cv.getContext('2d');
const $ = id => document.getElementById(id);
const overlay = $('overlay'), ovTitle = $('ovTitle'), ovText = $('ovText'), ovBtn = $('ovBtn');
const scoreEl = $('score'), bestEl = $('best'), newBtn = $('newBtn');

const N = 4;
let W = 0, H = 0, DPR = 1, cell = 80, bx = 0, by = 0, boardSize = 0;
function resize() {
  DPR = Math.min(2, devicePixelRatio || 1);
  W = innerWidth; H = innerHeight;
  cv.width = W * DPR; cv.height = H * DPR;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  layout();
}
function layout() {
  boardSize = Math.floor(Math.min(W - 32, H - 170));
  cell = boardSize / N;
  bx = W / 2 - boardSize / 2;
  by = H / 2 - boardSize / 2 + 18;
}
window.addEventListener('resize', resize);

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const rand = (a, b) => a + Math.random() * (b - a);

let board, score, best, state, won, keepPlaying, pop;
const COLORS = {
  2: ['#2b3a55', '#e8eefc'], 4: ['#33507a', '#e8eefc'], 8: ['#2f6f8f', '#e8eefc'],
  16: ['#2f8f6f', '#e8eefc'], 32: ['#3f9f5f', '#0b0f17'], 64: ['#7ab648', '#0b0f17'],
  128: ['#d9c14a', '#0b0f17'], 256: ['#e0a83c', '#0b0f17'], 512: ['#e08a3c', '#0b0f17'],
  1024: ['#e06a3c', '#0b0f17'], 2048: ['#5eead4', '#0b0f17']
};
const colorOf = v => COLORS[v] || ['#f8fafc', '#0b0f17'];

function newTile(v, x, y) {
  return { v, x, y, rx: x, ry: y, pop: 1 };
}
function reset() {
  board = Array.from({ length: N }, () => Array(N).fill(null));
  score = 0; won = false; keepPlaying = false; pop = 0;
  addRandom(); addRandom();
  best = Number(localStorage.getItem('2048-best') || 0);
  updateHud();
}
function addRandom() {
  const empty = [];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (!board[y][x]) empty.push([x, y]);
  if (!empty.length) return;
  const [x, y] = empty[(Math.random() * empty.length) | 0];
  board[y][x] = newTile(Math.random() < 0.9 ? 2 : 4, x, y);
}
function updateHud() {
  if (score > best) {
    best = score;
    try { localStorage.setItem('2048-best', best); } catch (_) {}
  }
  scoreEl.textContent = score;
  bestEl.textContent = Math.max(best, score);
}
function lines(dir) {
  const out = [];
  if (dir === 'left') for (let y = 0; y < N; y++) out.push(Array.from({ length: N }, (_, x) => [x, y]));
  if (dir === 'right') for (let y = 0; y < N; y++) out.push(Array.from({ length: N }, (_, i) => [N - 1 - i, y]));
  if (dir === 'up') for (let x = 0; x < N; x++) out.push(Array.from({ length: N }, (_, y) => [x, y]));
  if (dir === 'down') for (let x = 0; x < N; x++) out.push(Array.from({ length: N }, (_, i) => [x, N - 1 - i]));
  return out;
}
function move(dir) {
  if (state !== 'playing' || (won && !keepPlaying)) return;
  let moved = false, gained = 0;
  for (const line of lines(dir)) {
    const tiles = [];
    for (const [x, y] of line) if (board[y][x]) tiles.push(board[y][x]);
    const out = [];
    for (let i = 0; i < tiles.length; i++) {
      const a = tiles[i], b = tiles[i + 1];
      const ti = out.length;
      const [tx, ty] = line[ti];
      if (b && a.v === b.v) {
        const nv = a.v * 2;
        const nt = newTile(nv, tx, ty);
        nt.rx = a.x; nt.ry = a.y;
        out.push(nt);
        gained += nv; moved = true; i++;
      } else {
        out.push(a);
        if (a.x !== tx || a.y !== ty) moved = true;
      }
    }
    for (let i = 0; i < N; i++) {
      const [x, y] = line[i];
      if (out[i]) {
        const t = out[i];
        if (t.x !== x || t.y !== y) { t.rx = t.x; t.ry = t.y; t.x = x; t.y = y; }
        board[y][x] = t;
      } else board[y][x] = null;
    }
  }
  if (!moved) return;
  score += gained;
  if (gained) pop = 1;
  addRandom();
  updateHud();
  if (!won && board.flat().some(t => t && t.v >= 2048)) {
    won = true;
    if (!keepPlaying) showWin();
  }
  if (!canMove()) return gameOver();
}
function canMove() {
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const t = board[y][x];
    if (!t) return true;
    if (x < N - 1 && board[y][x + 1] && board[y][x + 1].v === t.v) return true;
    if (y < N - 1 && board[y + 1][x] && board[y + 1][x].v === t.v) return true;
  }
  return false;
}

/* ---------- input ---------- */
const keys = {};
window.addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (['arrowup','arrowdown','arrowleft','arrowright',' '].includes(k)) e.preventDefault();
  if (k === 'arrowleft' || k === 'a') move('left');
  if (k === 'arrowright' || k === 'd') move('right');
  if (k === 'arrowup' || k === 'w') move('up');
  if (k === 'arrowdown' || k === 's') move('down');
  if (k === 'r') start();
  if (k === 'enter' && state !== 'playing') start();
});
let ts = null;
cv.addEventListener('pointerdown', e => { ts = { x: e.clientX, y: e.clientY }; });
cv.addEventListener('pointerup', e => {
  if (!ts) return;
  const dx = e.clientX - ts.x, dy = e.clientY - ts.y;
  if (Math.hypot(dx, dy) > 24) {
    if (Math.abs(dx) > Math.abs(dy)) move(dx > 0 ? 'right' : 'left');
    else move(dy > 0 ? 'down' : 'up');
  }
  ts = null;
});
newBtn.addEventListener('click', start);
ovBtn.addEventListener('click', () => {
  if (state === 'win') { keepPlaying = true; state = 'playing'; overlay.classList.add('hidden'); }
  else start();
});

/* ---------- draw ---------- */
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function draw() {
  ctx.fillStyle = '#0b0f17'; ctx.fillRect(0, 0, W, H);
  const g = ctx.createRadialGradient(W / 2, H / 2, 30, W / 2, H / 2, Math.max(W, H) * .7);
  g.addColorStop(0, '#131f33'); g.addColorStop(1, '#0b0f17');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = '#0e1726';
  rr(bx - 10, by - 10, boardSize + 20, boardSize + 20, 14); ctx.fill();
  ctx.strokeStyle = '#22304a'; ctx.lineWidth = 2;
  rr(bx - 10, by - 10, boardSize + 20, boardSize + 20, 14); ctx.stroke();

  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    ctx.fillStyle = '#16233a';
    rr(bx + x * cell + 5, by + y * cell + 5, cell - 10, cell - 10, 8); ctx.fill();
  }

  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const t = board[y][x];
    if (!t) continue;
    t.rx += (t.x - t.rx) * 0.24;
    t.ry += (t.y - t.ry) * 0.24;
    t.pop = Math.max(0, t.pop - 0.08);
    const [bg, fg] = colorOf(t.v);
    const pad = 5, s = (cell - pad * 2) * (1 + t.pop * 0.12);
    const cx = bx + (t.rx + 0.5) * cell, cy = by + (t.ry + 0.5) * cell;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = bg;
    ctx.shadowColor = t.v >= 1024 ? bg : 'transparent';
    ctx.shadowBlur = t.v >= 1024 ? 18 : 0;
    rr(-s / 2, -s / 2, s, s, 8); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = fg;
    const digits = String(t.v).length;
    ctx.font = `700 ${Math.floor(cell * (digits > 3 ? 0.3 : digits > 2 ? 0.36 : 0.44))}px ui-sans-serif,system-ui`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(t.v, 0, 1);
    ctx.restore();
  }

  ctx.fillStyle = '#93a4c3'; ctx.font = '12px ui-monospace,monospace'; ctx.textAlign = 'center';
  ctx.fillText('ARROWS / WASD / SWIPE', W / 2, by + boardSize + 34);
  if (pop > 0) pop = Math.max(0, pop - 0.05);
}
function loop() { draw(); requestAnimationFrame(loop); }

/* ---------- flow ---------- */
function start() {
  reset(); state = 'playing'; overlay.classList.add('hidden');
}
function gameOver() {
  state = 'over';
  best = Math.max(best, score);
  try { localStorage.setItem('2048-best', best); } catch (_) {}
  updateHud();
  ovTitle.textContent = 'Game Over';
  ovText.innerHTML = `Score <b>${score}</b> · Best <b>${best}</b><br>No moves left.`;
  ovBtn.textContent = 'Play Again';
  overlay.classList.remove('hidden');
}
function showWin() {
  state = 'win';
  ovTitle.textContent = '2048!';
  ovText.innerHTML = `You reached <b>2048</b> with <b>${score}</b> points.<br>Keep going for a higher score?`;
  ovBtn.textContent = 'Keep Playing';
  overlay.classList.remove('hidden');
}

resize(); reset(); state = 'menu';
requestAnimationFrame(loop);
})();