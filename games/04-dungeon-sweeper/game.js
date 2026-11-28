/* Dungeon Sweeper — Minesweeper numbers = adjacent enemy power, roguelike floors. */
(() => {
'use strict';

const cv = document.getElementById('game'), ctx = cv.getContext('2d');
const $ = id => document.getElementById(id);
const overlay = $('overlay'), ovTitle = $('ovTitle'), ovText = $('ovText'), ovBtn = $('ovBtn');
const floorEl = $('floor'), hpfill = $('hpfill'), statsEl = $('stats'), leftEl = $('left'), toastEl = $('toast');

const N = 9, TOTAL = N * N;
let W = 0, H = 0, DPR = 1, ts = 40, gx = 0, gy = 0;
function resize() {
  DPR = Math.min(2, devicePixelRatio || 1);
  W = innerWidth; H = innerHeight;
  cv.width = W * DPR; cv.height = H * DPR;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  layout();
}
function layout() {
  ts = Math.floor(Math.min((W - 28) / N, (H - 150) / N));
  ts = Math.max(24, ts);
  gx = W / 2 - N * ts / 2;
  gy = H * 0.55 - N * ts / 2;
}
window.addEventListener('resize', resize);

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const rand = (a, b) => a + Math.random() * (b - a);
const idx = (x, y) => y * N + x;
const inB = (x, y) => x >= 0 && y >= 0 && x < N && y < N;

let state = 'menu';
let tiles, player, floor, revealedCount, exitTile, bossTile, exitLocked;
let particles, floaters, shake, toastT, hover, cursor, elapsed;

function reset() {
  player = { hp: 100, maxHp: 100, atk: 5, shield: 0, gold: 0 };
  floor = 1; particles = []; floaters = []; shake = 0; toastT = 0; elapsed = 0;
  cursor = { x: 0, y: 0 }; hover = null;
  genFloor();
  updateHud();
}
function genFloor() {
  tiles = [];
  const danger = 0.13 + floor * 0.012;
  for (let i = 0; i < TOTAL; i++) {
    const r = Math.random();
    let power = r < danger ? 1 : r < danger + 0.07 ? 2 : r < danger + 0.10 ? 3 : 0;
    tiles.push({ power, loot: null, revealed: false, exit: false, boss: false, anim: 0 });
  }
  // exit in a far corner (never the start tile)
  const corners = [TOTAL - 1, N - 1, TOTAL - N];
  const exitIdx = corners[(Math.random() * corners.length) | 0];
  exitTile = tiles[exitIdx]; exitTile.exit = true; exitTile.power = 0; exitTile.loot = null;
  exitLocked = false;
  bossTile = null;
  if (floor === 5) {
    // boss guards the exit, never on the start tile or the exit itself
    const ex = exitIdx % N, ey = (exitIdx / N) | 0;
    const candidates = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = ex + dx, ny = ey + dy;
      if (!inB(nx, ny)) continue;
      const ni = idx(nx, ny);
      if (ni !== exitIdx && ni !== 0) candidates.push(ni);
    }
    const bossIdx = candidates[(Math.random() * candidates.length) | 0];
    bossTile = tiles[bossIdx];
    bossTile.power = 6; bossTile.boss = true; bossTile.loot = null;
    exitLocked = true;
  }
  // loot on safe tiles
  for (const t of tiles) {
    if (t.power === 0 && !t.exit && Math.random() < 0.13) {
      const r = Math.random();
      t.loot = r < 0.3 ? 'atk' : r < 0.58 ? 'shield' : r < 0.8 ? 'heal' : 'gold';
    }
  }
  // start revealed
  const start = tiles[0];
  start.revealed = true; start.anim = 1; revealedCount = 1;
  if (start.power === 0) flood(0);
  if (!exitTile.revealed) checkExitReveal();
  updateHud();
}
function neighbors(i) {
  const x = i % N, y = (i / N) | 0, out = [];
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    if (!dx && !dy) continue;
    if (inB(x + dx, y + dy)) out.push(idx(x + dx, y + dy));
  }
  return out;
}
function adjacentPower(i) {
  let s = 0;
  for (const n of neighbors(i)) { const t = tiles[n]; if (!t.revealed || t.power) s += t.power; }
  // count unrevealed enemies too (that's the point of the number)
  return s;
}
function flood(i) {
  const stack = [i];
  while (stack.length) {
    const k = stack.pop();
    for (const n of neighbors(k)) {
      const t = tiles[n];
      if (t.revealed) continue;
      if (t.power === 0) {
        t.revealed = true; t.anim = 1; revealedCount++;
        if (t.exit) checkExitReveal();
        if (t.loot) applyLoot(t);
        stack.push(n);
      }
    }
  }
  checkExitReveal();
}
function checkExitReveal() {
  if (!exitTile.revealed && revealedCount >= TOTAL * 0.5) {
    exitTile.revealed = true; exitTile.anim = 1;
    toast(exitLocked ? 'EXIT FOUND — DEFEAT THE BOSS' : 'EXIT REVEALED — REACH THE GREEN DOOR');
    beep(760, .12, 'sine', .035);
  }
}
function applyLoot(t) {
  if (!t.loot) return;
  const k = t.loot; t.loot = null;
  if (k === 'atk') { player.atk += 2; floaters.push({ x: 0, y: 0, text: 'ATK +2', life: 1.2, c: '#f87171' }); }
  if (k === 'shield') { player.shield += 8; floaters.push({ x: 0, y: 0, text: 'SHIELD +8', life: 1.2, c: '#60a5fa' }); }
  if (k === 'heal') { player.hp = Math.min(player.maxHp, player.hp + 22); floaters.push({ x: 0, y: 0, text: 'HP +22', life: 1.2, c: '#4ade80' }); }
  if (k === 'gold') { player.gold += 25; floaters.push({ x: 0, y: 0, text: '+25 GOLD', life: 1.2, c: '#facc15' }); }
  beep(880, .06, 'triangle', .025);
}
function reveal(i) {
  if (state !== 'playing') return;
  const t = tiles[i];
  if (t.revealed) {
    if (t.exit) tryExit();
    return;
  }
  if (t.exit) { toast(exitLocked ? 'The boss seals the exit.' : 'The exit is open!'); return; }
  t.revealed = true; t.anim = 1; revealedCount++;
  const x = gx + (i % N + 0.5) * ts, y = gy + ((i / N | 0) + 0.5) * ts;

  if (t.power > 0) {
    const raw = Math.max(0, t.power * 4 - player.atk);
    const absorbed = Math.min(player.shield, raw);
    player.shield -= absorbed;
    const dmg = raw - absorbed;
    player.hp -= dmg;
    shake = Math.min(14, 4 + t.power * 2);
    floaters.push({ x, y, text: dmg > 0 ? '-' + dmg + ' HP' : 'BLOCKED', life: 1, c: dmg > 0 ? '#f87171' : '#60a5fa' });
    burst(x, y, dmg > 0 ? '#ef4444' : '#60a5fa', 10);
    beep(dmg > 0 ? 130 : 300, .12, dmg > 0 ? 'sawtooth' : 'square', .035);
    if (t.boss) {
      exitLocked = false;
      toast('BOSS SLAIN — EXIT OPEN');
      player.gold += 100;
    }
    if (player.hp <= 0) { player.hp = 0; updateHud(); return gameOver(); }
  } else {
    applyLoot(t);
    flood(i);
  }
  checkExitReveal();
  updateHud();
}
function tryExit() {
  if (!exitTile.revealed) return;
  if (exitLocked) { toast('Defeat the boss to open the exit.'); return; }
  if (floor >= 5) return win();
  floor++;
  player.hp = Math.min(player.maxHp, player.hp + 15);
  player.shield += 4;
  genFloor();
  toast('FLOOR ' + floor + (floor === 5 ? ' — BOSS FLOOR' : ''));
  beep(600, .1, 'sine', .03);
}
function updateHud() {
  floorEl.textContent = 'FLOOR ' + floor + ' / 5';
  hpfill.style.width = clamp(player.hp / player.maxHp * 100, 0, 100) + '%';
  statsEl.textContent = `ATK ${player.atk} · SHIELD ${player.shield} · GOLD ${player.gold}`;
  leftEl.textContent = (TOTAL - revealedCount) + ' tiles';
}
function toast(m) { toastEl.textContent = m; toastEl.classList.add('on'); toastT = 2; }
function burst(x, y, color, n) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, Math.PI * 2), s = rand(30, 160);
    particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(.25, .6), color });
  }
}

