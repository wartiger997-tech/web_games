/* Stack Tower — one-button timing stacker with overhang trimming. */
(() => {
'use strict';

const cv = document.getElementById('game'), ctx = cv.getContext('2d');
const $ = id => document.getElementById(id);
const overlay = $('overlay'), ovTitle = $('ovTitle'), ovText = $('ovText'), ovBtn = $('ovBtn');
const scoreEl = $('score'), bestEl = $('best'), comboEl = $('combo'), toastEl = $('toast');

let W = 0, H = 0, DPR = 1;
function resize() {
  DPR = Math.min(2, devicePixelRatio || 1);
  W = innerWidth; H = innerHeight;
  cv.width = W * DPR; cv.height = H * DPR;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}
window.addEventListener('resize', resize);

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const rand = (a, b) => a + Math.random() * (b - a);
const BH = 30;               // block height
const BASE = () => H - 74;   // ground screen position at camera 0

let state = 'menu';
let blocks, moving, falling, camera, targetCam, score, best, combo, speed, dir;
let particles, shake, toastT, perfectFlash, dropping;

function reset() {
  blocks = [{ x: W / 2 - 90, w: 180 }];
  score = 0; combo = 0; camera = 0; targetCam = 0;
  particles = []; shake = 0; toastT = 0; perfectFlash = 0; dropping = false; falling = null;
  speed = 175; dir = 1;
  spawnMoving();
  best = Number(localStorage.getItem('stack-tower-best') || 0);
  updateHud();
}
function spawnMoving() {
  const w = blocks[blocks.length - 1].w;
  const fromLeft = Math.random() < 0.5;
  moving = { x: fromLeft ? 0 : W - w, w, dir: fromLeft ? 1 : -1 };
  dir = moving.dir;
  speed = Math.min(560, 175 + blocks.length * 7);
}
function updateHud() {
  scoreEl.textContent = score;
  bestEl.textContent = Math.max(best, score);
  comboEl.textContent = 'PERFECT ×' + combo;
}
function toast(m) { toastEl.textContent = m; toastEl.classList.add('on'); toastT = 1.2; }

function drop() {
  if (state !== 'playing' || dropping) return;
  const prev = blocks[blocks.length - 1];
  const left = Math.max(moving.x, prev.x);
  const right = Math.min(moving.x + moving.w, prev.x + prev.w);
  const overlap = right - left;

  if (overlap <= 0) {
    dropping = true;
    falling = { x: moving.x, w: moving.w, y: movingY(), vy: 0 };
    shake = 8;
    beep(120, .3, 'sawtooth', .04);
    return;
  }

  const perfect = Math.abs(moving.x - prev.x) <= 4;
  if (perfect) {
    combo++;
    score += 2 + combo;
    perfectFlash = 1;
    burstScreen(moving.x + moving.w / 2, movingY(), '#facc15', 16);
    toast('PERFECT ×' + combo);
    beep(880 + combo * 40, .08, 'triangle', .035);
  } else {
    combo = 0;
    beep(320, .05, 'square', .025);
    burstScreen(left + overlap / 2, movingY() + BH, '#5eead4', 6);
  }
  const nb = { x: perfect ? prev.x : left, w: perfect ? prev.w : overlap };
  blocks.push(nb);
  score++;
  updateHud();
  spawnMoving();
}
function movingY() { return BASE() + camera - (blocks.length + 1) * BH; }

function burstScreen(x, y, color, n) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, Math.PI * 2), s = rand(40, 200);
    particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40, life: rand(.3, .7), color });
  }
}

/* ---------- input ---------- */
window.addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (k === ' ' || k === 'arrowdown') { e.preventDefault(); drop(); }
  if (k === 'r' && state !== 'playing') start();
  if (k === 'enter' && state !== 'playing') start();
});
cv.addEventListener('pointerdown', e => { e.preventDefault(); drop(); });
ovBtn.addEventListener('click', start);

/* ---------- update ---------- */
function update(dt) {
  if (state === 'playing') {
    shake = Math.max(0, shake - dt * 30);
    toastT -= dt; if (toastT <= 0) toastEl.classList.remove('on');
    perfectFlash = Math.max(0, perfectFlash - dt * 2.5);

    if (dropping && falling) {
      falling.vy += 1400 * dt;
      falling.y += falling.vy * dt;
      if (falling.y > H + 80) { falling = null; gameOver(); }
    } else if (!dropping) {
      moving.x += moving.dir * speed * dt;
      if (moving.x < 0) { moving.x = 0; moving.dir = 1; }
      if (moving.x + moving.w > W) { moving.x = W - moving.w; moving.dir = -1; }
    }
    targetCam = Math.max(0, H * 0.4 - BASE() + (blocks.length + 1) * BH);
    camera += (targetCam - camera) * Math.min(1, dt * 6);
  }
  for (const p of particles) {
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 500 * dt; p.life -= dt;
  }
  particles = particles.filter(p => p.life > 0);
  updateHud();
}

