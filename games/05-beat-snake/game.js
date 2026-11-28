/* Beat Snake — grid snake that advances exactly one tile per musical beat. */
(() => {
'use strict';

const cv = document.getElementById('game'), ctx = cv.getContext('2d');
const $ = id => document.getElementById(id);
const overlay = $('overlay'), ovTitle = $('ovTitle'), ovText = $('ovText'), ovBtn = $('ovBtn');
const scoreEl = $('score'), multEl = $('mult'), toastEl = $('toast'), dashBtn = $('dashBtn');
const dots = [...document.querySelectorAll('#beatdots i')], dashfill = $('dashfill');

const COLS = 20, ROWS = 20;
let W = 0, H = 0, DPR = 1, cell = 24, ox = 0, oy = 0;
function resize() {
  DPR = Math.min(2, devicePixelRatio || 1);
  W = innerWidth; H = innerHeight;
  cv.width = W * DPR; cv.height = H * DPR;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  layout();
}
function layout() {
  cell = Math.floor(Math.min((W - 26) / COLS, (H - 150) / ROWS));
  cell = Math.max(10, cell);
  ox = W / 2 - COLS * cell / 2;
  oy = H * 0.54 - ROWS * cell / 2;
}
window.addEventListener('resize', resize);

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const rand = (a, b) => a + Math.random() * (b - a);
const key = (x, y) => x + ',' + y;

let state = 'menu';
let snake, dir, dirQueue, food, hazards, score, foods, interval, beatIndex, nextStep, lastStep;
let dashCooldown, dashUntil, particles, floaters, shake, toastT, elapsed, started;

function now() { return actx ? actx.currentTime : performance.now() / 1000; }

function reset() {
  snake = [{ x: 8, y: 10 }, { x: 7, y: 10 }, { x: 6, y: 10 }];
  dir = { x: 1, y: 0 }; dirQueue = [];
  hazards = []; score = 0; foods = 0; interval = 0.52; beatIndex = 0;
  dashCooldown = 0; dashUntil = 0; particles = []; floaters = []; shake = 0; toastT = 0; elapsed = 0;
  spawnFood();
  addHazard(); addHazard();
  updateHud();
}
function spawnFood() {
  let x, y, tries = 0;
  do {
    x = (Math.random() * COLS) | 0; y = (Math.random() * ROWS) | 0; tries++;
  } while (tries < 500 && (snake.some(s => s.x === x && s.y === y) || hazards.some(h => h.x === x && h.y === y)));
  food = { x, y, pulse: 0 };
}
function addHazard() {
  if (hazards.length >= 8) return;
  let x, y, tries = 0;
  do {
    x = (Math.random() * COLS) | 0; y = (Math.random() * ROWS) | 0; tries++;
  } while (tries < 300 && (snake.some(s => s.x === x && s.y === y) || hazards.some(h => h.x === x && h.y === y) || (food && food.x === x && food.y === y)));
  hazards.push({ x, y, spin: rand(0, 6) });
}
function updateHud() {
  scoreEl.textContent = score;
  const mult = 1 + Math.floor(foods / 5);
  multEl.textContent = '×' + mult + ' · ' + Math.round(60 / interval) + ' BPM';
  dashfill.style.width = (dashCooldown <= 0 ? 100 : (1 - dashCooldown / 8) * 100) + '%';
}
function toast(m) { toastEl.textContent = m; toastEl.classList.add('on'); toastT = 1.4; }

/* ---------- audio ---------- */
let actx = null;
function unlockAudio() {
  if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (_) {} }
  if (actx && actx.state === 'suspended') actx.resume();
}
window.addEventListener('pointerdown', unlockAudio, { once: true });
window.addEventListener('keydown', unlockAudio, { once: true });
function tone(freq, dur, type, vol, slideTo) {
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
function kick() { tone(150, .13, 'sine', .16, 45); }
function hat() { tone(7000, .02, 'square', .012); }
function bass(i) { tone([55, 55, 65.4, 49][i % 4], .18, 'triangle', .05); }

/* ---------- input ---------- */
function turn(nx, ny) {
  if (state !== 'playing') return;
  const last = dirQueue.length ? dirQueue[dirQueue.length - 1] : dir;
  if (nx === -last.x && ny === -last.y) return;
  if (nx === last.x && ny === last.y) return;
  if (dirQueue.length < 2) dirQueue.push({ x: nx, y: ny });
}
window.addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (['arrowup','arrowdown','arrowleft','arrowright',' '].includes(k)) e.preventDefault();
  if (k === 'r' && state !== 'playing') return start();
  if (state !== 'playing') { if (k === 'enter') start(); return; }
  if (k === 'arrowup' || k === 'w') turn(0, -1);
  if (k === 'arrowdown' || k === 's') turn(0, 1);
  if (k === 'arrowleft' || k === 'a') turn(-1, 0);
  if (k === 'arrowright' || k === 'd') turn(1, 0);
  if (k === ' ') dash();
});
dashBtn.addEventListener('click', dash);
ovBtn.addEventListener('click', start);