/* ---------- input ---------- */
window.addEventListener('keydown', e => {
  if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(e.key)) e.preventDefault();
  const k = e.key.toLowerCase();
  if (k === 'r' && state !== 'playing') return start();
  if (state !== 'playing') { if (k === 'enter') start(); return; }
  if (k === 'arrowleft') cursor.x = clamp(cursor.x - 1, 0, N - 1);
  if (k === 'arrowright') cursor.x = clamp(cursor.x + 1, 0, N - 1);
  if (k === 'arrowup') cursor.y = clamp(cursor.y - 1, 0, N - 1);
  if (k === 'arrowdown') cursor.y = clamp(cursor.y + 1, 0, N - 1);
  if (k === 'enter' || k === ' ') reveal(idx(cursor.x, cursor.y));
});
function toLocal(e) { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * (W / r.width), y: (e.clientY - r.top) * (H / r.height) }; }
cv.addEventListener('pointermove', e => {
  const p = toLocal(e);
  const cx = Math.floor((p.x - gx) / ts), cy = Math.floor((p.y - gy) / ts);
  hover = inB(cx, cy) ? idx(cx, cy) : null;
  if (hover !== null) cursor = { x: cx, y: cy };
});
cv.addEventListener('pointerleave', () => hover = null);
cv.addEventListener('pointerdown', e => {
  const p = toLocal(e);
  const cx = Math.floor((p.x - gx) / ts), cy = Math.floor((p.y - gy) / ts);
  if (!inB(cx, cy)) return;
  cursor = { x: cx, y: cy };
  reveal(idx(cx, cy));
});
ovBtn.addEventListener('click', start);

