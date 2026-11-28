/* Merge Breaker — Suika-style merge physics inside an Arkanoid shell.
   Blocks never break on impact: equal values fuse, 2048 detonates. */
(() => {
'use strict';

const cv = document.getElementById('game'), ctx = cv.getContext('2d');
const $ = id => document.getElementById(id);
const overlay = $('overlay'), ovTitle = $('ovTitle'), ovText = $('ovText'), ovBtn = $('ovBtn');
const levelEl = $('level'), scoreEl = $('score'), livesEl = $('lives'), toastEl = $('toast');

let W = 0, H = 0, DPR = 1;
function resize() {
  DPR = Math.min(2, devicePixelRatio || 1);
  W = innerWidth; H = innerHeight;
  cv.width = W * DPR; cv.height = H * DPR;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  if (paddle) { paddle.y = H - 46; paddle.x = clamp(paddle.x, paddle.w / 2, W - paddle.w / 2); }
}
window.addEventListener('resize', resize);

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const rand = (a, b) => a + Math.random() * (b - a);
const COLORS = {
  2: '#3b82f6', 4: '#22c55e', 8: '#eab308', 16: '#f97316', 32: '#ef4444',
  64: '#a855f7', 128: '#ec4899', 256: '#06b6d4', 512: '#14b8a6',
  1024: '#f59e0b', 2048: '#f8fafc'
};
const colorOf = v => COLORS[v] || '#f8fafc';
const radiusOf = v => 17 + Math.log2(v) * 1.7;

let state = 'menu';
let paddle, ball, blocks, particles, floaters;
let score, lives, level, shake, levelClearT, toastT, stuck, launchAngle;

function reset() {
  score = 0; lives = 3; level = 1; shake = 0; levelClearT = 0; toastT = 0;
  particles = []; floaters = [];
  paddle = { x: W / 2, y: H - 46, w: clamp(W * 0.18, 84, 130), h: 12, target: W / 2 };
  resetBall();
  spawnLevel();
  updateHud();
}
function resetBall() {
  stuck = true; launchAngle = -Math.PI / 2;
  ball = { x: paddle.x, y: paddle.y - 14, vx: 0, vy: 0, r: 8, speed: 400 + level * 12, trail: [] };
}
function spawnLevel() {
  blocks = [];
  const cols = clamp(Math.floor((W - 30) / 68), 4, 8);
  const rows = 3 + Math.min(3, Math.floor(level / 2));
  const spacing = 64;
  const startX = W / 2 - (cols - 1) * spacing / 2;
  const pool = level < 3 ? [2, 2, 2, 4, 4, 8] : level < 6 ? [2, 4, 4, 8, 8, 16] : [4, 8, 8, 16, 16, 32];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (Math.random() < 0.12 && r > 0) continue;
      const v = pool[(Math.random() * pool.length) | 0];
      blocks.push({
        x: startX + c * spacing + rand(-4, 4), y: 96 + r * spacing + rand(-4, 4),
        vx: rand(-14, 14), vy: rand(-6, 6), v, r: radiusOf(v), lock: 0, flash: 0, dead: false
      });
    }
  }
}
function updateHud() {
  levelEl.textContent = 'LEVEL ' + level;
  scoreEl.textContent = score.toLocaleString();
  livesEl.textContent = '●'.repeat(Math.max(0, lives)) + '○'.repeat(Math.max(0, 3 - lives));
}
function toast(msg) { toastEl.textContent = msg; toastEl.classList.add('on'); toastT = 1.5; }

/* ---------- input ---------- */
const keys = new Set();
let pointerX = W / 2, pointerActive = false;
function toLocal(e) { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * (W / r.width), y: (e.clientY - r.top) * (H / r.height) }; }
window.addEventListener('keydown', e => {
  if (['ArrowLeft','ArrowRight',' '].includes(e.key)) e.preventDefault();
  keys.add(e.key.toLowerCase());
  if (e.key === ' ' && state === 'playing') launch();
  if (e.key.toLowerCase() === 'r') { if (state !== 'playing') start(); }
  if (e.key === 'Enter' && state !== 'playing') start();
});
window.addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
cv.addEventListener('pointermove', e => { const p = toLocal(e); pointerX = p.x; pointerActive = true; if (state === 'playing') paddle.target = p.x; });
cv.addEventListener('pointerdown', e => {
  const p = toLocal(e); pointerX = p.x; pointerActive = true;
  if (state === 'playing') { paddle.target = p.x; launch(); }
});
ovBtn.addEventListener('click', start);