let touchStart = null;
cv.addEventListener('pointerdown', e => { touchStart = { x: e.clientX, y: e.clientY }; });
cv.addEventListener('pointerup', e => {
  if (!touchStart || state !== 'playing') { touchStart = null; return; }
  const dx = e.clientX - touchStart.x, dy = e.clientY - touchStart.y;
  if (Math.hypot(dx, dy) < 22) dash();
  else if (Math.abs(dx) > Math.abs(dy)) turn(Math.sign(dx), 0);
  else turn(0, Math.sign(dy));
  touchStart = null;
});

function canDash() {
  if (dashCooldown > 0) return false;
  const until = nextStep - now();
  return beatIndex % 4 === 0 || (beatIndex % 4 === 3 && until < 0.2);
}
function dash() {
  if (state !== 'playing' || !canDash()) {
    if (state === 'playing') toast('Wait for the downbeat');
    return;
  }
  dashCooldown = 8;
  dashUntil = now() + interval * 1.15;
  burst(snake[0].x, snake[0].y, '#a78bfa', 14);
  tone(880, .12, 'sawtooth', .05, 220);
  toast('DASH!');
}

/* ---------- simulation ---------- */
function step() {
  const t = now();
  const dashing = t < dashUntil;
  if (dirQueue.length) dir = dirQueue.shift();

  const head = { x: snake[0].x + dir.x, y: snake[0].y + dir.y };

  // walls
  if (head.x < 0 || head.y < 0 || head.x >= COLS || head.y >= ROWS) return gameOver('WALL');
  // self
  const grow = food && head.x === food.x && head.y === food.y;
  const body = grow ? snake : snake.slice(0, -1);
  if (body.some(s => s.x === head.x && s.y === head.y)) return gameOver('SELF');

  snake.unshift(head);

  // hazards
  const hz = hazards.findIndex(h => h.x === head.x && h.y === head.y);
  if (hz >= 0) {
    if (dashing) {
      hazards.splice(hz, 1);
      score += 50;
      floaters.push({ x: head.x, y: head.y, text: '+50 SLICE', life: 1, c: '#a78bfa' });
      burst(head.x, head.y, '#a78bfa', 18);
      tone(300, .1, 'square', .04, 90);
      updateHud();
    } else return gameOver('HAZARD');
  }

  if (grow) {
    foods++;
    const mult = 1 + Math.floor(foods / 5);
    score += 10 * mult;
    floaters.push({ x: head.x, y: head.y, text: '+' + (10 * mult), life: .9, c: '#5eead4' });
    burst(head.x, head.y, '#5eead4', 10);
    tone(660 + (foods % 5) * 60, .08, 'triangle', .04);
    if (foods % 4 === 0) interval = Math.max(0.26, interval * 0.94);
    if (foods % 5 === 0) addHazard();
    if (foods % 5 === 0) toast('SPEED UP · ×' + (1 + Math.floor(foods / 5)));
    spawnFood();
    updateHud();
  } else {
    snake.pop();
  }

  // hazards move every 2 beats
  if (beatIndex % 2 === 0) {
    for (const h of hazards) {
      h.spin += 0.4;
      const dirs = [[1,0],[-1,0],[0,1],[0,-1]];
      const d = dirs[(Math.random() * 4) | 0];
      const nx = h.x + d[0], ny = h.y + d[1];
      const blocked = nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS ||
        snake.some(s => s.x === nx && s.y === ny) ||
        hazards.some(o => o !== h && o.x === nx && o.y === ny) ||
        (food && food.x === nx && food.y === ny);
      if (!blocked) { h.x = nx; h.y = ny; }
      if (h.x === snake[0].x && h.y === snake[0].y) {
        if (dashing) { hazards.splice(hazards.indexOf(h), 1); score += 50; updateHud(); }
        else return gameOver('HAZARD');
      }
    }
  }

  if (dashCooldown > 0) dashCooldown--;
  beatIndex++;
  updateHud();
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
  ctx.fillStyle = '#0b0f17'; ctx.fillRect(-20, -20, W + 40, H + 40);

  const phase = clamp(1 - (nextStep - now()) / interval, 0, 1);
  // beat wash
  ctx.fillStyle = `rgba(94,234,212,${0.03 + phase * 0.05})`;
  ctx.fillRect(ox, oy, COLS * cell, ROWS * cell);

  // grid
  ctx.strokeStyle = '#ffffff08'; ctx.lineWidth = 1;
  for (let x = 0; x <= COLS; x++) { ctx.beginPath(); ctx.moveTo(ox + x * cell, oy); ctx.lineTo(ox + x * cell, oy + ROWS * cell); ctx.stroke(); }
  for (let y = 0; y <= ROWS; y++) { ctx.beginPath(); ctx.moveTo(ox, oy + y * cell); ctx.lineTo(ox + COLS * cell, oy + y * cell); ctx.stroke(); }
  ctx.strokeStyle = '#5eead455'; ctx.lineWidth = 2;
  ctx.strokeRect(ox, oy, COLS * cell, ROWS * cell);

  // food
  if (food) {
    food.pulse += 0.08;
    const fx = ox + (food.x + .5) * cell, fy = oy + (food.y + .5) * cell;
    const p = 1 + Math.sin(food.pulse) * 0.12;
    ctx.save();
    ctx.shadowColor = '#5eead4'; ctx.shadowBlur = 18;
    ctx.fillStyle = '#5eead4';
    ctx.beginPath(); ctx.arc(fx, fy, cell * 0.26 * p, 0, 7); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#5eead466'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(fx, fy, cell * 0.4 * p, 0, 7); ctx.stroke();
    ctx.restore();
  }

  // hazards
  for (const h of hazards) {
    const hx = ox + (h.x + .5) * cell, hy = oy + (h.y + .5) * cell;
    ctx.save(); ctx.translate(hx, hy); ctx.rotate(h.spin);
    ctx.shadowColor = '#ef4444'; ctx.shadowBlur = 12;
    ctx.fillStyle = '#7f1d1d';
    const s = cell * 0.34;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2, r = i % 2 ? s * 0.55 : s;
      ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath(); ctx.fill();
    ctx.shadowBlur = 0; ctx.strokeStyle = '#f87171'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.restore();
  }

  // snake
  const dashing = now() < dashUntil;
  for (let i = snake.length - 1; i >= 0; i--) {
    const s = snake[i];
    const x = ox + s.x * cell, y = oy + s.y * cell;
    const t = i / Math.max(1, snake.length - 1);
    ctx.save();
    if (dashing) { ctx.shadowColor = '#a78bfa'; ctx.shadowBlur = 16; }
    ctx.fillStyle = dashing ? '#c4b5fd' : `hsl(${168 - t * 40}, ${70 - t * 20}%, ${62 - t * 22}%)`;
    const pad = Math.max(1, cell * 0.08);
    rr(x + pad, y + pad, cell - pad * 2, cell - pad * 2, cell * 0.28); ctx.fill();
    if (i === 0) {
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#0b0f17';
      const ex = x + cell / 2 + dir.x * cell * 0.16, ey = y + cell / 2 + dir.y * cell * 0.16;
      const px = -dir.y * cell * 0.16, py = dir.x * cell * 0.16;
      ctx.beginPath(); ctx.arc(ex + px, ey + py, cell * 0.07, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.arc(ex - px, ey - py, cell * 0.07, 0, 7); ctx.fill();
    }
    ctx.restore();
  }

  // particles
  for (const p of particles) {
    ctx.globalAlpha = clamp(p.life * 2, 0, 1); ctx.fillStyle = p.color;
    ctx.fillRect(ox + p.x * cell, oy + p.y * cell, 3, 3);
  }
  ctx.globalAlpha = 1;
  // floaters
  ctx.textAlign = 'center';
  for (const f of floaters) {
    ctx.globalAlpha = clamp(f.life, 0, 1); ctx.fillStyle = f.c;
    ctx.font = 'bold 13px ui-monospace,monospace';
    ctx.fillText(f.text, ox + (f.x + .5) * cell, oy + f.y * cell - (1 - f.life) * 20);
  }
  ctx.globalAlpha = 1;

  // beat dots
  const cur = beatIndex % 4;
  dots.forEach((d, i) => {
    d.className = i === cur ? (i === 0 ? 'down' : 'on') : '';
  });

  if (state === 'playing' && dashCooldown <= 0 && (cur === 0 || (cur === 3 && nextStep - now() < 0.2))) {
    ctx.strokeStyle = '#facc15'; ctx.lineWidth = 3;
    ctx.strokeRect(ox - 3, oy - 3, COLS * cell + 6, ROWS * cell + 6);
  }
  ctx.restore();
}
function burst(gx, gy, color, n) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, Math.PI * 2), s = rand(0.5, 2.4);
    particles.push({ x: gx + .5, y: gy + .5, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(.25, .6), color });
  }
}