/* ---------- draw ---------- */
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
const NUM_COLORS = ['#94a3b8', '#60a5fa', '#4ade80', '#facc15', '#fb923c', '#f87171', '#c084fc'];
function draw() {
  ctx.save();
  if (shake > 0) ctx.translate(rand(-shake, shake), rand(-shake, shake));
  ctx.fillStyle = '#0b0f17'; ctx.fillRect(-20, -20, W + 40, H + 40);
  // ambient
  const g = ctx.createRadialGradient(W / 2, H * 0.5, 40, W / 2, H * 0.5, Math.max(W, H) * 0.7);
  g.addColorStop(0, '#12203a'); g.addColorStop(1, '#0b0f17');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

  ctx.font = `${Math.floor(ts * 0.42)}px ui-monospace,monospace`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';

  for (let i = 0; i < TOTAL; i++) {
    const t = tiles[i];
    const x = gx + (i % N) * ts, y = gy + ((i / N) | 0) * ts;
    const pad = Math.max(1.5, ts * 0.05);
    if (t.anim > 0) t.anim = Math.max(0, t.anim - 0.06);
    const sc = 1 + t.anim * 0.12;

    ctx.save();
    ctx.translate(x + ts / 2, y + ts / 2); ctx.scale(sc, sc); ctx.translate(-ts / 2, -ts / 2);

    if (!t.revealed) {
      ctx.fillStyle = (hover === i) ? '#243654' : '#1a2537';
      rr(pad, pad, ts - pad * 2, ts - pad * 2, 5); ctx.fill();
      ctx.strokeStyle = (hover === i) ? '#5eead4' : '#2b3b57';
      ctx.lineWidth = (hover === i) ? 2 : 1; ctx.stroke();
      if (t.boss) {
        ctx.fillStyle = '#ef4444'; ctx.font = `bold ${ts * 0.3}px ui-sans-serif`;
        ctx.fillText('☠', ts / 2, ts / 2 + 1);
      }
    } else {
      ctx.fillStyle = t.exit ? '#052e2b' : '#0d1523';
      rr(pad, pad, ts - pad * 2, ts - pad * 2, 5); ctx.fill();
      ctx.strokeStyle = t.exit ? '#5eead4' : '#1e2b42'; ctx.lineWidth = 1; ctx.stroke();

      if (t.exit) {
        ctx.save();
        ctx.shadowColor = exitLocked ? '#ef4444' : '#5eead4';
        ctx.shadowBlur = exitLocked ? 8 : 16;
        ctx.fillStyle = exitLocked ? '#7f1d1d' : '#10b981';
        const dw = ts * 0.42, dh = ts * 0.5;
        rr(ts / 2 - dw / 2, ts / 2 - dh / 2, dw, dh, 3); ctx.fill();
        ctx.shadowBlur = 0;
        ctx.fillStyle = exitLocked ? '#fca5a5' : '#d1fae5';
        ctx.font = `bold ${ts * 0.26}px ui-sans-serif`;
        ctx.fillText(exitLocked ? '×' : '↑', ts / 2, ts / 2 + 1);
        ctx.restore();
      } else if (t.power > 0) {
        ctx.fillStyle = NUM_COLORS[Math.min(t.power, 6)];
        ctx.font = `bold ${Math.floor(ts * 0.46)}px ui-monospace,monospace`;
        ctx.fillText(t.power, ts / 2, ts / 2 + 1);
      } else if (t.loot) {
        const c = t.loot === 'atk' ? '#f87171' : t.loot === 'shield' ? '#60a5fa' : t.loot === 'heal' ? '#4ade80' : '#facc15';
        const ch = t.loot === 'atk' ? 'A' : t.loot === 'shield' ? 'S' : t.loot === 'heal' ? 'H' : 'G';
        ctx.fillStyle = c; ctx.beginPath(); ctx.arc(ts / 2, ts / 2, ts * 0.2, 0, 7); ctx.fill();
        ctx.fillStyle = '#0b0f17'; ctx.font = `bold ${ts * 0.24}px ui-monospace,monospace`;
        ctx.fillText(ch, ts / 2, ts / 2 + 1);
      }
    }
    ctx.restore();

    // keyboard cursor
    if (state === 'playing' && cursor.x === i % N && cursor.y === ((i / N) | 0)) {
      ctx.strokeStyle = '#ffffffaa'; ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.strokeRect(x + 2, y + 2, ts - 4, ts - 4);
      ctx.setLineDash([]);
    }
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
    ctx.globalAlpha = clamp(f.life, 0, 1); ctx.fillStyle = f.c || '#5eead4';
    ctx.font = 'bold 14px ui-monospace,monospace';
    ctx.fillText(f.text, f.x || W / 2, f.y || 120);
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

/* ---------- flow ---------- */
function start() { reset(); state = 'playing'; overlay.classList.add('hidden'); toast('FLOOR 1 — reveal tiles, find the exit'); }
function gameOver() {
  state = 'over';
  const best = Math.max(player.gold, Number(localStorage.getItem('dungeon-sweeper-best') || 0));
  try { localStorage.setItem('dungeon-sweeper-best', best); } catch (_) {}
  ovTitle.textContent = 'You Died';
  ovText.innerHTML = `Floor <b>${floor}</b> · Gold <b>${player.gold}</b> · Best <b>${best}</b><br>ATK reduces each encounter; SHIELD is a damage pool. Loot the safe tiles.`;
  ovBtn.textContent = 'Try Again';
  overlay.classList.remove('hidden');
}
function win() {
  state = 'win';
  const score = player.gold + 500;
  const best = Math.max(score, Number(localStorage.getItem('dungeon-sweeper-best') || 0));
  try { localStorage.setItem('dungeon-sweeper-best', best); } catch (_) {}
  ovTitle.textContent = 'Dungeon Cleared!';
  ovText.innerHTML = `All 5 floors cleared · Score <b>${score}</b> · Best <b>${best}</b><br>The boss is dead and the dungeon is yours.`;
  ovBtn.textContent = 'Run It Back';
  overlay.classList.remove('hidden');
}
function loop(t) {
  const dt = Math.min(0.033, (t - (loop.last || t)) / 1000 || 0.016);
  loop.last = t;
  if (state === 'playing') {
    elapsed += dt;
    shake = Math.max(0, shake - dt * 30);
    toastT -= dt; if (toastT <= 0) toastEl.classList.remove('on');
    for (const p of particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; }
    particles = particles.filter(p => p.life > 0);
    for (const f of floaters) { f.life -= dt; if (f.y) f.y -= 26 * dt; }
    floaters = floaters.filter(f => f.life > 0);
  }
  draw();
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