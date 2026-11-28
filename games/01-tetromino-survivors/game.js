/* Tetromino Survivors — Vampire Survivors auto-combat + Tetris backpack.
   Vanilla JS, no assets. All art drawn procedurally. */
(() => {
'use strict';

const cv = document.getElementById('game');
const ctx = cv.getContext('2d');
const $ = id => document.getElementById(id);
const overlay = $('overlay'), ovTitle = $('ovTitle'), ovText = $('ovText'), ovBtn = $('ovBtn');
const hpfill = $('hpfill'), waveEl = $('wave'), scoreEl = $('score'), bagCount = $('bagCount');
const toastEl = $('toast'), stick = $('stick'), knob = $('knob'), rotBtn = $('rotBtn');

let W = 0, H = 0, DPR = 1;
function resize() {
  DPR = Math.min(2, window.devicePixelRatio || 1);
  W = window.innerWidth; H = window.innerHeight;
  cv.width = Math.floor(W * DPR); cv.height = Math.floor(H * DPR);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}
window.addEventListener('resize', resize); resize();

/* ---------- data ---------- */
const TYPES = {
  R: { name: 'Overcharge', color: '#f87171', glow: '#ef4444' },
  B: { name: 'Rapid Fire',  color: '#60a5fa', glow: '#3b82f6' },
  G: { name: 'Vitality',    color: '#4ade80', glow: '#22c55e' },
  Y: { name: 'Multishot',   color: '#facc15', glow: '#eab308' },
  P: { name: 'Pierce',      color: '#c084fc', glow: '#a855f7' }
};
const SHAPES = [
  [[0,0],[1,0],[2,0],[1,1]],           // T
  [[0,0],[1,0],[0,1],[1,1]],           // O
  [[0,0],[1,0],[2,0],[3,0]],           // I
  [[0,0],[1,0],[2,0],[0,1]],           // J
  [[0,0],[1,0],[2,0],[2,1]],           // L
  [[1,0],[2,0],[0,1],[1,1]]            // S
];
const COLS = 6, ROWS = 4, QUEUE_MAX = 3;
const rand = (a, b) => a + Math.random() * (b - a);
const pick = a => a[(Math.random() * a.length) | 0];
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const dist2 = (ax, ay, bx, by) => { const dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; };

function makePiece(type) {
  const cells = pick(SHAPES).map(c => c.slice());
  return { type: type || pick(Object.keys(TYPES)), cells, tier: 1 };
}
function rotateCells(cells) {
  const r = cells.map(([x, y]) => [-y, x]);
  const minX = Math.min(...r.map(c => c[0])), minY = Math.min(...r.map(c => c[1]));
  return r.map(([x, y]) => [x - minX, y - minY]);
}

/* ---------- state ---------- */
let state = 'menu';
let player, enemies, bullets, pickups, particles, queue, grid, selected;
let wave, score, spawnLeft, spawnTimer, fireCd, invuln, bagOpen, elapsed, shake, toastT;
let stats;

function reset() {
  player = { x: W / 2, y: H / 2, r: 14, hp: 100, speed: 235, face: 0 };
  enemies = []; bullets = []; pickups = []; particles = [];
  queue = []; grid = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
  selected = null; bagOpen = false;
  wave = 1; score = 0; spawnLeft = 8; spawnTimer = 0; fireCd = 0; invuln = 0;
  elapsed = 0; shake = 0; toastT = 0;
  stats = computeStats();
  player.hp = stats.maxHp;
  updateHud();
}
function computeStats() {
  const s = { dmg: 10, rate: 0.42, multi: 1, pierce: 0, maxHp: 100, regen: 0, color: '#5eead4' };
  const count = { R: 0, B: 0, G: 0, Y: 0, P: 0 };
  for (const row of grid) for (const p of row) if (p) count[p.type] += p.tier;
  s.dmg += count.R * 2.2;
  s.rate = Math.max(0.1, 0.42 / (1 + count.B * 0.07));
  s.maxHp += count.G * 9;
  s.regen = count.G * 0.35;
  s.multi = 1 + Math.floor(count.Y / 3);
  s.pierce = Math.min(4, Math.floor(count.P / 2));
  const best = Object.keys(count).sort((a, b) => count[b] - count[a])[0];
  if (count[best] > 0) s.color = TYPES[best].color;
  return s;
}
function updateHud() {
  hpfill.style.width = clamp(player.hp / stats.maxHp * 100, 0, 100) + '%';
  waveEl.textContent = 'WAVE ' + wave;
  scoreEl.textContent = score;
  bagCount.textContent = queue.length + grid.flat().filter(Boolean).length;
}
function toast(msg) {
  toastEl.textContent = msg; toastEl.classList.add('on'); toastT = 1.6;
}

/* ---------- input ---------- */
const keys = new Set();
const pointer = { x: W / 2, y: H / 2, down: false };
let joy = { active: false, id: null, dx: 0, dy: 0, ox: 0, oy: 0 };

window.addEventListener('keydown', e => {
  if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(e.key)) e.preventDefault();
  keys.add(e.key.toLowerCase());
  if (e.key.toLowerCase() === 'e') toggleBag();
  if (e.key.toLowerCase() === 'r' && bagOpen && selected !== null) {
    queue[selected].cells = rotateCells(queue[selected].cells);
  }
  if (e.key.toLowerCase() === 'r' && state === 'over') start();
  if (e.key === 'Enter' && state !== 'playing') start();
});
window.addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));

