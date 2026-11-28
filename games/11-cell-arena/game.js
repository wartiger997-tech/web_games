/* Cell Arena — single-player Agar-style arena with AI bots, mass and camera. */
(() => {
'use strict';

const cv = document.getElementById('game'), ctx = cv.getContext('2d');
const $ = id => document.getElementById(id);
const overlay = $('overlay'), ovTitle = $('ovTitle'), ovText = $('ovText'), ovBtn = $('ovBtn');
const massEl = $('mass'), bestEl = $('best'), toastEl = $('toast');

const WORLD = 2600;
const PELLETS = 460;
const BOTS = 18;
const NAMES = ['Nibbles', 'Orbit', 'Blip', 'Vortex', 'Mochi', 'Zephyr', 'Pixel', 'Quark', 'Nimbus', 'Echo', 'Sable', 'Rune', 'Cinder', 'Lumen', 'Onyx', 'Pip', 'Halo', 'Juno'];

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
const radius = m => Math.sqrt(m) * 4;
const speedOf = m => Math.max(82, 250 * Math.pow(20 / m, 0.22));

let state = 'menu';
let player, bots, pellets, cam, pointer, maxMass, best, shake, toastT, elapsed;

function reset() {
  player = { x: WORLD / 2, y: WORLD / 2, mass: 20, name: 'YOU', color: '#5eead4' };
  bots = [];
  for (let i = 0; i < BOTS; i++) bots.push(makeBot(i));
  pellets = [];
  for (let i = 0; i < PELLETS; i++) pellets.push(makePellet());
  cam = { x: player.x, y: player.y, scale: 1 };
  pointer = { x: W / 2, y: H / 2, active: false };
  maxMass = 20; shake = 0; toastT = 0; elapsed = 0;
  best = Number(localStorage.getItem('cell-arena-best') || 0);
  updateHud();
}
function makeBot(i) {
  const m = rand(14, 90);
  return {
    x: rand(60, WORLD - 60), y: rand(60, WORLD - 60), mass: m,
    name: NAMES[i % NAMES.length], color: `hsl(${(i * 47) % 360}, 70%, 60%)`,
    tx: 0, ty: 0, think: rand(0, .4)
  };
}
function makePellet() {
  return { x: rand(20, WORLD - 20), y: rand(20, WORLD - 20), c: `hsl(${(Math.random() * 360) | 0}, 80%, 65%)`, r: rand(2.5, 4.5) };
}
function respawnBot(b) {
  b.x = rand(60, WORLD - 60); b.y = rand(60, WORLD - 60);
  b.mass = rand(14, 70); b.think = 0;
}
function updateHud() {
  massEl.textContent = Math.floor(player.mass);
  bestEl.textContent = Math.max(best, Math.floor(maxMass));
}
function toast(m) { toastEl.textContent = m; toastEl.classList.add('on'); toastT = 1.4; }

/* ---------- input ---------- */
window.addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (k === 'r' && state !== 'playing') start();
  if (k === 'enter' && state !== 'playing') start();
});
function setPointer(e) {
  const r = cv.getBoundingClientRect();
  pointer.x = (e.clientX - r.left) * (W / r.width);
  pointer.y = (e.clientY - r.top) * (H / r.height);
  pointer.active = true;
}
cv.addEventListener('pointermove', setPointer);
cv.addEventListener('pointerdown', setPointer);
ovBtn.addEventListener('click', start);

