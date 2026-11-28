/* Match Defense — tower defense lane + match-3 board where every match fires towers. */
(() => {
'use strict';

const cv = document.getElementById('game'), ctx = cv.getContext('2d');
const $ = id => document.getElementById(id);
const overlay = $('overlay'), ovTitle = $('ovTitle'), ovText = $('ovText'), ovBtn = $('ovBtn');
const waveEl = $('wave'), hpfill = $('hpfill'), scoreEl = $('score'), comboEl = $('combo'), toastEl = $('toast');

const COLS = 6, ROWS = 6;
const COLORS = ['#f87171', '#60a5fa', '#4ade80', '#facc15'];
const NAMES = ['CRIMSON', 'AZURE', 'VERDANT', 'GOLD'];
let W = 0, H = 0, DPR = 1, cell = 40, gx = 0, gy = 0, gridSize = 0, laneY = 0;

function resize() {
  DPR = Math.min(2, devicePixelRatio || 1);
  W = innerWidth; H = innerHeight;
  cv.width = W * DPR; cv.height = H * DPR;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  layout();
}
function layout() {
  gridSize = Math.floor(Math.min(W * 0.94, H * 0.44));
  cell = gridSize / COLS;
  gx = W / 2 - gridSize / 2;
  gy = H - gridSize - 14;
  laneY = Math.max(90, gy * 0.46);
}
window.addEventListener('resize', resize);

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const rand = (a, b) => a + Math.random() * (b - a);
const idx = (x, y) => y * COLS + x;
const inB = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS;

let state = 'menu';
let board, enemies, projectiles, particles, floaters;
let base, score, wave, elapsed, spawnTimer, bossSpawned, combo, resolving, resolveTimer;
let selected, hover, shake, toastT, pointerDown, dragFrom;

function newTile(c) { return { c: c === undefined ? (Math.random() * 4) | 0 : c, tier: 1, pop: 0, glow: 0 }; }
function makeBoard() {
  board = [];
  for (let y = 0; y < ROWS; y++) {
    board.push([]);
    for (let x = 0; x < COLS; x++) {
      let c, guard = 0;
      do { c = (Math.random() * 4) | 0; guard++; }
      while (guard < 30 && ((x >= 2 && board[y][x-1].c === c && board[y][x-2].c === c) ||
                            (y >= 2 && board[y-1][x].c === c && board[y-2][x].c === c)));
      board[y].push(newTile(c));
    }
  }
}
function reset() {
  makeBoard();
  enemies = []; projectiles = []; particles = []; floaters = [];
  base = { hp: 100, maxHp: 100, x: 34 };
  score = 0; wave = 1; elapsed = 0; spawnTimer = 1.2; bossSpawned = false;
  combo = 0; resolving = false; resolveTimer = 0; selected = null; hover = null;
  shake = 0; toastT = 0; pointerDown = false; dragFrom = null;
  updateHud();
}
function updateHud() {
  waveEl.textContent = 'WAVE ' + wave;
  hpfill.style.width = clamp(base.hp / base.maxHp * 100, 0, 100) + '%';
  scoreEl.textContent = score.toLocaleString();
  comboEl.textContent = 'COMBO ×' + Math.max(1, combo);
}
function toast(m) { toastEl.textContent = m; toastEl.classList.add('on'); toastT = 1.5; }

/* ---------- match logic ---------- */
function findRuns() {
  const runs = [];
  for (let y = 0; y < ROWS; y++) {
    let x = 0;
    while (x < COLS) {
      const c = board[y][x].c;
      let e = x + 1;
      while (e < COLS && board[y][e].c === c) e++;
      if (e - x >= 3) runs.push({ cells: Array.from({ length: e - x }, (_, i) => idx(x + i, y)), color: c, len: e - x });
      x = e;
    }
  }
  for (let x = 0; x < COLS; x++) {
    let y = 0;
    while (y < ROWS) {
      const c = board[y][x].c;
      let e = y + 1;
      while (e < ROWS && board[e][x].c === c) e++;
      if (e - y >= 3) runs.push({ cells: Array.from({ length: e - y }, (_, i) => idx(x, y + i)), color: c, len: e - y });
      y = e;
    }
  }
  return runs;
}
function areAdjacent(a, b) {
  const ax = a % COLS, ay = (a / COLS) | 0, bx = b % COLS, by = (b / COLS) | 0;
  return Math.abs(ax - bx) + Math.abs(ay - by) === 1;
}
function swap(a, b) {
  const ax = a % COLS, ay = (a / COLS) | 0, bx = b % COLS, by = (b / COLS) | 0;
  const t = board[ay][ax]; board[ay][ax] = board[by][bx]; board[by][bx] = t;
  board[ay][ax].pop = board[by][bx].pop = 1;
  if (findRuns().length === 0) {
    const t2 = board[ay][ax]; board[ay][ax] = board[by][bx]; board[by][bx] = t2;
    shake = 4; beep(140, .08, 'square', .025);
    return false;
  }
  resolving = true; resolveTimer = 0;
  beep(520, .04, 'triangle', .025);
  return true;
}
function resolve() {
  const runs = findRuns();
  if (!runs.length) { resolving = false; combo = 0; updateHud(); return; }
  combo++;
  const matched = new Set();
  const runLen = new Map();
  for (const r of runs) for (const i of r.cells) {
    matched.add(i);
    runLen.set(i, Math.max(runLen.get(i) || 0, r.len));
  }
  // upgrade adjacent same-colour towers
  for (const i of matched) {
    const x = i % COLS, y = (i / COLS) | 0;
    for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      if (!inB(x + dx, y + dy)) continue;
      const n = idx(x + dx, y + dy);
      if (matched.has(n)) continue;
      const t = board[y + dy][x + dx];
      if (t.c === board[y][x].c && t.tier < 4) { t.tier++; t.glow = 1; t.pop = 1; }
    }
  }
  // fire every matched tower
  for (const i of matched) {
    const x = i % COLS, y = (i / COLS) | 0;
    const t = board[y][x];
    const dmg = 4 * t.tier * (1 + 0.4 * ((runLen.get(i) || 3) - 3));
    fire(x, y, t.c, dmg);
    t.pop = 1;
  }
  score += matched.size * 10 * combo;
  floaters.push({ x: W / 2, y: gy - 12, text: 'COMBO ×' + combo, life: 1, c: '#facc15' });
  // remove + collapse
  for (const i of matched) board[(i / COLS) | 0][i % COLS] = null;
  collapse();
  updateHud();
  resolveTimer = 0.17;
  beep(600 + combo * 60, .06, 'triangle', .03);
}
function collapse() {
  for (let x = 0; x < COLS; x++) {
    const col = [];
    for (let y = ROWS - 1; y >= 0; y--) if (board[y][x]) col.push(board[y][x]);
    for (let y = ROWS - 1; y >= 0; y--) {
      const t = col[ROWS - 1 - y] || newTile();
      t.pop = 1;
      board[y][x] = t;
    }
  }
}
function fire(x, y, color, dmg) {
  const sx = gx + (x + .5) * cell, sy = gy + (y + .5) * cell;
  let target = null, best = Infinity;
  for (const e of enemies) {
    if (e.dead) continue;
    if (e.x < best) { best = e.x; target = e; }
  }
  projectiles.push({ x: sx, y: sy, target, dmg, color: COLORS[color], life: 2.2, trail: [] });
  burst(sx, sy, COLORS[color], 4);
}

/* ---------- enemies ---------- */
function spawnEnemy(boss) {
  const hp = boss ? 320 + wave * 40 : 18 + wave * 4;
  enemies.push({
    x: W + 30, y: laneY + rand(-26, 26),
    hp, maxHp: hp, speed: boss ? 16 : rand(22, 34) + wave * 1.6,
    r: boss ? 26 : 13, dmg: boss ? 30 : 8, boss, flash: 0, wob: rand(0, 7),
    color: boss ? '#f472b6' : ['#94a3b8', '#fbbf24', '#f87171'][(Math.random() * 3) | 0]
  });
}
function updateEnemies(dt) {
  for (const e of enemies) {
    e.flash = Math.max(0, e.flash - dt);
    e.wob += dt * 5;
    e.x -= e.speed * dt;
    e.y += Math.sin(e.wob) * 8 * dt;
    if (e.x < base.x + 18) {
      e.dead = true;
      base.hp -= e.dmg;
      shake = 10;
      burst(base.x + 20, e.y, '#ef4444', 14);
      beep(100, .2, 'sawtooth', .04);
      updateHud();
      if (base.hp <= 0) { base.hp = 0; updateHud(); return gameOver(); }
    }
  }
  enemies = enemies.filter(e => !e.dead);
}
function updateProjectiles(dt) {
  for (const p of projectiles) {
    p.life -= dt;
    if (p.target && (p.target.dead || p.target.hp <= 0)) p.target = null;
    if (!p.target) {
      let best = Infinity;
      for (const e of enemies) { if (!e.dead && e.x < best) { best = e.x; p.target = e; } }
    }
    const tx = p.target ? p.target.x : p.x, ty = p.target ? p.target.y : -40;
    const dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy) || 1;
    const sp = 760;
    p.trail.push({ x: p.x, y: p.y });
    if (p.trail.length > 6) p.trail.shift();
    p.x += dx / d * sp * dt; p.y += dy / d * sp * dt;
    if (p.target && d < 14) {
      const e = p.target;
      e.hp -= p.dmg; e.flash = .1; p.life = 0;
      burst(p.x, p.y, p.color, 5);
      floaters.push({ x: e.x, y: e.y - 14, text: '-' + Math.round(p.dmg), life: .6, c: p.color });
      if (e.hp <= 0) {
        e.dead = true;
        score += e.boss ? 300 : 15;
        burst(e.x, e.y, e.color, e.boss ? 30 : 10);
        if (e.boss) toast('BOSS DOWN +300');
      }
    }
    if (p.y < -30) p.life = 0;
  }
  projectiles = projectiles.filter(p => p.life > 0);
}