function toLocal(e) {
  const r = cv.getBoundingClientRect();
  return { x: (e.clientX - r.left) * (W / r.width), y: (e.clientY - r.top) * (H / r.height) };
}
cv.addEventListener('pointerdown', e => {
  cv.setPointerCapture(e.pointerId);
  const p = toLocal(e); pointer.x = p.x; pointer.y = p.y; pointer.down = true;
  if (state === 'playing' && bagOpen) bagClick(p.x, p.y);
  if (e.pointerType === 'touch' && !bagOpen && state === 'playing') {
    // left half = movement stick, right half = bag
    if (p.x < W * 0.45) {
      joy.active = true; joy.id = e.pointerId; joy.ox = p.x; joy.oy = p.y;
      stick.classList.remove('hidden');
      stick.style.left = (p.x - 58) + 'px'; stick.style.top = (p.y - 58) + 'px';
      stick.style.bottom = 'auto';
      knob.style.transform = 'translate(0px,0px)';
    }
  }
});
cv.addEventListener('pointermove', e => {
  const p = toLocal(e); pointer.x = p.x; pointer.y = p.y;
  if (joy.active && e.pointerId === joy.id) {
    let dx = p.x - joy.ox, dy = p.y - joy.oy;
    const len = Math.hypot(dx, dy) || 1, max = 46;
    if (len > max) { dx = dx / len * max; dy = dy / len * max; }
    joy.dx = dx / max; joy.dy = dy / max;
    knob.style.transform = `translate(${dx}px,${dy}px)`;
  }
});
function endPointer(e) {
  pointer.down = false;
  if (joy.active && e.pointerId === joy.id) {
    joy.active = false; joy.dx = joy.dy = 0; stick.classList.add('hidden');
  }
}
cv.addEventListener('pointerup', endPointer);
cv.addEventListener('pointercancel', endPointer);
$('bagBtn').addEventListener('click', toggleBag);
ovBtn.addEventListener('click', () => state === 'over' ? start() : start());

function toggleBag() {
  if (state !== 'playing') return;
  bagOpen = !bagOpen;
  if (!bagOpen) selected = null;
  $('bagBtn').classList.toggle('on', bagOpen);
  rotBtn.classList.toggle('hidden', !bagOpen);
}
rotBtn.addEventListener('click', () => {
  if (bagOpen && selected !== null && queue[selected]) queue[selected].cells = rotateCells(queue[selected].cells);
});