/* ---------- flow ---------- */
function start() {
  reset(); state = 'playing'; overlay.classList.add('hidden');
  nextStep = now() + 0.9; lastStep = nextStep; beatIndex = 0;
  toast('FEEL THE BEAT');
}
function gameOver(reason) {
  if (state !== 'playing') return;
  state = 'over'; shake = 12;
  tone(90, .35, 'sawtooth', .05, 40);
  const best = Math.max(score, Number(localStorage.getItem('beat-snake-best') || 0));
  try { localStorage.setItem('beat-snake-best', best); } catch (_) {}
  ovTitle.textContent = 'Off Beat';
  ovText.innerHTML = `Hit <b>${reason}</b> · Score <b>${score}</b> · Best <b>${best}</b><br>Dashes only work on the downbeat — watch the four dots.`;
  ovBtn.textContent = 'Play Again';
  overlay.classList.remove('hidden');
}
function loop() {
  const t = now();
  if (state === 'playing') {
    let guard = 0;
    while (t >= nextStep && state === 'playing' && guard++ < 4) {
      kick(); hat(); bass(beatIndex);
      step();
      nextStep += interval; lastStep = nextStep - interval;
    }
    elapsed += 0.016;
    shake = Math.max(0, shake - 0.6);
    toastT -= 0.016; if (toastT <= 0) toastEl.classList.remove('on');
    for (const p of particles) { p.x += p.vx * 0.016; p.y += p.vy * 0.016; p.vx *= .94; p.vy *= .94; p.life -= 0.016; }
    particles = particles.filter(p => p.life > 0);
    for (const f of floaters) f.life -= 0.016;
    floaters = floaters.filter(f => f.life > 0);
  }
  draw();
  requestAnimationFrame(loop);
}

resize(); reset(); state = 'menu';
requestAnimationFrame(loop);
})();