/* ---------- update ---------- */
function moveToward(c, tx, ty, dt) {
  const dx = tx - c.x, dy = ty - c.y;
  const d = Math.hypot(dx, dy);
  if (d < 1) return;
  const sp = speedOf(c.mass);
  const step = Math.min(d, sp * dt);
  c.x = clamp(c.x + dx / d * step, 0, WORLD);
  c.y = clamp(c.y + dy / d * step, 0, WORLD);
}
function think(bot) {
  let threat = null, td = Infinity;
  const all = [player, ...bots];
  for (const o of all) {
    if (o === bot) continue;
    if (o.mass > bot.mass * 1.15) {
      const d = Math.hypot(o.x - bot.x, o.y - bot.y);
      if (d < 360 && d < td) { td = d; threat = o; }
    }
  }
  if (threat) {
    bot.tx = bot.x + (bot.x - threat.x) / (td || 1) * 320;
    bot.ty = bot.y + (bot.y - threat.y) / (td || 1) * 320;
    return;
  }
  let prey = null, pd = Infinity;
  for (const o of all) {
    if (o === bot) continue;
    if (bot.mass > o.mass * 1.15) {
      const d = Math.hypot(o.x - bot.x, o.y - bot.y);
      if (d < 420 && d < pd) { pd = d; prey = o; }
    }
  }
  if (prey) { bot.tx = prey.x; bot.ty = prey.y; return; }
  let pellet = null; pd = Infinity;
  for (const p of pellets) {
    const d = Math.hypot(p.x - bot.x, p.y - bot.y);
    if (d < pd) { pd = d; pellet = p; }
  }
  if (pellet && pd < 600) { bot.tx = pellet.x; bot.ty = pellet.y; }
  else { bot.tx = rand(40, WORLD - 40); bot.ty = rand(40, WORLD - 40); }
}
function update(dt) {
  if (state !== 'playing') return;
  elapsed += dt;
  shake = Math.max(0, shake - dt * 30);
  toastT -= dt; if (toastT <= 0) toastEl.classList.remove('on');

  // player target
  let tx = player.x, ty = player.y;
  if (pointer.active) {
    tx = (pointer.x - W / 2) / cam.scale + cam.x;
    ty = (pointer.y - H / 2) / cam.scale + cam.y;
  }
  moveToward(player, tx, ty, dt);
  maxMass = Math.max(maxMass, player.mass);

  // bots
  for (const b of bots) {
    b.think -= dt;
    if (b.think <= 0 || Math.hypot(b.tx - b.x, b.ty - b.y) < 20) { think(b); b.think = rand(.3, .7); }
    moveToward(b, b.tx, b.ty, dt);
  }

  // pellets
  for (const p of pellets) {
    if (Math.hypot(p.x - player.x, p.y - player.y) < radius(player.mass) + p.r) {
      player.mass += 1;
      Object.assign(p, makePellet());
      if (Math.random() < .25) beep(700 + Math.random() * 300, .03, 'sine', .012);
    }
  }
  for (const b of bots) {
    const br = radius(b.mass);
    for (const p of pellets) {
      if (Math.abs(p.x - b.x) < br && Math.abs(p.y - b.y) < br && Math.hypot(p.x - b.x, p.y - b.y) < br) {
        b.mass += 1;
        Object.assign(p, makePellet());
      }
    }
  }

  // player eats bots
  const pr = radius(player.mass);
  for (const b of bots) {
    const br = radius(b.mass);
    const d = Math.hypot(b.x - player.x, b.y - player.y);
    if (player.mass > b.mass * 1.15 && d < pr - br * 0.4) {
      player.mass += b.mass;
      burst(b.x, b.y, b.color, 16);
      respawnBot(b);
      beep(520, .08, 'triangle', .03);
      toast('ATE ' + b.name.toUpperCase());
    } else if (b.mass > player.mass * 1.15 && d < br - pr * 0.4) {
      return gameOver(b);
    }
  }
  // bot eats bot
  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      const a = bots[i], b = bots[j];
      if (a.mass < 12 || b.mass < 12) continue;
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (a.mass > b.mass * 1.2 && d < radius(a.mass) - radius(b.mass) * .4) { a.mass += b.mass; respawnBot(b); }
      else if (b.mass > a.mass * 1.2 && d < radius(b.mass) - radius(a.mass) * .4) { b.mass += a.mass; respawnBot(a); }
    }
  }

  // camera
  cam.x += (player.x - cam.x) * Math.min(1, dt * 8);
  cam.y += (player.y - cam.y) * Math.min(1, dt * 8);
  const targetScale = clamp(1.05 * Math.pow(20 / player.mass, 0.18), 0.42, 1.15);
  cam.scale += (targetScale - cam.scale) * Math.min(1, dt * 4);

  updateHud();
}
function burst(x, y, color, n) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, Math.PI * 2), s = rand(30, 160);
    particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(.3, .7), color });
  }
}
let particles = [];

/* ---------- draw ---------- */
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function sx(x) { return (x - cam.x) * cam.scale + W / 2; }
function sy(y) { return (y - cam.y) * cam.scale + H / 2; }