/* ---------- bag geometry ---------- */
function bagLayout() {
  const cell = clamp(Math.min(W, H) / 15, 26, 48);
  const gw = COLS * cell, gh = ROWS * cell;
  return { cell, gw, gh, gx: W / 2 - gw / 2, gy: H / 2 - gh / 2 - 26 };
}
function bagClick(x, y) {
  const L = bagLayout();
  // queue slots
  const slotW = L.cell * 2.2, gap = 10;
  const totalW = QUEUE_MAX * slotW + (QUEUE_MAX - 1) * gap;
  const qx = W / 2 - totalW / 2, qy = L.gy + L.gh + 26;
  for (let i = 0; i < QUEUE_MAX; i++) {
    if (x >= qx + i * (slotW + gap) && x <= qx + i * (slotW + gap) + slotW && y >= qy && y <= qy + slotW) {
      if (queue[i]) { selected = (selected === i) ? null : i; }
      return;
    }
  }
  if (selected === null || !queue[selected]) return;
  const cx = Math.floor((x - L.gx) / L.cell), cy = Math.floor((y - L.gy) / L.cell);
  if (cx < 0 || cy < 0 || cx >= COLS || cy >= ROWS) return;
  const piece = queue[selected];
  const abs = piece.cells.map(([px, py]) => [px + cx, py + cy]);
  if (abs.some(([ax, ay]) => ax < 0 || ay < 0 || ax >= COLS || ay >= ROWS || grid[ay][ax])) return;
  for (const [ax, ay] of abs) grid[ay][ax] = piece;
  queue.splice(selected, 1); selected = null;
  // merge with orthogonal same-type neighbours
  let merged = 0;
  for (const [ax, ay] of abs) {
    for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const nx = ax + dx, ny = ay + dy;
      if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) continue;
      const other = grid[ny][nx];
      if (other && other !== piece && other.type === piece.type) {
        if (piece.tier < 5) piece.tier++;
        if (other.tier < 5) other.tier++;
        merged++;
        burst(L.gx + (nx + .5) * L.cell, L.gy + (ny + .5) * L.cell, TYPES[piece.type].color, 10);
      }
    }
  }
  if (merged) { score += merged * 25; toast('MERGE ×' + merged + '  +' + merged * 25); }
  else toast(TYPES[piece.type].name + ' packed');
  const oldMax = stats.maxHp;
  stats = computeStats();
  player.hp = clamp(player.hp + (stats.maxHp - oldMax), 1, stats.maxHp);
  updateHud();
}

/* ---------- spawning ---------- */
function spawnEnemy() {
  const edge = (Math.random() * 4) | 0;
  let x, y;
  if (edge === 0) { x = rand(0, W); y = -30; }
  else if (edge === 1) { x = W + 30; y = rand(0, H); }
  else if (edge === 2) { x = rand(0, W); y = H + 30; }
  else { x = -30; y = rand(0, H); }
  const boss = wave % 5 === 0 && spawnLeft === 1;
  const hp = boss ? 260 + wave * 45 : 18 + wave * 5;
  enemies.push({
    x, y, r: boss ? 34 : rand(11, 16), hp, maxHp: hp,
    speed: boss ? 42 : rand(38, 62) + wave * 2.2,
    dmg: boss ? 22 : 8, boss, flash: 0, wob: rand(0, 7)
  });
}
function dropPiece(x, y, type) {
  pickups.push({ x, y, type: type || pick(Object.keys(TYPES)), bob: rand(0, 7), life: 22 });
}
function burst(x, y, color, n) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, Math.PI * 2), s = rand(40, 190);
    particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(.25, .6), color });
  }
}