/* ---------- update ---------- */
function update(dt) {
  if (state !== 'playing') return;
  elapsed += dt; shake = Math.max(0, shake - dt * 30);
  toastT -= dt; if (toastT <= 0) toastEl.classList.remove('on');
  for (const row of board) for (const t of row) {
    if (!t) continue;
    t.pop = Math.max(0, t.pop - dt * 4);
    t.glow = Math.max(0, t.glow - dt * 2);
  }

  const newWave = 1 + Math.floor(elapsed / 18);
  if (newWave !== wave) {
    wave = newWave;
    if (wave % 5 === 0 && !bossSpawned) { bossSpawned = true; spawnEnemy(true); toast('WAVE ' + wave + ' — BOSS'); }
    else { bossSpawned = false; toast('WAVE ' + wave); }
    updateHud();
  }
  spawnTimer -= dt;
  if (spawnTimer <= 0 && enemies.length < 42) {
    spawnEnemy(false);
    spawnTimer = Math.max(0.42, 1.5 - wave * 0.07);
  }

  if (resolving) {
    resolveTimer -= dt;
    if (resolveTimer <= 0) resolve();
  }

  updateEnemies(dt);
  updateProjectiles(dt);

  for (const p of particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 160 * dt; p.life -= dt; }
  particles = particles.filter(p => p.life > 0);
  for (const f of floaters) { f.y -= 30 * dt; f.life -= dt; }
  floaters = floaters.filter(f => f.life > 0);
  updateHud();
}
function burst(x, y, color, n) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, Math.PI * 2), s = rand(30, 180);
    particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(.2, .55), color });
  }
}