function draw() {
  ctx.save();
  if (shake > 0) ctx.translate(rand(-shake, shake), rand(-shake, shake));
  ctx.fillStyle = '#0b0f17'; ctx.fillRect(-20, -20, W + 40, H + 40);

  // grid
  const step = 100;
  const startX = Math.floor((cam.x - W / 2 / cam.scale) / step) * step;
  const endX = cam.x + W / 2 / cam.scale;
  const startY = Math.floor((cam.y - H / 2 / cam.scale) / step) * step;
  const endY = cam.y + H / 2 / cam.scale;
  ctx.strokeStyle = '#ffffff08'; ctx.lineWidth = 1;
  for (let x = startX; x < endX; x += step) {
    ctx.beginPath(); ctx.moveTo(sx(x), 0); ctx.lineTo(sx(x), H); ctx.stroke();
  }
  for (let y = startY; y < endY; y += step) {
    ctx.beginPath(); ctx.moveTo(0, sy(y)); ctx.lineTo(W, sy(y)); ctx.stroke();
  }
  // world border
  ctx.strokeStyle = '#ef444455'; ctx.lineWidth = 4;
  ctx.strokeRect(sx(0), sy(0), WORLD * cam.scale, WORLD * cam.scale);

  // pellets
  for (const p of pellets) {
    const x = sx(p.x), y = sy(p.y);
    if (x < -10 || y < -10 || x > W + 10 || y > H + 10) continue;
    ctx.fillStyle = p.c;
    ctx.beginPath(); ctx.arc(x, y, Math.max(1.5, p.r * cam.scale), 0, 7); ctx.fill();
  }

  // cells
  const cells = [...bots, player].sort((a, b) => a.mass - b.mass);
  for (const c of cells) {
    const x = sx(c.x), y = sy(c.y), r = radius(c.mass) * cam.scale;
    if (x < -r || y < -r || x > W + r || y > H + r) continue;
    ctx.save();
    ctx.shadowColor = c.color; ctx.shadowBlur = c === player ? 24 : 10;
    ctx.fillStyle = c.color;
    ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = c === player ? 3 : 2;
    ctx.strokeStyle = c === player ? '#ffffff' : '#00000033';
    ctx.stroke();
    // shine
    ctx.fillStyle = '#ffffff22';
    ctx.beginPath(); ctx.arc(x - r * .3, y - r * .35, r * .35, 0, 7); ctx.fill();
    if (r > 16) {
      ctx.fillStyle = '#0b0f17cc';
      ctx.font = `700 ${clamp(r * .34, 10, 20)}px ui-sans-serif,system-ui`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(c.name, x, y - r * .08);
      ctx.font = `600 ${clamp(r * .26, 8, 15)}px ui-monospace,monospace`;
      ctx.fillText(Math.floor(c.mass), x, y + r * .3);
    }
    ctx.restore();
  }

  // particles
  for (const p of particles) {
    ctx.globalAlpha = clamp(p.life * 2, 0, 1); ctx.fillStyle = p.color;
    ctx.fillRect(sx(p.x) - 2, sy(p.y) - 2, 4, 4);
  }
  ctx.globalAlpha = 1;

  // leaderboard
  const board = [player, ...bots].sort((a, b) => b.mass - a.mass).slice(0, 5);
  const bw = 158, bh = 26 + board.length * 18;
  ctx.fillStyle = '#0d1726cc';
  rr(W - bw - 12, 64, bw, bh, 10); ctx.fill();
  ctx.strokeStyle = '#22304a'; ctx.lineWidth = 1;
  rr(W - bw - 12, 64, bw, bh, 10); ctx.stroke();
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#93a4c3'; ctx.font = '600 10px ui-monospace,monospace';
  ctx.fillText('LEADERBOARD', W - bw - 2, 78);
  board.forEach((c, i) => {
    const y = 96 + i * 18;
    ctx.fillStyle = c === player ? '#5eead4' : '#cbd5e1';
    ctx.font = '600 11px ui-monospace,monospace';
    ctx.fillText(`${i + 1}. ${c.name}`, W - bw - 2, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#93a4c3';
    ctx.fillText(Math.floor(c.mass), W - 22, y);
    ctx.textAlign = 'left';
  });

  // vignette
  const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .35, W / 2, H / 2, Math.max(W, H) * .75);
  g.addColorStop(0, '#00000000'); g.addColorStop(1, '#00000088');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.restore();
}
function loop(t) {
  const dt = Math.min(0.033, (t - (loop.last || t)) / 1000 || 0.016);
  loop.last = t;
  update(dt);
  for (const p of particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= .95; p.vy *= .95; p.life -= dt; }
  particles = particles.filter(p => p.life > 0);
  draw();
  requestAnimationFrame(loop);
}

/* ---------- flow ---------- */
function start() { reset(); particles = []; state = 'playing'; overlay.classList.add('hidden'); toast('EAT · GROW · SURVIVE'); }
function gameOver(by) {
  if (state !== 'playing') return;
  state = 'over'; shake = 14;
  const score = Math.floor(maxMass);
  best = Math.max(best, score);
  try { localStorage.setItem('cell-arena-best', best); } catch (_) {}
  beep(90, .4, 'sawtooth', .05, 40);
  ovTitle.textContent = 'Eaten by ' + by.name;
  ovText.innerHTML = `Peak mass <b>${score}</b> · Best <b>${best}</b><br>${by.name} had ${Math.floor(by.mass)} mass.`;
  ovBtn.textContent = 'Play Again';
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