/* ---------- update ---------- */
function update(dt) {
  if (state !== 'playing') return;
  const scale = bagOpen ? 0.12 : 1;
  const sdt = dt * scale;
  elapsed += sdt; toastT -= dt; if (toastT <= 0) toastEl.classList.remove('on');
  shake = Math.max(0, shake - dt * 30);
  invuln = Math.max(0, invuln - sdt);

  // movement
  let mx = 0, my = 0;
  if (keys.has('a') || keys.has('arrowleft')) mx--;
  if (keys.has('d') || keys.has('arrowright')) mx++;
  if (keys.has('w') || keys.has('arrowup')) my--;
  if (keys.has('s') || keys.has('arrowdown')) my++;
  if (joy.active) { mx += joy.dx; my += joy.dy; }
  const ml = Math.hypot(mx, my);
  if (ml > 1) { mx /= ml; my /= ml; }
  player.x = clamp(player.x + mx * player.speed * sdt, player.r, W - player.r);
  player.y = clamp(player.y + my * player.speed * sdt, player.r, H - player.r);
  if (ml > 0.1) player.face = Math.atan2(my, mx);
  if (stats.regen > 0) player.hp = Math.min(stats.maxHp, player.hp + stats.regen * sdt);

  // auto fire
  fireCd -= sdt;
  if (fireCd <= 0) {
    let target = null, bd = Infinity;
    for (const e of enemies) {
      const d = dist2(player.x, player.y, e.x, e.y);
      if (d < bd) { bd = d; target = e; }
    }
    if (target) {
      fireCd = stats.rate;
      const base = Math.atan2(target.y - player.y, target.x - player.x);
      const n = stats.multi;
      for (let i = 0; i < n; i++) {
        const a = base + (i - (n - 1) / 2) * 0.16;
        bullets.push({ x: player.x, y: player.y, vx: Math.cos(a) * 540, vy: Math.sin(a) * 540, dmg: stats.dmg, pierce: stats.pierce, color: stats.color, life: 1.5, hit: new Set() });
      }
    }
  }

  // spawn
  if (spawnLeft > 0) {
    spawnTimer -= sdt;
    if (spawnTimer <= 0) {
      spawnEnemy(); spawnLeft--;
      spawnTimer = Math.max(0.22, 0.95 - wave * 0.05);
    }
  }

  // enemies
  for (const e of enemies) {
    e.flash = Math.max(0, e.flash - sdt);
    const a = Math.atan2(player.y - e.y, player.x - e.x);
    e.x += Math.cos(a) * e.speed * sdt;
    e.y += Math.sin(a) * e.speed * sdt;
    e.wob += sdt * 6;
    if (invuln <= 0 && dist2(e.x, e.y, player.x, player.y) < (e.r + player.r) ** 2) {
      player.hp -= e.dmg; invuln = 0.55; shake = 8;
      burst(player.x, player.y, '#ef4444', 8);
      if (player.hp <= 0) return gameOver();
    }
  }

  // bullets
  for (const b of bullets) {
    b.x += b.vx * sdt; b.y += b.vy * sdt; b.life -= sdt;
    for (const e of enemies) {
      if (e.hp <= 0 || b.hit.has(e)) continue;
      if (dist2(b.x, b.y, e.x, e.y) < (e.r + 5) ** 2) {
        e.hp -= b.dmg; e.flash = 0.1; b.hit.add(e);
        burst(b.x, b.y, b.color, 3);
        if (b.pierce > 0) b.pierce--; else b.life = 0;
        if (e.hp <= 0) {
          score += e.boss ? 250 : 10;
          burst(e.x, e.y, e.boss ? '#f87171' : '#94a3b8', e.boss ? 26 : 8);
          if (e.boss || Math.random() < 0.16) dropPiece(e.x, e.y);
          if (e.boss) { player.hp = Math.min(stats.maxHp, player.hp + 25); toast('BOSS DOWN  +250'); }
        }
      }
    }
  }
  bullets = bullets.filter(b => b.life > 0 && b.x > -40 && b.x < W + 40 && b.y > -40 && b.y < H + 40);
  enemies = enemies.filter(e => e.hp > 0);

  // pickups
  for (const p of pickups) {
    p.life -= sdt; p.bob += sdt * 4;
    const d = Math.hypot(player.x - p.x, player.y - p.y);
    if (d < 110) { p.x += (player.x - p.x) / d * 260 * sdt; p.y += (player.y - p.y) / d * 260 * sdt; }
    if (d < player.r + 12) {
      p.dead = true;
      if (queue.length < QUEUE_MAX) { queue.push(makePiece(p.type)); toast('+ ' + TYPES[p.type].name + '  [E] pack'); }
      else { score += 15; toast('Backpack full  +15'); }
      updateHud();
    }
  }
  pickups = pickups.filter(p => !p.dead && p.life > 0);

  // particles
  for (const p of particles) { p.x += p.vx * sdt; p.y += p.vy * sdt; p.vx *= 0.94; p.vy *= 0.94; p.life -= sdt; }
  particles = particles.filter(p => p.life > 0);

  // wave complete
  if (spawnLeft === 0 && enemies.length === 0) {
    wave++; score += 50; spawnLeft = 6 + wave * 3; spawnTimer = 1.1;
    player.hp = Math.min(stats.maxHp, player.hp + 12);
    dropPiece(player.x + rand(-50, 50), player.y + rand(-50, 50));
    dropPiece(player.x + rand(-50, 50), player.y + rand(-50, 50));
    toast('WAVE ' + wave + '  +50');
  }
  updateHud();
}