function launch() {
  if (!stuck || state !== 'playing') return;
  stuck = false;
  const speed = ball.speed;
  ball.vx = Math.cos(launchAngle) * speed;
  ball.vy = Math.sin(launchAngle) * speed;
  beep(520, .05, 'square', .03);
}

/* ---------- physics ---------- */
function step(dt) {
  if (state !== 'playing') return;
  shake = Math.max(0, shake - dt * 26);
  toastT -= dt; if (toastT <= 0) toastEl.classList.remove('on');

  // paddle
  if (keys.has('arrowleft') || keys.has('a')) paddle.target -= 620 * dt;
  if (keys.has('arrowright') || keys.has('d')) paddle.target += 620 * dt;
  paddle.target = clamp(paddle.target, paddle.w / 2, W - paddle.w / 2);
  paddle.x += (paddle.target - paddle.x) * Math.min(1, dt * 18);

  if (stuck) {
    ball.x = paddle.x; ball.y = paddle.y - 14;
    if (pointerActive) launchAngle = clamp(-Math.PI / 2 + (pointerX - paddle.x) / (W * 0.5) * 0.9, -Math.PI + 0.35, -0.35);
    ball.trail.length = 0;
    return;
  }

  // ball
  ball.trail.push({ x: ball.x, y: ball.y });
  if (ball.trail.length > 10) ball.trail.shift();
  ball.x += ball.vx * dt; ball.y += ball.vy * dt;

  if (ball.x - ball.r < 0) { ball.x = ball.r; ball.vx = Math.abs(ball.vx); beep(300, .03, 'sine', .02); }
  if (ball.x + ball.r > W) { ball.x = W - ball.r; ball.vx = -Math.abs(ball.vx); beep(300, .03, 'sine', .02); }
  if (ball.y - ball.r < 54) { ball.y = 54 + ball.r; ball.vy = Math.abs(ball.vy); }

  // paddle collision
  if (ball.vy > 0 && ball.y + ball.r >= paddle.y && ball.y - ball.r <= paddle.y + paddle.h &&
      ball.x >= paddle.x - paddle.w / 2 - ball.r && ball.x <= paddle.x + paddle.w / 2 + ball.r) {
    const off = clamp((ball.x - paddle.x) / (paddle.w / 2), -1, 1);
    const ang = -Math.PI / 2 + off * 1.05;
    const sp = Math.min(760, Math.hypot(ball.vx, ball.vy) * 1.02 + 4);
    ball.vx = Math.cos(ang) * sp; ball.vy = Math.sin(ang) * sp;
    ball.y = paddle.y - ball.r - 1;
    beep(420 + Math.abs(off) * 200, .04, 'square', .025);
    burst(ball.x, paddle.y, '#5eead4', 5);
  }

  // blocks physics
  for (const b of blocks) {
    b.lock = Math.max(0, b.lock - dt); b.flash = Math.max(0, b.flash - dt);
    b.vy += 95 * dt;
    b.vx *= 0.999; b.vy *= 0.999;
    b.x += b.vx * dt; b.y += b.vy * dt;
    const floor = H * 0.74 - b.r;
    if (b.y > floor) { b.y = floor; b.vy = -Math.abs(b.vy) * 0.42; b.vx *= 0.92; }
    if (b.x - b.r < 0) { b.x = b.r; b.vx = Math.abs(b.vx) * 0.6; }
    if (b.x + b.r > W) { b.x = W - b.r; b.vx = -Math.abs(b.vx) * 0.6; }
    if (b.y - b.r < 56) { b.y = 56 + b.r; b.vy = Math.abs(b.vy) * 0.5; }
  }

  // block-block collisions + merges
  for (let i = 0; i < blocks.length; i++) {
    const a = blocks[i]; if (a.dead) continue;
    for (let j = i + 1; j < blocks.length; j++) {
      const b = blocks[j]; if (b.dead) continue;
      let dx = b.x - a.x, dy = b.y - a.y;
      let d = Math.hypot(dx, dy) || 0.001;
      const min = (a.r + b.r) * 0.92;
      if (d >= min) continue;
      if (a.v === b.v && a.v < 2048 && a.lock <= 0 && b.lock <= 0) {
        merge(a, b); break;
      }
      dx /= d; dy /= d;
      const overlap = min - d;
      a.x -= dx * overlap * 0.5; a.y -= dy * overlap * 0.5;
      b.x += dx * overlap * 0.5; b.y += dy * overlap * 0.5;
      const p = (a.vx - b.vx) * dx + (a.vy - b.vy) * dy;
      if (p > 0) {
        a.vx -= p * dx * 0.85; a.vy -= p * dy * 0.85;
        b.vx += p * dx * 0.85; b.vy += p * dy * 0.85;
      }
      a.flash = b.flash = 0.08;
    }
  }

  // ball-block collisions
  for (const b of blocks) {
    if (b.dead) continue;
    const dx = ball.x - b.x, dy = ball.y - b.y;
    const d = Math.hypot(dx, dy) || 0.001;
    const min = ball.r + b.r * 0.92;
    if (d < min) {
      const nx = dx / d, ny = dy / d;
      ball.x = b.x + nx * min; ball.y = b.y + ny * min;
      const dot = ball.vx * nx + ball.vy * ny;
      if (dot < 0) {
        ball.vx -= 2 * dot * nx; ball.vy -= 2 * dot * ny;
        b.vx -= nx * 26; b.vy -= ny * 26;
        b.flash = 0.1;
        beep(240 + b.v * 0.6, .03, 'triangle', .02);
        burst(ball.x, ball.y, colorOf(b.v), 3);
      }
    }
  }

  blocks = blocks.filter(b => !b.dead);

  // ball lost
  if (ball.y - ball.r > H + 30) {
    lives--; updateHud(); shake = 10;
    beep(120, .25, 'sawtooth', .04);
    if (lives <= 0) return gameOver();
    resetBall(); toast('BALL LOST — ' + lives + ' left');
  }

  // particles / floaters
  for (const p of particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 240 * dt; p.life -= dt; }
  particles = particles.filter(p => p.life > 0);
  for (const f of floaters) { f.y -= 34 * dt; f.life -= dt; }
  floaters = floaters.filter(f => f.life > 0);

  // level clear
  if (blocks.length === 0 && levelClearT <= 0) {
    levelClearT = 1.2; score += 500; lives = Math.min(5, lives + 1); updateHud();
    toast('LEVEL CLEAR +500');
  }
  if (levelClearT > 0) {
    levelClearT -= dt;
    if (levelClearT <= 0) { level++; spawnLevel(); resetBall(); updateHud(); toast('LEVEL ' + level); }
  }
}

