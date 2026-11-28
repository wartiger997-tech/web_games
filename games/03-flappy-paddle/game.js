/* Flappy Paddle — Flappy Bird gravity + Pong wall paddles + pinball targets. */
(() => {
'use strict';

const cv = document.getElementById('game'), ctx = cv.getContext('2d');
const $ = id => document.getElementById(id);
const overlay = $('overlay'), ovTitle = $('ovTitle'), ovText = $('ovText'), ovBtn = $('ovBtn');
const levelEl = $('level'), scoreEl = $('score'), multEl = $('mult'), livesEl = $('lives'), toastEl = $('toast');

let W = 0, H = 0, DPR = 1;
function resize() {
  DPR = Math.min(2, devicePixelRatio || 1);
  W = innerWidth; H = innerHeight;
  cv.width = W * DPR; cv.height = H * DPR;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  if (ball) { ball.x = clamp(ball.x, 40, W - 40); }
}
window.addEventListener('resize', resize);

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const rand = (a, b) => a + Math.random() * (b - a);

let state = 'menu';
let ball, particles, floaters, spikes, targets, gateOpen;
let level, score, lives, mult, shake, toastT, invuln, elapsed, flapCd;
let leftY, rightY, targetY;
const GRAV = 980, FLAP = -365, MAXFALL = 720;

function reset() {
  level = 1; score = 0; lives = 3; mult = 1; shake = 0; toastT = 0; elapsed = 0;
  particles = []; floaters = [];
  targetY = H * 0.5; leftY = H * 0.5; rightY = H * 0.5;
  buildLevel();
  resetBall();
  updateHud();
}
function buildLevel() {
  spikes = []; targets = []; gateOpen = false;
  const nSpikes = 2 + Math.min(4, level);
  const nTargets = 3 + Math.min(3, level);
  const used = [];
  for (let i = 0; i < nSpikes; i++) {
    let y, tries = 0;
    do { y = rand(120, H - 140); tries++; } while (tries < 40 && used.some(u => Math.abs(u - y) < 90));
    used.push(y);
    spikes.push({ side: Math.random() < .5 ? 'L' : 'R', y, h: 34 });
  }
  for (let i = 0; i < nTargets; i++) {
    let y, tries = 0;
    do { y = rand(110, H - 130); tries++; } while (tries < 60 && (used.some(u => Math.abs(u - y) < 70) || targets.some(t => Math.abs(t.y - y) < 60)));
    used.push(y);
    targets.push({ side: i % 2 ? 'R' : 'L', y, alive: true, pulse: rand(0, 7) });
  }
}
function resetBall() {
  ball = { x: W / 2, y: H * 0.62, vx: rand(-70, 70), vy: -120, r: 9, trail: [] };
  invuln = 1.1; flapCd = 0;
}
function updateHud() {
  levelEl.textContent = 'LEVEL ' + level;
  scoreEl.textContent = score;
  multEl.textContent = '×' + mult;
  livesEl.textContent = '●'.repeat(Math.max(0, lives)) + '○'.repeat(Math.max(0, 3 - lives));
}
function toast(m) { toastEl.textContent = m; toastEl.classList.add('on'); toastT = 1.5; }

/* ---------- input ---------- */
const keys = new Set();
window.addEventListener('keydown', e => {
  if (['ArrowUp','ArrowDown',' '].includes(e.key)) e.preventDefault();
  keys.add(e.key.toLowerCase());
  if (e.key === ' ' && state === 'playing') flap();
  if (e.key.toLowerCase() === 'r' && state !== 'playing') start();
  if (e.key === 'Enter' && state !== 'playing') start();
});
window.addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
function toLocal(e) { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * (W / r.width), y: (e.clientY - r.top) * (H / r.height) }; }
cv.addEventListener('pointermove', e => { if (state === 'playing') targetY = toLocal(e).y; });
cv.addEventListener('pointerdown', e => {
  if (state === 'playing') { targetY = toLocal(e).y; flap(); }
});
ovBtn.addEventListener('click', start);
function flap() {
  if (state !== 'playing' || flapCd > 0) return;
  ball.vy = FLAP; flapCd = 0.07;
  burst(ball.x, ball.y + 8, '#5eead4', 4);
  beep(620, .04, 'sine', .025);
}

/* ---------- update ---------- */
function step(dt) {
  if (state !== 'playing') return;
  elapsed += dt; shake = Math.max(0, shake - dt * 30);
  invuln = Math.max(0, invuln - dt); flapCd = Math.max(0, flapCd - dt);
  toastT -= dt; if (toastT <= 0) toastEl.classList.remove('on');

  // paddles
  if (keys.has('w')) targetY -= 520 * dt;
  if (keys.has('s')) targetY += 520 * dt;
  targetY = clamp(targetY, 70, H - 40);
  leftY += (targetY - leftY) * Math.min(1, dt * 16);
  const aiTarget = ball.y + Math.sin(elapsed * 1.7) * 26;
  const aiSpeed = 250 + level * 12;
  rightY += clamp(aiTarget - rightY, -aiSpeed * dt, aiSpeed * dt);
  rightY = clamp(rightY, 70, H - 40);

  // ball
  ball.vy = Math.min(MAXFALL, ball.vy + GRAV * dt);
  ball.x += ball.vx * dt; ball.y += ball.vy * dt;
  ball.trail.push({ x: ball.x, y: ball.y });
  if (ball.trail.length > 12) ball.trail.shift();

  const LW = 16, RW = W - 30, PW = 14, PH = 88;

  // side walls (behind the paddles)
  if (ball.x - ball.r < 6) { ball.x = 6 + ball.r; ball.vx = Math.abs(ball.vx); }
  if (ball.x + ball.r > W - 6) { ball.x = W - 6 - ball.r; ball.vx = -Math.abs(ball.vx); }

  // left paddle
  if (ball.vx < 0 && ball.x - ball.r <= LW + PW && ball.x > LW - 14 && Math.abs(ball.y - leftY) < PH / 2 + ball.r) {
    ball.x = LW + PW + ball.r;
    ball.vx = Math.abs(ball.vx) * 1.03 + 8;
    ball.vy += (ball.y - leftY) * 2.4;
    paddleHit(ball.x, ball.y, '#5eead4');
  }
  // right paddle
  if (ball.vx > 0 && ball.x + ball.r >= RW && ball.x < RW + PW + 14 && Math.abs(ball.y - rightY) < PH / 2 + ball.r) {
    ball.x = RW - ball.r;
    ball.vx = -Math.abs(ball.vx) * 1.03 - 8;
    ball.vy += (ball.y - rightY) * 2.4;
    paddleHit(ball.x, ball.y, '#c084fc');
  }
  // speed clamp
  const sp = Math.hypot(ball.vx, ball.vy);
  if (sp > 780) { ball.vx = ball.vx / sp * 780; ball.vy = ball.vy / sp * 780; }
  if (Math.abs(ball.vx) < 150) ball.vx = Math.sign(ball.vx || 1) * 150;

  // spikes
  if (invuln <= 0) {
    for (const s of spikes) {
      const nearX = s.side === 'L' ? ball.x - ball.r < 44 : ball.x + ball.r > W - 44;
      if (nearX && Math.abs(ball.y - s.y) < s.h / 2 + ball.r * 0.6) {
        loseLife('SPIKED!'); return;
      }
    }
  }

  // targets
  for (const t of targets) {
    if (!t.alive) continue;
    t.pulse += dt * 4;
    const tx = t.side === 'L' ? 36 : W - 36;
    if (Math.hypot(ball.x - tx, ball.y - t.y) < ball.r + 15) {
      t.alive = false;
      const pts = 50 * mult;
      score += pts;
      floaters.push({ x: tx, y: t.y, text: '+' + pts, life: 0.9 });
      burst(tx, t.y, '#facc15', 16);
      beep(880, .09, 'triangle', .035);
      shake = 5;
      if (targets.every(o => !o.alive)) {
        gateOpen = true; toast('GATE OPEN — FLY UP!');
        beep(1040, .18, 'sine', .04);
      }
      updateHud();
    }
  }

  // gate / top
  if (ball.y - ball.r < 54) {
    if (gateOpen && Math.abs(ball.x - W / 2) < 62) { levelClear(); return; }
    ball.y = 54 + ball.r; ball.vy = Math.abs(ball.vy) * 0.7;
  }

  // bottom
  if (ball.y - ball.r > H + 20) { loseLife('FELL!'); return; }

  // particles
  for (const p of particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 200 * dt; p.life -= dt; }
  particles = particles.filter(p => p.life > 0);
  for (const f of floaters) { f.y -= 40 * dt; f.life -= dt; }
  floaters = floaters.filter(f => f.life > 0);
}
function paddleHit(x, y, color) {
  mult = Math.min(9, mult + 1);
  score += 5 * mult;
  burst(x, y, color, 8);
  floaters.push({ x, y: y - 14, text: '×' + mult, life: 0.7 });
  beep(360 + mult * 40, .05, 'square', .03);
  updateHud();
}
function loseLife(msg) {
  lives--; mult = 1; shake = 12;
  burst(ball.x, ball.y, '#ef4444', 20);
  beep(110, .3, 'sawtooth', .045);
  updateHud();
  if (lives <= 0) return gameOver();
  resetBall(); toast(msg + ' — ' + lives + ' left');
}
function levelClear() {
  score += 300; lives = Math.min(5, lives + 1);
  level++; buildLevel(); resetBall(); updateHud();
  toast('LEVEL ' + level + '  +300');
  beep(700, .1, 'sine', .04);
  setTimeout(() => beep(980, .16, 'sine', .04), 110);
}
function burst(x, y, color, n) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, Math.PI * 2), s = rand(40, 200);
    particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(.25, .6), color });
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
  g.addColorStop(0, '#101a2c'); g.addColorStop(1, '#0a0f18');
  ctx.fillStyle = g; ctx.fillRect(-20, -20, W + 40, H + 40);

  // moving shaft stripes
  ctx.strokeStyle = '#ffffff06'; ctx.lineWidth = 2;
  const off = (elapsed * 90) % 60;
  for (let y = -60 + off; y < H; y += 60) {
    ctx.beginPath(); ctx.moveTo(50, y); ctx.lineTo(W - 50, y); ctx.stroke();
  }
  // walls
  ctx.fillStyle = '#0d1524'; ctx.fillRect(0, 0, 44, H); ctx.fillRect(W - 44, 0, 44, H);
  ctx.strokeStyle = '#22304a'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(44, 0); ctx.lineTo(44, H); ctx.moveTo(W - 44, 0); ctx.lineTo(W - 44, H); ctx.stroke();

  // gate
  const gx = W / 2 - 62, gw = 124;
  ctx.fillStyle = gateOpen ? '#5eead422' : '#1e293b';
  ctx.strokeStyle = gateOpen ? '#5eead4' : '#334155';
  ctx.lineWidth = 2;
  rr(gx, 8, gw, 46, 8); ctx.fill(); ctx.stroke();
  if (gateOpen) {
    ctx.save(); ctx.shadowColor = '#5eead4'; ctx.shadowBlur = 22;
    ctx.fillStyle = '#5eead4';
    ctx.font = 'bold 13px ui-monospace,monospace'; ctx.textAlign = 'center';
    ctx.fillText('EXIT', W / 2, 37); ctx.restore();
    // up arrows
    ctx.globalAlpha = 0.5 + Math.sin(elapsed * 6) * 0.3;
    ctx.fillText('▲ ▲ ▲', W / 2, 70); ctx.globalAlpha = 1;
  } else {
    ctx.fillStyle = '#64748b'; ctx.font = 'bold 12px ui-monospace,monospace'; ctx.textAlign = 'center';
    ctx.fillText('LOCKED', W / 2, 36);
    ctx.fillStyle = '#334155';
    for (let i = 0; i < 3; i++) ctx.fillRect(gx + 14 + i * 36, 44, 8, 8);
  }

  // spikes
  for (const s of spikes) {
    const x = s.side === 'L' ? 44 : W - 44;
    const dir = s.side === 'L' ? 1 : -1;
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.moveTo(x, s.y - s.h / 2);
    ctx.lineTo(x + dir * 26, s.y);
    ctx.lineTo(x, s.y + s.h / 2);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#fca5a5'; ctx.lineWidth = 1; ctx.stroke();
  }

  // targets
  for (const t of targets) {
    if (!t.alive) continue;
    const x = t.side === 'L' ? 36 : W - 36;
    const p = 1 + Math.sin(t.pulse) * 0.12;
    ctx.save(); ctx.translate(x, t.y); ctx.rotate(Math.PI / 4); ctx.scale(p, p);
    ctx.shadowColor = '#facc15'; ctx.shadowBlur = 16;
    ctx.fillStyle = '#facc15'; ctx.fillRect(-10, -10, 20, 20);
    ctx.shadowBlur = 0; ctx.fillStyle = '#0b0f17'; ctx.fillRect(-4, -4, 8, 8);
    ctx.restore();
  }

  // paddles
  drawPaddle(16, leftY, '#5eead4');
  drawPaddle(W - 30, rightY, '#c084fc');

  // particles
  for (const p of particles) {
    ctx.globalAlpha = clamp(p.life * 2, 0, 1); ctx.fillStyle = p.color;
    ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
  }
  ctx.globalAlpha = 1;

  // ball trail
  for (let i = 0; i < ball.trail.length; i++) {
    const t = ball.trail[i];
    ctx.globalAlpha = (i / ball.trail.length) * 0.3;
    ctx.fillStyle = '#5eead4';
    ctx.beginPath(); ctx.arc(t.x, t.y, ball.r * (i / ball.trail.length), 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.save();
  if (invuln > 0 && Math.floor(invuln * 14) % 2) ctx.globalAlpha = 0.35;
  ctx.shadowColor = '#ffffff'; ctx.shadowBlur = 16; ctx.fillStyle = '#f8fafc';
  ctx.beginPath(); ctx.arc(ball.x, ball.y, ball.r, 0, 7); ctx.fill();
  ctx.restore();

  // floaters
  ctx.textAlign = 'center';
  for (const f of floaters) {
    ctx.globalAlpha = clamp(f.life, 0, 1); ctx.fillStyle = '#facc15';
    ctx.font = 'bold 15px ui-monospace,monospace'; ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}
function drawPaddle(x, y, color) {
  ctx.save();
  ctx.shadowColor = color; ctx.shadowBlur = 18;
  ctx.fillStyle = color;
  rr(x, y - 44, 14, 88, 7); ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#ffffff55';
  rr(x + 3, y - 40, 4, 80, 2); ctx.fill();
  ctx.restore();
}

/* ---------- flow ---------- */
function start() { reset(); state = 'playing'; overlay.classList.add('hidden'); toast('LEVEL 1 — smash the targets'); }
function gameOver() {
  state = 'over';
  const best = Math.max(score, Number(localStorage.getItem('flappy-paddle-best') || 0));
  try { localStorage.setItem('flappy-paddle-best', best); } catch (_) {}
  ovTitle.textContent = 'Game Over';
  ovText.innerHTML = `Level <b>${level}</b> · Score <b>${score}</b> · Best <b>${best}</b><br>Bounce off paddles to raise the multiplier, then clear every target.`;
  ovBtn.textContent = 'Play Again';
  overlay.classList.remove('hidden');
}
function loop(t) {
  const dt = Math.min(0.033, (t - (loop.last || t)) / 1000 || 0.016);
  loop.last = t;
  step(dt); draw();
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