/* ---------- drawing ---------- */
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function drawPiece(piece, x, y, cell, alpha = 1, ghost = false) {
  const t = TYPES[piece.type];
  ctx.save(); ctx.globalAlpha = alpha;
  for (const [cx, cy] of piece.cells) {
    const px = x + cx * cell, py = y + cy * cell;
    ctx.fillStyle = ghost ? t.color + '55' : t.color;
    rr(px + 1.5, py + 1.5, cell - 3, cell - 3, 5); ctx.fill();
    if (!ghost) {
      ctx.strokeStyle = '#00000055'; ctx.lineWidth = 1; ctx.stroke();
      if (piece.tier > 1) {
        ctx.fillStyle = '#0b0f17'; ctx.font = `bold ${cell * 0.42}px ui-monospace,monospace`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(piece.tier, px + cell / 2, py + cell / 2 + 1);
      }
    }
  }
  ctx.restore();
}
function draw() {
  ctx.save();
  if (shake > 0) ctx.translate(rand(-shake, shake), rand(-shake, shake));
  // bg
  ctx.fillStyle = '#0b0f17'; ctx.fillRect(-20, -20, W + 40, H + 40);
  ctx.strokeStyle = '#ffffff06'; ctx.lineWidth = 1;
  const gs = 48;
  for (let x = 0; x < W; x += gs) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
  for (let y = 0; y < H; y += gs) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }

  // pickups
  for (const p of pickups) {
    const t = TYPES[p.type], s = 9, yy = p.y + Math.sin(p.bob) * 3;
    ctx.save(); ctx.translate(p.x, yy); ctx.rotate(Math.sin(p.bob * .5) * .15);
    ctx.shadowColor = t.glow; ctx.shadowBlur = 14;
    ctx.fillStyle = t.color;
    rr(-s * 1.5, -s * 1.5, s * 3, s * 3, 4); ctx.fill();
    ctx.shadowBlur = 0; ctx.fillStyle = '#0b0f17';
    ctx.font = 'bold 11px ui-monospace,monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(p.type, 0, 1);
    ctx.restore();
  }

  // enemies
  for (const e of enemies) {
    ctx.save();
    ctx.fillStyle = e.flash > 0 ? '#ffffff' : e.boss ? '#7f1d1d' : '#334155';
    ctx.strokeStyle = e.boss ? '#f87171' : '#64748b'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // eyes
    ctx.fillStyle = '#fca5a5';
    const ea = Math.atan2(player.y - e.y, player.x - e.x);
    ctx.beginPath(); ctx.arc(e.x + Math.cos(ea) * e.r * .35 - 4, e.y + Math.sin(ea) * e.r * .35 - 3, 2.6, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(e.x + Math.cos(ea) * e.r * .35 + 4, e.y + Math.sin(ea) * e.r * .35 - 3, 2.6, 0, 7); ctx.fill();
    if (e.hp < e.maxHp) {
      const w = e.r * 2;
      ctx.fillStyle = '#0008'; ctx.fillRect(e.x - w / 2, e.y - e.r - 9, w, 4);
      ctx.fillStyle = '#ef4444'; ctx.fillRect(e.x - w / 2, e.y - e.r - 9, w * (e.hp / e.maxHp), 4);
    }
    ctx.restore();
  }

  // bullets
  for (const b of bullets) {
    ctx.save(); ctx.shadowColor = b.color; ctx.shadowBlur = 10; ctx.fillStyle = b.color;
    ctx.beginPath(); ctx.arc(b.x, b.y, 4, 0, 7); ctx.fill(); ctx.restore();
  }

  // player
  ctx.save();
  ctx.translate(player.x, player.y);
  ctx.rotate(player.face);
  ctx.shadowColor = stats.color; ctx.shadowBlur = 18;
  ctx.fillStyle = invuln > 0 && Math.floor(invuln * 20) % 2 ? '#ffffff' : '#5eead4';
  ctx.beginPath(); ctx.arc(0, 0, player.r, 0, 7); ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#0b0f17';
  ctx.beginPath(); ctx.moveTo(player.r - 2, 0); ctx.lineTo(player.r - 9, -5); ctx.lineTo(player.r - 9, 5); ctx.closePath(); ctx.fill();
  ctx.restore();

  // particles
  for (const p of particles) {
    ctx.globalAlpha = clamp(p.life * 2, 0, 1); ctx.fillStyle = p.color;
    ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
  }
  ctx.globalAlpha = 1;

  if (bagOpen) drawBag();
  ctx.restore();
}