/* ---------- draw ---------- */
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function drawBlock(x, y, w, h, hue, alpha = 1) {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = `hsl(${hue}, 62%, 52%)`;
  rr(x, y, w, h, 4); ctx.fill();
  ctx.fillStyle = `hsl(${hue}, 70%, 68%)`;
  rr(x, y, w, 7, 3); ctx.fill();
  ctx.fillStyle = '#00000022';
  ctx.fillRect(x, y + h - 5, w, 5);
  ctx.globalAlpha = 1;
}
function draw() {
  ctx.save();
  if (shake > 0) ctx.translate(rand(-shake, shake), rand(-shake, shake));
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#101a2c'); g.addColorStop(1, '#0a0f18');
  ctx.fillStyle = g; ctx.fillRect(-20, -20, W + 40, H + 40);

  // stars
  ctx.fillStyle = '#ffffff12';
  for (let i = 0; i < 40; i++) {
    const x = (i * 97.13) % W, y = (i * 57.7) % (H * 0.7);
    ctx.fillRect(x, y, 2, 2);
  }

  const groundY = BASE() + camera;
  // ground
  ctx.fillStyle = '#0d1524';
  ctx.fillRect(0, groundY + BH, W, H);
  ctx.strokeStyle = '#5eead455'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(0, groundY + BH); ctx.lineTo(W, groundY + BH); ctx.stroke();

  // placed blocks
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    const y = BASE() + camera - (i + 1) * BH;
    if (y > H + 40 || y < -60) continue;
    drawBlock(b.x, y, b.w, BH, (i * 9 + 190) % 360);
  }

  // moving / falling
  if (falling) {
    drawBlock(falling.x, falling.y, falling.w, BH, (blocks.length * 9 + 190) % 360, 0.9);
  } else if (!dropping && state === 'playing') {
    const y = movingY();
    ctx.save();
    ctx.shadowColor = '#5eead4'; ctx.shadowBlur = 16;
    drawBlock(moving.x, y, moving.w, BH, (blocks.length * 9 + 190) % 360);
    ctx.restore();
    // guide line
    ctx.strokeStyle = '#ffffff18'; ctx.setLineDash([4, 6]);
    ctx.beginPath(); ctx.moveTo(moving.x + moving.w / 2, y + BH); ctx.lineTo(moving.x + moving.w / 2, groundY + BH); ctx.stroke();
    ctx.setLineDash([]);
  }

  if (perfectFlash > 0) {
    ctx.fillStyle = `rgba(250,204,21,${perfectFlash * 0.12})`;
    ctx.fillRect(0, 0, W, H);
  }

  for (const p of particles) {
    ctx.globalAlpha = clamp(p.life * 2, 0, 1); ctx.fillStyle = p.color;
    ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
  }
  ctx.globalAlpha = 1;

  ctx.fillStyle = '#93a4c3'; ctx.font = '12px ui-monospace,monospace'; ctx.textAlign = 'center';
  if (state === 'playing' && !dropping) ctx.fillText('TAP / SPACE TO DROP', W / 2, H - 24);
  ctx.restore();
}
function loop(t) {
  const dt = Math.min(0.033, (t - (loop.last || t)) / 1000 || 0.016);
  loop.last = t;
  update(dt); draw();
  requestAnimationFrame(loop);
}

/* ---------- flow ---------- */
function start() { reset(); state = 'playing'; overlay.classList.add('hidden'); }
function gameOver() {
  state = 'over';
  best = Math.max(best, score);
  try { localStorage.setItem('stack-tower-best', best); } catch (_) {}
  updateHud();
  ovTitle.textContent = 'Tower Toppled';
  ovText.innerHTML = `Height <b>${score}</b> · Best <b>${best}</b> · Perfect streak <b>×${combo}</b><br>Only the overlap survives.`;
  ovBtn.textContent = 'Build Again';
  overlay.classList.remove('hidden');
  beep(90, .4, 'sawtooth', .05, 40);
}

/* ---------- audio ---------- */
let actx = null;
function unlockAudio() {
  if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (_) {} }
  if (actx && actx.state === 'suspended') actx.resume();
}
window.addEventListener('pointerdown', unlockAudio, { once: true });
window.addEventListener('keydown', unlockAudio, { once: true });
function beep(freq = 440, dur = .06, type = 'square', vol = .03, slideTo) {
  if (!actx) return;
  const t = actx.currentTime;
  const o = actx.createOscillator(), g = actx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  o.connect(g); g.connect(actx.destination);
  o.start(t); o.stop(t + dur + .02);
}

resize(); reset(); state = 'menu';
requestAnimationFrame(loop);
})();