function merge(a, b) {
  a.dead = b.dead = true;
  const v = a.v * 2;
  const nb = {
    x: (a.x + b.x) / 2, y: (a.y + b.y) / 2,
    vx: (a.vx + b.vx) / 2, vy: (a.vy + b.vy) / 2 - 30,
    v, r: radiusOf(v), lock: 0.14, flash: 0.2, dead: false
  };
  score += v; updateHud();
  floaters.push({ x: nb.x, y: nb.y, text: '+' + v, life: 0.8 });
  burst(nb.x, nb.y, colorOf(v), 12);
  beep(300 + Math.log2(v) * 55, .07, 'triangle', .03);
  if (v >= 2048) explode(nb);
  else blocks.push(nb);
}

function explode(b) {
  b.dead = true;
  score += 2048; shake = 16;
  toast('2048 DETONATION!');
  burst(b.x, b.y, '#ffffff', 40);
  beep(90, .4, 'sawtooth', .05);
  const queue = [b];
  const hit = new Set();
  while (queue.length) {
    const src = queue.shift();
    for (const o of blocks) {
      if (o.dead || hit.has(o)) continue;
      if (Math.hypot(o.x - src.x, o.y - src.y) < 120 + o.r) {
        hit.add(o); o.dead = true;
        score += o.v;
        burst(o.x, o.y, colorOf(o.v), 10);
        if (o.v >= 512) queue.push(o);
      }
    }
  }
  updateHud();
}