function drawBag() {
  const L = bagLayout();
  ctx.fillStyle = '#070b12e8'; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#22304a'; ctx.lineWidth = 2;
  rr(L.gx - 10, L.gy - 10, L.gw + 20, L.gh + 20, 12); ctx.stroke();
  // cells
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    ctx.strokeStyle = '#ffffff0d'; ctx.lineWidth = 1;
    ctx.strokeRect(L.gx + x * L.cell, L.gy + y * L.cell, L.cell, L.cell);
    if (grid[y][x]) drawPiece(grid[y][x], L.gx + x * L.cell, L.gy + y * L.cell, L.cell);
  }
  // queue
  const slotW = L.cell * 2.2, gap = 10;
  const totalW = QUEUE_MAX * slotW + (QUEUE_MAX - 1) * gap;
  const qx = W / 2 - totalW / 2, qy = L.gy + L.gh + 26;
  for (let i = 0; i < QUEUE_MAX; i++) {
    const x = qx + i * (slotW + gap);
    ctx.fillStyle = selected === i ? '#5eead422' : '#121a26';
    ctx.strokeStyle = selected === i ? '#5eead4' : '#22304a';
    rr(x, qy, slotW, slotW, 8); ctx.fill(); ctx.stroke();
    if (queue[i]) drawPiece(queue[i], x + 8, qy + 8, (slotW - 16) / 4);
    else {
      ctx.fillStyle = '#334155'; ctx.font = '11px ui-monospace,monospace'; ctx.textAlign = 'center';
      ctx.fillText('EMPTY', x + slotW / 2, qy + slotW / 2);
    }
  }
  // ghost
  if (selected !== null && queue[selected]) {
    const cx = Math.floor((pointer.x - L.gx) / L.cell), cy = Math.floor((pointer.y - L.gy) / L.cell);
    if (cx >= 0 && cy >= 0 && cx < COLS && cy < ROWS) {
      const p = queue[selected];
      let ok = true;
      for (const [ax, ay] of p.cells) {
        const gx = ax + cx, gy = ay + cy;
        if (gx < 0 || gy < 0 || gx >= COLS || gy >= ROWS || grid[gy][gx]) ok = false;
      }
      drawPiece(p, L.gx + cx * L.cell, L.gy + cy * L.cell, L.cell, 0.55, true);
      ctx.strokeStyle = ok ? '#5eead4' : '#ef4444'; ctx.lineWidth = 2;
      for (const [ax, ay] of p.cells) ctx.strokeRect(L.gx + (ax + cx) * L.cell, L.gy + (ay + cy) * L.cell, L.cell, L.cell);
    }
  }
  ctx.fillStyle = '#93a4c3'; ctx.font = '13px ui-sans-serif,system-ui'; ctx.textAlign = 'center';
  ctx.fillText('Click a piece below, then click the grid to pack it. R rotates. Matching neighbours merge.', W / 2, L.gy - 26);
  ctx.fillStyle = '#5eead4'; ctx.font = 'bold 12px ui-monospace,monospace';
  ctx.fillText('DAMAGE ' + stats.dmg.toFixed(0) + '   RATE ' + (1 / stats.rate).toFixed(1) + '/s   MULTI ' + stats.multi + '   PIERCE ' + stats.pierce + '   HP ' + stats.maxHp, W / 2, L.gy + L.gh + 8 + slotW + 22);
}

/* ---------- flow ---------- */
function start() {
  reset(); state = 'playing'; overlay.classList.add('hidden');
  stick.classList.add('hidden');
  bagOpen = false;
  toast('WAVE 1 — collect the drops');
}
function gameOver() {
  state = 'over'; bagOpen = false;
  const best = Math.max(score, Number(localStorage.getItem('tetromino-best') || 0));
  try { localStorage.setItem('tetromino-best', best); } catch (_) {}
  ovTitle.textContent = 'Run Over';
  ovText.innerHTML = `Wave <b>${wave}</b> · Score <b>${score}</b> · Best <b>${best}</b><br>Pack matching tetrominoes next to each other to overcharge them.`;
  ovBtn.textContent = 'Play Again';
  overlay.classList.remove('hidden');
}
function loop(t) {
  const dt = Math.min(0.033, (t - (loop.last || t)) / 1000 || 0.016);
  loop.last = t;
  update(dt);
  draw();
  requestAnimationFrame(loop);
}
reset(); state = 'menu';
requestAnimationFrame(loop);

// audio unlock on first gesture (SFX are synthesized)
let actx = null;
function unlockAudio() {
  if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (_) {} }
  if (actx && actx.state === 'suspended') actx.resume();
}
window.addEventListener('pointerdown', unlockAudio, { once: true });
window.addEventListener('keydown', unlockAudio, { once: true });
window.__tetrominoBeep = (freq = 440, dur = 0.06, type = 'square', vol = 0.03) => {
  if (!actx) return;
  const o = actx.createOscillator(), g = actx.createGain();
  o.type = type; o.frequency.value = freq; g.gain.value = vol;
  o.connect(g); g.connect(actx.destination);
  o.start(); g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + dur);
  o.stop(actx.currentTime + dur);
};
})();