/* ---------- input ---------- */
function cellAt(x, y) {
  const cx = Math.floor((x - gx) / cell), cy = Math.floor((y - gy) / cell);
  return inB(cx, cy) ? idx(cx, cy) : null;
}
function toLocal(e) { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * (W / r.width), y: (e.clientY - r.top) * (H / r.height) }; }
window.addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (k === 'r' && state !== 'playing') return start();
  if (k === 'enter' && state !== 'playing') start();
});
cv.addEventListener('pointerdown', e => {
  if (state !== 'playing' || resolving) return;
  const p = toLocal(e), c = cellAt(p.x, p.y);
  pointerDown = true; dragFrom = c;
  if (c === null) { selected = null; return; }
  if (selected === null) { selected = c; beep(420, .03, 'sine', .02); }
  else if (selected === c) selected = null;
  else if (areAdjacent(selected, c)) { swap(selected, c); selected = null; dragFrom = null; }
  else selected = c;
});
cv.addEventListener('pointermove', e => {
  const p = toLocal(e), c = cellAt(p.x, p.y);
  hover = c;
  if (!pointerDown || c === null || selected === null || resolving) return;
  if (areAdjacent(selected, c)) { swap(selected, c); selected = null; dragFrom = null; }
});
window.addEventListener('pointerup', () => { pointerDown = false; dragFrom = null; });
ovBtn.addEventListener('click', start);