function burst(x, y, color, n) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, Math.PI * 2), s = rand(40, 220);
    particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(.25, .65), color });
  }
}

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

  // danger line
  ctx.strokeStyle = '#ef444433'; ctx.setLineDash([6, 8]); ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(0, H * 0.74); ctx.lineTo(W, H * 0.74); ctx.stroke(); ctx.setLineDash([]);

  // blocks
  for (const b of blocks) {
    const s = b.r * 2;
    ctx.save();
    ctx.shadowColor = colorOf(b.v); ctx.shadowBlur = b.flash > 0 ? 22 : 8;
    ctx.fillStyle = b.flash > 0 ? '#ffffff' : colorOf(b.v);
    rr(b.x - b.r, b.y - b.r, s, s, 8); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#00000022';
    rr(b.x - b.r + 3, b.y - b.r + 3, s - 6, s * 0.42, 6); ctx.fill();
    ctx.fillStyle = b.v >= 1024 ? '#0b0f17' : '#0b0f17cc';
    ctx.font = `bold ${Math.max(12, b.r * 0.72)}px ui-monospace,monospace`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(b.v, b.x, b.y + 1);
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
    ctx.globalAlpha = clamp(f.life, 0, 1); ctx.fillStyle = '#5eead4';
    ctx.font = 'bold 15px ui-monospace,monospace'; ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;

  // paddle
  ctx.save();
  ctx.shadowColor = '#5eead4'; ctx.shadowBlur = 16;
  ctx.fillStyle = '#5eead4';
  rr(paddle.x - paddle.w / 2, paddle.y, paddle.w, paddle.h, 6); ctx.fill();
  ctx.restore();

  // ball + trail
  if (stuck) {
    ctx.strokeStyle = '#5eead455'; ctx.setLineDash([4, 7]); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(ball.x, ball.y);
    ctx.lineTo(ball.x + Math.cos(launchAngle) * 120, ball.y + Math.sin(launchAngle) * 120);
    ctx.stroke(); ctx.setLineDash([]);
  } else {
    for (let i = 0; i < ball.trail.length; i++) {
      const t = ball.trail[i];
      ctx.globalAlpha = (i / ball.trail.length) * 0.35;
      ctx.fillStyle = '#5eead4';
      ctx.beginPath(); ctx.arc(t.x, t.y, ball.r * (i / ball.trail.length), 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  ctx.save();
  ctx.shadowColor = '#ffffff'; ctx.shadowBlur = 18; ctx.fillStyle = '#f8fafc';
  ctx.beginPath(); ctx.arc(ball.x, ball.y, ball.r, 0, 7); ctx.fill();
  ctx.restore();

  ctx.fillStyle = '#93a4c3'; ctx.font = '12px ui-monospace,monospace'; ctx.textAlign = 'center';
  if (stuck && state === 'playing') ctx.fillText('CLICK / TAP TO LAUNCH', W / 2, H - 16);
  ctx.restore();
}

/* ---------- flow ---------- */
function start() {
  reset(); state = 'playing'; overlay.classList.add('hidden');
  toast('LEVEL 1 — merge to 2048');
}
function gameOver() {
  state = 'over';
  const best = Math.max(score, Number(localStorage.getItem('merge-breaker-best') || 0));
  try { localStorage.setItem('merge-breaker-best', best); } catch (_) {}
  ovTitle.textContent = 'Game Over';
  ovText.innerHTML = `Level <b>${level}</b> · Score <b>${score.toLocaleString()}</b> · Best <b>${best.toLocaleString()}</b><br>Equal blocks merge. 2048 clears everything nearby.`;
  ovBtn.textContent = 'Play Again';
  overlay.classList.remove('hidden');
}
function loop(t) {
  const dt = Math.min(0.033, (t - (loop.last || t)) / 1000 || 0.016);
  loop.last = t;
  const sub = 3;
  for (let i = 0; i < sub; i++) step(dt / sub);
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