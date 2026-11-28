import type { AudioKit, Input, Stage } from '@webgames/engine';
import { Particles, clamp, loadNumber, rand, saveNumber } from '@webgames/engine';
import type { UI } from '@webgames/ui';
import { attachProgression, type UpgradeDef } from '@webgames/ui';

interface Spike { side: 'L' | 'R'; y: number; h: number }
interface Target { side: 'L' | 'R'; y: number; alive: boolean; pulse: number }
interface Ball { x: number; y: number; vx: number; vy: number; r: number; trail: { x: number; y: number }[] }
interface Deps { stage: Stage; input: Input; audio: AudioKit; ui: UI }

const GRAV = 980;
const FLAP = -365;
const MAXFALL = 720;

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function createGame({ stage, input, audio, ui }: Deps) {
  const particles = new Particles();
  let phase: 'menu' | 'playing' | 'over' = 'menu';
  let ball: Ball = { x: 0, y: 0, vx: 0, vy: 0, r: 9, trail: [] };
  let spikes: Spike[] = [];
  let targets: Target[] = [];
  let gateOpen = false;
  let level = 1;
  let score = 0;
  let lives = 3;
  let mult = 1;
  let shake = 0;
  let invuln = 0;
  let flapCd = 0;
  let elapsed = 0;
  let leftY = 0;
  let rightY = 0;
  let targetY = 0;
  let best = loadNumber('flappy-paddle-best', 0);
  let paddleH = 88;
  let startLives = 3;
  let targetMult = 1;
  let progression: ReturnType<typeof attachProgression>;

  const UPGRADES: UpgradeDef[] = [
    { id: 'paddle', name: 'Tall Paddle', desc: '+6 px paddle height per level', max: 5, cost: 20 },
    { id: 'life', name: 'Extra Life', desc: '+1 starting life per level', max: 2, cost: 45 },
    { id: 'target', name: 'Target Value', desc: '+10% target score per level', max: 5, cost: 25 },
  ];

  const applyUpgrades = (levels: Record<string, number>) => {
    paddleH = 88 + (levels.paddle ?? 0) * 6;
    startLives = 3 + (levels.life ?? 0);
    targetMult = 1 + (levels.target ?? 0) * 0.1;
  };

  const updateHud = () => {
    ui.setHud({
      title: 'LEVEL ' + level,
      stats: [{ label: 'SCORE', value: score }],
      rightStats: [
        { label: 'MULT', value: '×' + mult, color: '#facc15' },
        { label: 'LIVES', value: '●'.repeat(Math.max(0, lives)) + '○'.repeat(Math.max(0, 3 - lives)), color: '#f87171' },
      ],
      buttons: [{ id: 'restart', label: 'Restart', onClick: start }],
    });
  };

  const showMenu = () => {
    ui.setOverlay({
      title: 'Flappy Paddle',
      text: 'Tap to flap. The walls are Pong paddles — the left one follows your pointer, the right one is AI. Bounce to build a multiplier, smash every glowing target, then fly through the gate at the top.',
      buttonLabel: 'Play',
      onButton: start,
    });
  };

  const buildLevel = () => {
    spikes = [];
    targets = [];
    gateOpen = false;
    const used: number[] = [];
    const nSpikes = 2 + Math.min(4, level);
    const nTargets = 3 + Math.min(3, level);
    for (let i = 0; i < nSpikes; i++) {
      let y = 0;
      let tries = 0;
      do { y = rand(120, Math.max(200, stage.height - 140)); tries++; } while (tries < 40 && used.some((u) => Math.abs(u - y) < 90));
      used.push(y);
      spikes.push({ side: Math.random() < 0.5 ? 'L' : 'R', y, h: 34 });
    }
    for (let i = 0; i < nTargets; i++) {
      let y = 0;
      let tries = 0;
      do { y = rand(110, Math.max(190, stage.height - 130)); tries++; } while (tries < 60 && (used.some((u) => Math.abs(u - y) < 70) || targets.some((t) => Math.abs(t.y - y) < 60)));
      used.push(y);
      targets.push({ side: i % 2 ? 'R' : 'L', y, alive: true, pulse: rand(0, 7) });
    }
  };

  const resetBall = () => {
    ball = { x: stage.width / 2, y: stage.height * 0.62, vx: rand(-70, 70), vy: -120, r: 9, trail: [] };
    invuln = 1.1;
    flapCd = 0;
  };

  const start = () => {
    level = 1;
    score = 0;
    lives = 3;
    mult = 1;
    shake = 0;
    elapsed = 0;
    particles.clear();
    targetY = stage.height * 0.5;
    leftY = targetY;
    rightY = targetY;
    progression.refresh();
    lives = startLives;
    buildLevel();
    resetBall();
    phase = 'playing';
    ui.setOverlay(null);
    updateHud();
    audio.click();
    ui.toast('LEVEL 1 — smash the targets');
  };

  const gameOver = () => {
    phase = 'over';
    best = Math.max(best, score);
    saveNumber('flappy-paddle-best', best);
    audio.lose();
    const cores = progression.award({ score, level });
    ui.setOverlay({
      title: 'Game Over',
      text: 'Bounce off paddles to raise the multiplier, then clear every target.',
      tone: 'lose',
      stats: [
        { label: 'LEVEL', value: level },
        { label: 'SCORE', value: score },
        { label: 'BEST', value: best },
        { label: 'CORES', value: '+' + cores, color: '#facc15' },
      ],
      buttonLabel: 'Play Again',
      onButton: start,
    });
    updateHud();
  };

  const flap = () => {
    if (phase !== 'playing' || flapCd > 0) return;
    ball.vy = FLAP;
    flapCd = 0.07;
    particles.burst(ball.x, ball.y + 8, '#5eead4', 4);
    audio.tone({ freq: 620, dur: 0.04, type: 'sine', vol: 0.025 });
  };

  const loseLife = (msg: string) => {
    lives--;
    mult = 1;
    shake = 12;
    particles.burst(ball.x, ball.y, '#ef4444', 20);
    audio.lose();
    updateHud();
    if (lives <= 0) { gameOver(); return; }
    resetBall();
    ui.toast(msg + ' — ' + lives + ' left');
  };

  const levelClear = () => {
    score += 300;
    lives = Math.min(5, lives + 1);
    level++;
    buildLevel();
    resetBall();
    updateHud();
    audio.win();
    ui.toast('LEVEL ' + level + '  +300');
  };

  const paddleHit = (x: number, y: number, color: string) => {
    mult = Math.min(9, mult + 1);
    score += 5 * mult;
    particles.burst(x, y, color, 8);
    audio.tone({ freq: 360 + mult * 40, dur: 0.05, type: 'square', vol: 0.03 });
    updateHud();
  };

  const step = (dt: number) => {
    if (phase !== 'playing') return;
    elapsed += dt;
    shake = Math.max(0, shake - dt * 30);
    invuln = Math.max(0, invuln - dt);
    flapCd = Math.max(0, flapCd - dt);

    if (input.keys.has('w')) targetY -= 520 * dt;
    if (input.keys.has('s')) targetY += 520 * dt;
    if (input.pointer.active && input.pointer.down) targetY = input.pointer.y;
    targetY = clamp(targetY, 70, stage.height - 40);
    leftY += (targetY - leftY) * Math.min(1, dt * 16);
    const aiTarget = ball.y + Math.sin(elapsed * 1.7) * 26;
    const aiSpeed = 250 + level * 12;
    rightY += clamp(aiTarget - rightY, -aiSpeed * dt, aiSpeed * dt);
    rightY = clamp(rightY, 70, stage.height - 40);

    ball.vy = Math.min(MAXFALL, ball.vy + GRAV * dt);
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    ball.trail.push({ x: ball.x, y: ball.y });
    if (ball.trail.length > 12) ball.trail.shift();

    const LW = 16;
    const RW = stage.width - 30;
    const PW = 14;
    const PH = paddleH;

    if (ball.x - ball.r < 6) { ball.x = 6 + ball.r; ball.vx = Math.abs(ball.vx); }
    if (ball.x + ball.r > stage.width - 6) { ball.x = stage.width - 6 - ball.r; ball.vx = -Math.abs(ball.vx); }

    if (ball.vx < 0 && ball.x - ball.r <= LW + PW && ball.x > LW - 14 && Math.abs(ball.y - leftY) < PH / 2 + ball.r) {
      ball.x = LW + PW + ball.r;
      ball.vx = Math.abs(ball.vx) * 1.03 + 8;
      ball.vy += (ball.y - leftY) * 2.4;
      paddleHit(ball.x, ball.y, '#5eead4');
    }
    if (ball.vx > 0 && ball.x + ball.r >= RW && ball.x < RW + PW + 14 && Math.abs(ball.y - rightY) < PH / 2 + ball.r) {
      ball.x = RW - ball.r;
      ball.vx = -Math.abs(ball.vx) * 1.03 - 8;
      ball.vy += (ball.y - rightY) * 2.4;
      paddleHit(ball.x, ball.y, '#c084fc');
    }

    const sp = Math.hypot(ball.vx, ball.vy);
    if (sp > 780) { ball.vx = (ball.vx / sp) * 780; ball.vy = (ball.vy / sp) * 780; }
    if (Math.abs(ball.vx) < 150) ball.vx = Math.sign(ball.vx || 1) * 150;

    if (invuln <= 0) {
      for (const s of spikes) {
        const nearX = s.side === 'L' ? ball.x - ball.r < 44 : ball.x + ball.r > stage.width - 44;
        if (nearX && Math.abs(ball.y - s.y) < s.h / 2 + ball.r * 0.6) { loseLife('SPIKED!'); return; }
      }
    }

    for (const t of targets) {
      if (!t.alive) continue;
      t.pulse += dt * 4;
      const tx = t.side === 'L' ? 36 : stage.width - 36;
      if (Math.hypot(ball.x - tx, ball.y - t.y) < ball.r + 15) {
        t.alive = false;
        const pts = Math.round(50 * mult * targetMult);
        score += pts;
        particles.burst(tx, t.y, '#facc15', 16);
        audio.tone({ freq: 880, dur: 0.09, type: 'triangle', vol: 0.035 });
        shake = 5;
        updateHud();
        if (targets.every((o) => !o.alive)) {
          gateOpen = true;
          ui.toast('GATE OPEN — FLY UP!');
          audio.chord([880, 1175], 0.18, 'sine', 0.035);
        }
      }
    }

    if (ball.y - ball.r < 54) {
      if (gateOpen && Math.abs(ball.x - stage.width / 2) < 62) { levelClear(); return; }
      ball.y = 54 + ball.r;
      ball.vy = Math.abs(ball.vy) * 0.7;
    }

    if (ball.y - ball.r > stage.height + 20) { loseLife('FELL!'); return; }
    particles.update(dt);
  };

  const drawPaddle = (x: number, y: number, color: string) => {
    const ctx = stage.ctx;
    ctx.save();
    ctx.shadowColor = color;
    ctx.shadowBlur = 18;
    ctx.fillStyle = color;
    rr(ctx, x, y - 44, 14, 88, 7);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffffff55';
    rr(ctx, x + 3, y - 40, 4, 80, 2);
    ctx.fill();
    ctx.restore();
  };

  const draw = () => {
    const ctx = stage.ctx;
    const W = stage.width;
    const H = stage.height;
    ctx.save();
    if (shake > 0) ctx.translate(rand(-shake, shake), rand(-shake, shake));
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#101a2c');
    g.addColorStop(1, '#0a0f18');
    ctx.fillStyle = g;
    ctx.fillRect(-20, -20, W + 40, H + 40);

    ctx.strokeStyle = '#ffffff06';
    ctx.lineWidth = 2;
    const off = (elapsed * 90) % 60;
    for (let y = -60 + off; y < H; y += 60) {
      ctx.beginPath();
      ctx.moveTo(50, y);
      ctx.lineTo(W - 50, y);
      ctx.stroke();
    }

    ctx.fillStyle = '#0d1524';
    ctx.fillRect(0, 0, 44, H);
    ctx.fillRect(W - 44, 0, 44, H);
    ctx.strokeStyle = '#22304a';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(44, 0); ctx.lineTo(44, H);
    ctx.moveTo(W - 44, 0); ctx.lineTo(W - 44, H);
    ctx.stroke();

    const gx = W / 2 - 62;
    ctx.fillStyle = gateOpen ? '#5eead422' : '#1e293b';
    ctx.strokeStyle = gateOpen ? '#5eead4' : '#334155';
    ctx.lineWidth = 2;
    rr(ctx, gx, 8, 124, 46, 8);
    ctx.fill();
    ctx.stroke();
    ctx.textAlign = 'center';
    if (gateOpen) {
      ctx.save();
      ctx.shadowColor = '#5eead4';
      ctx.shadowBlur = 22;
      ctx.fillStyle = '#5eead4';
      ctx.font = 'bold 13px ui-monospace, monospace';
      ctx.fillText('EXIT', W / 2, 37);
      ctx.globalAlpha = 0.5 + Math.sin(elapsed * 6) * 0.3;
      ctx.fillText('▲ ▲ ▲', W / 2, 70);
      ctx.restore();
      ctx.globalAlpha = 1;
    } else {
      ctx.fillStyle = '#64748b';
      ctx.font = 'bold 12px ui-monospace, monospace';
      ctx.fillText('LOCKED', W / 2, 36);
      ctx.fillStyle = '#334155';
      for (let i = 0; i < 3; i++) ctx.fillRect(gx + 14 + i * 36, 44, 8, 8);
    }

    for (const s of spikes) {
      const x = s.side === 'L' ? 44 : W - 44;
      const dir = s.side === 'L' ? 1 : -1;
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.moveTo(x, s.y - s.h / 2);
      ctx.lineTo(x + dir * 26, s.y);
      ctx.lineTo(x, s.y + s.h / 2);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#fca5a5';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    for (const t of targets) {
      if (!t.alive) continue;
      const x = t.side === 'L' ? 36 : W - 36;
      const p = 1 + Math.sin(t.pulse) * 0.12;
      ctx.save();
      ctx.translate(x, t.y);
      ctx.rotate(Math.PI / 4);
      ctx.scale(p, p);
      ctx.shadowColor = '#facc15';
      ctx.shadowBlur = 16;
      ctx.fillStyle = '#facc15';
      ctx.fillRect(-10, -10, 20, 20);
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#0b0f17';
      ctx.fillRect(-4, -4, 8, 8);
      ctx.restore();
    }

    drawPaddle(16, leftY, '#5eead4');
    drawPaddle(W - 30, rightY, '#c084fc');

    for (let i = 0; i < ball.trail.length; i++) {
      const t = ball.trail[i];
      ctx.globalAlpha = (i / ball.trail.length) * 0.3;
      ctx.fillStyle = '#5eead4';
      ctx.beginPath();
      ctx.arc(t.x, t.y, ball.r * (i / ball.trail.length), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    ctx.save();
    if (invuln > 0 && Math.floor(invuln * 14) % 2) ctx.globalAlpha = 0.35;
    ctx.shadowColor = '#ffffff';
    ctx.shadowBlur = 16;
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, ball.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    particles.draw(ctx);
    ctx.restore();
  };

  input.onPointerDown((_x, y) => {
    targetY = y;
    flap();
  });
  input.onKey((key) => {
    if (key === ' ') flap();
    else if (key === 'r' && phase !== 'playing') start();
    else if (key === 'enter' && phase !== 'playing') start();
  });

  progression = attachProgression(ui, {
    gameId: 'flappy-paddle',
    upgrades: UPGRADES,
    apply: applyUpgrades,
    coresForRun: (result) => (result.level ?? 1) * 2 + Math.floor(result.score / 150),
  });
  progression.refresh();
  updateHud();
  showMenu();
  return { update: step, draw };
}