/* ---------- draw ---------- */
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function draw() {
  ctx.save();
  if (shake > 0) ctx.translate(rand(-shake, shake), rand(-shake, shake));
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#0d1524'); g.addColorStop(1, '#0b0f17');
  ctx.fillStyle = g; ctx.fillRect(-20, -20, W + 40, H + 40);

  // lane
  ctx.strokeStyle = '#22304a'; ctx.lineWidth = 2; ctx.setLineDash([8, 10]);
  ctx.beginPath(); ctx.moveTo(0, laneY); ctx.lineTo(W, laneY); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = '#ffffff05'; ctx.fillRect(0, laneY - 42, W, 84);

  // base
  ctx.save();
  ctx.shadowColor = base.hp > 40 ? '#5eead4' : '#ef4444';
  ctx.shadowBlur = 18;
  ctx.fillStyle = base.hp > 40 ? '#134e4a' : '#7f1d1d';
  rr(base.x - 16, laneY - 34, 34, 68, 8); ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = base.hp > 40 ? '#5eead4' : '#f87171'; ctx.lineWidth = 2;
  rr(base.x - 16, laneY - 34, 34, 68, 8); ctx.stroke();
  ctx.fillStyle = '#e8eefc'; ctx.font = 'bold 11px ui-monospace,monospace'; ctx.textAlign = 'center';
  ctx.fillText('BASE', base.x + 1, laneY + 4);
  ctx.restore();

  // enemies
  for (const e of enemies) {
    ctx.save();
    ctx.fillStyle = e.flash > 0 ? '#ffffff' : e.color;
    ctx.shadowColor = e.color; ctx.shadowBlur = e.boss ? 22 : 8;
    ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, 7); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#0b0f17';
    ctx.beginPath(); ctx.arc(e.x - e.r * .3, e.y - e.r * .2, e.r * .14, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(e.x + e.r * .3, e.y - e.r * .2, e.r * .14, 0, 7); ctx.fill();
    if (e.hp < e.maxHp) {
      const w = e.r * 2;
      ctx.fillStyle = '#0008'; ctx.fillRect(e.x - w / 2, e.y - e.r - 9, w, 4);
      ctx.fillStyle = '#ef4444'; ctx.fillRect(e.x - w / 2, e.y - e.r - 9, w * clamp(e.hp / e.maxHp, 0, 1), 4);
    }
    ctx.restore();
  }

  // projectiles
  for (const p of projectiles) {
    for (let i = 0; i < p.trail.length; i++) {
      ctx.globalAlpha = (i / p.trail.length) * .4; ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.trail[i].x, p.trail[i].y, 3, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.save(); ctx.shadowColor = p.color; ctx.shadowBlur = 12; ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, 4.5, 0, 7); ctx.fill(); ctx.restore();
  }

  // board frame
  ctx.fillStyle = '#0d1523';
  rr(gx - 8, gy - 8, gridSize + 16, gridSize + 16, 14); ctx.fill();
  ctx.strokeStyle = '#22304a'; ctx.lineWidth = 2;
  rr(gx - 8, gy - 8, gridSize + 16, gridSize + 16, 14); ctx.stroke();

  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const t = board[y][x];
    if (!t) continue;
    const px = gx + x * cell, py = gy + y * cell;
    const pad = cell * 0.07;
    const sc = 1 + t.pop * 0.08;
    ctx.save();
    ctx.translate(px + cell / 2, py + cell / 2); ctx.scale(sc, sc); ctx.translate(-cell / 2, -cell / 2);
    ctx.fillStyle = COLORS[t.c];
    if (t.glow > 0) { ctx.shadowColor = '#ffffff'; ctx.shadowBlur = 18 * t.glow; }
    rr(pad, pad, cell - pad * 2, cell - pad * 2, cell * 0.18); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#00000022';
    rr(pad + 3, pad + 3, cell - pad * 2 - 6, (cell - pad * 2) * 0.4, cell * 0.12); ctx.fill();
    // tier pips
    if (t.tier > 1) {
      ctx.fillStyle = '#0b0f17cc';
      ctx.font = `bold ${cell * 0.3}px ui-monospace,monospace`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('T' + t.tier, cell / 2, cell / 2 + 1);
    }
    if (selected !== null && selected === idx(x, y)) {
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3;
      rr(pad, pad, cell - pad * 2, cell - pad * 2, cell * 0.18); ctx.stroke();
    } else if (hover === idx(x, y) && state === 'playing') {
      ctx.strokeStyle = '#ffffff66'; ctx.lineWidth = 2;
      rr(pad, pad, cell - pad * 2, cell - pad * 2, cell * 0.18); ctx.stroke();
    }
    ctx.restore();
  }

  // particles
  for (const p of particles) {
    ctx.globalAlpha = clamp(p.life * 2, 0, 1); ctx.fillStyle = p.color;
    ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
  }
  ctx.globalAlpha = 1;
  // floaters
  ctx.textAlign = 'center';
  for (const f of floaters) {
    ctx.globalAlpha = clamp(f.life, 0, 1); ctx.fillStyle = f.c;
    ctx.font = 'bold 14px ui-monospace,monospace'; ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

/* ---------- flow ---------- */
function start() { reset(); state = 'playing'; overlay.classList.add('hidden'); toast('MATCH 3 TO FIRE'); }
function gameOver() {
  if (state !== 'playing') return;
  state = 'over';
  const best = Math.max(score, Number(localStorage.getItem('match-defense-best') || 0));
  try { localStorage.setItem('match-defense-best', best); } catch (_) {}
  ovTitle.textContent = 'Base Destroyed';
  ovText.innerHTML = `Wave <b>${wave}</b> · Score <b>${score.toLocaleString()}</b> · Best <b>${best.toLocaleString()}</b><br>Match 4+ and same-colour neighbours to raise tower tiers.`;
  ovBtn.textContent = 'Defend Again';
  overlay.classList.remove('hidden');
}
function loop(t) {
  const dt = Math.min(0.033, (t - (loop.last || t)) / 1000 || 0.016);
  loop.last = t;
  update(dt); draw();
  requestAnimationFrame(loop);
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

resize(); reset(); state = 'menu';
requestAnimationFrame(loop);
})();