import type { AudioKit, Input, Stage } from '@webgames/engine';
import { Particles, clamp, loadNumber, rand, saveNumber } from '@webgames/engine';
import type { UI } from '@webgames/ui';
import { attachProgression, type UpgradeDef } from '@webgames/ui';

interface Block {
  x: number;
  y: number;
  vx: number;
  vy: number;
  v: number;
  r: number;
  lock: number;
  flash: number;
  dead: boolean;
}

interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  speed: number;
  trail: { x: number; y: number }[];
}

interface Deps {
  stage: Stage;
  input: Input;
  audio: AudioKit;
  ui: UI;
}

type Phase = 'menu' | 'playing' | 'over';

const COLORS: Record<number, string> = {
  2: '#3b82f6', 4: '#22c55e', 8: '#eab308', 16: '#f97316', 32: '#ef4444',
  64: '#a855f7', 128: '#ec4899', 256: '#06b6d4', 512: '#14b8a6',
  1024: '#f59e0b', 2048: '#f8fafc',
};
const colorOf = (v: number): string => COLORS[v] ?? '#f8fafc';
const radiusOf = (v: number): number => 17 + Math.log2(v) * 1.7;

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
  let phase: Phase = 'menu';
  let blocks: Block[] = [];
  let paddle = { x: 0, y: 0, w: 110, h: 12, target: 0 };
  let ball: Ball = { x: 0, y: 0, vx: 0, vy: 0, r: 8, speed: 420, trail: [] };
  let score = 0;
  let lives = 3;
  let level = 1;
  let shake = 0;
  let levelClearT = 0;
  let stuck = true;
  let launchAngle = -Math.PI / 2;
  let best = loadNumber('merge-breaker-best', 0);
  let paddleBonus = 0;
  let startLives = 3;
  let scoreMult = 1;
  let progression: ReturnType<typeof attachProgression>;

  const UPGRADES: UpgradeDef[] = [
    { id: 'paddle', name: 'Wide Paddle', desc: '+8 px paddle width per level', max: 5, cost: 20 },
    { id: 'lives', name: 'Spare Ball', desc: '+1 starting life per level', max: 2, cost: 45 },
    { id: 'value', name: 'Merge Value', desc: '+10% merge score per level', max: 5, cost: 25 },
  ];

  const applyUpgrades = (levels: Record<string, number>) => {
    paddleBonus = (levels.paddle ?? 0) * 8;
    startLives = 3 + (levels.lives ?? 0);
    scoreMult = 1 + (levels.value ?? 0) * 0.1;
  };

  const updateHud = () => {
    ui.setHud({
      title: 'LEVEL ' + level,
      stats: [{ label: 'SCORE', value: score.toLocaleString() }],
      rightStats: [{ label: 'LIVES', value: '●'.repeat(Math.max(0, lives)) + '○'.repeat(Math.max(0, 3 - lives)), color: '#f87171' }],
      buttons: [{ id: 'restart', label: 'Restart', onClick: start }],
    });
  };

  const showMenu = () => {
    ui.setOverlay({
      title: 'Merge Breaker',
      text: 'Bounce the ball into numbered blocks. Equal blocks merge and double. Reach 2048 to detonate a chain reaction. Don’t lose all 3 balls.',
      buttonLabel: 'Play',
      onButton: start,
    });
  };

  const resetBall = () => {
    stuck = true;
    launchAngle = -Math.PI / 2;
    ball = { x: paddle.x, y: paddle.y - 14, vx: 0, vy: 0, r: 8, speed: 400 + level * 12, trail: [] };
  };

  const spawnLevel = () => {
    blocks = [];
    const cols = clamp(Math.floor((stage.width - 30) / 68), 4, 8);
    const rows = 3 + Math.min(3, Math.floor(level / 2));
    const spacing = 64;
    const startX = stage.width / 2 - (cols - 1) * spacing / 2;
    const pool = level < 3 ? [2, 2, 2, 4, 4, 8] : level < 6 ? [2, 4, 4, 8, 8, 16] : [4, 8, 8, 16, 16, 32];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (Math.random() < 0.12 && r > 0) continue;
        const v = pool[Math.floor(Math.random() * pool.length)];
        blocks.push({
          x: startX + c * spacing + rand(-4, 4),
          y: 96 + r * spacing + rand(-4, 4),
          vx: rand(-14, 14),
          vy: rand(-6, 6),
          v,
          r: radiusOf(v),
          lock: 0,
          flash: 0,
          dead: false,
        });
      }
    }
  };

  const start = () => {
    score = 0;
    lives = 3;
    level = 1;
    shake = 0;
    levelClearT = 0;
    particles.clear();
    paddle = { x: stage.width / 2, y: stage.height - 46, w: clamp(stage.width * 0.18, 84, 130) + paddleBonus, h: 12, target: stage.width / 2 };
    resetBall();
    spawnLevel();
    progression.refresh();
    lives = startLives;
    phase = 'playing';
    ui.setOverlay(null);
    updateHud();
    audio.click();
    ui.toast('LEVEL 1 — merge to 2048');
  };

  const gameOver = () => {
    phase = 'over';
    best = Math.max(best, score);
    saveNumber('merge-breaker-best', best);
    audio.lose();
    const cores = progression.award({ score, level });
    ui.setOverlay({
      title: 'Game Over',
      text: 'Equal blocks merge. 2048 clears everything nearby.',
      tone: 'lose',
      stats: [
        { label: 'LEVEL', value: level },
        { label: 'SCORE', value: score.toLocaleString() },
        { label: 'BEST', value: best.toLocaleString() },
        { label: 'CORES', value: '+' + cores, color: '#facc15' },
      ],
      buttonLabel: 'Play Again',
      onButton: start,
    });
    updateHud();
  };

  const launch = () => {
    if (!stuck || phase !== 'playing') return;
    stuck = false;
    ball.vx = Math.cos(launchAngle) * ball.speed;
    ball.vy = Math.sin(launchAngle) * ball.speed;
    audio.tone({ freq: 520, dur: 0.05, type: 'square', vol: 0.03 });
  };

  const explode = (source: Block) => {
    source.dead = true;
    score += 2048;
    shake = 16;
    particles.burst(source.x, source.y, '#ffffff', 40, { speedMin: 60, speedMax: 320 });
    audio.tone({ freq: 90, dur: 0.4, type: 'sawtooth', vol: 0.05 });
    ui.toast('2048 DETONATION!');
    const queue: Block[] = [source];
    const hit = new Set<Block>();
    while (queue.length) {
      const src = queue.shift()!;
      for (const other of blocks) {
        if (other.dead || hit.has(other)) continue;
        if (Math.hypot(other.x - src.x, other.y - src.y) < 120 + other.r) {
          hit.add(other);
          other.dead = true;
          score += other.v;
          particles.burst(other.x, other.y, colorOf(other.v), 10);
          if (other.v >= 512) queue.push(other);
        }
      }
    }
    updateHud();
  };

  const merge = (a: Block, b: Block) => {
    a.dead = true;
    b.dead = true;
    const v = a.v * 2;
    const merged: Block = {
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
      vx: (a.vx + b.vx) / 2,
      vy: (a.vy + b.vy) / 2 - 30,
      v,
      r: radiusOf(v),
      lock: 0.14,
      flash: 0.2,
      dead: false,
    };
    score += Math.round(v * scoreMult);
    particles.burst(merged.x, merged.y, colorOf(v), 12);
    audio.merge(Math.log2(v));
    updateHud();
    if (v >= 2048) explode(merged);
    else blocks.push(merged);
  };

  const step = (dt: number) => {
    if (phase !== 'playing') return;
    shake = Math.max(0, shake - dt * 26);

    if (input.keys.has('arrowleft') || input.keys.has('a')) paddle.target -= 620 * dt;
    if (input.keys.has('arrowright') || input.keys.has('d')) paddle.target += 620 * dt;
    if (input.pointer.active) paddle.target = input.pointer.x;
    paddle.target = clamp(paddle.target, paddle.w / 2, stage.width - paddle.w / 2);
    paddle.x += (paddle.target - paddle.x) * Math.min(1, dt * 18);

    if (stuck) {
      ball.x = paddle.x;
      ball.y = paddle.y - 14;
      if (input.pointer.active) {
        launchAngle = clamp(-Math.PI / 2 + ((input.pointer.x - paddle.x) / (stage.width * 0.5)) * 0.9, -Math.PI + 0.35, -0.35);
      }
      ball.trail.length = 0;
      particles.update(dt);
      return;
    }

    ball.trail.push({ x: ball.x, y: ball.y });
    if (ball.trail.length > 10) ball.trail.shift();
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;

    if (ball.x - ball.r < 0) { ball.x = ball.r; ball.vx = Math.abs(ball.vx); audio.tone({ freq: 300, dur: 0.03, type: 'sine', vol: 0.02 }); }
    if (ball.x + ball.r > stage.width) { ball.x = stage.width - ball.r; ball.vx = -Math.abs(ball.vx); audio.tone({ freq: 300, dur: 0.03, type: 'sine', vol: 0.02 }); }
    if (ball.y - ball.r < 54) { ball.y = 54 + ball.r; ball.vy = Math.abs(ball.vy); }

    if (ball.vy > 0 && ball.y + ball.r >= paddle.y && ball.y - ball.r <= paddle.y + paddle.h &&
        ball.x >= paddle.x - paddle.w / 2 - ball.r && ball.x <= paddle.x + paddle.w / 2 + ball.r) {
      const off = clamp((ball.x - paddle.x) / (paddle.w / 2), -1, 1);
      const ang = -Math.PI / 2 + off * 1.05;
      const sp = Math.min(760, Math.hypot(ball.vx, ball.vy) * 1.02 + 4);
      ball.vx = Math.cos(ang) * sp;
      ball.vy = Math.sin(ang) * sp;
      ball.y = paddle.y - ball.r - 1;
      audio.tone({ freq: 420 + Math.abs(off) * 200, dur: 0.04, type: 'square', vol: 0.025 });
      particles.burst(ball.x, paddle.y, '#5eead4', 5);
    }

    for (const b of blocks) {
      b.lock = Math.max(0, b.lock - dt);
      b.flash = Math.max(0, b.flash - dt);
      b.vy += 95 * dt;
      b.vx *= 0.999;
      b.vy *= 0.999;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      const floor = stage.height * 0.74 - b.r;
      if (b.y > floor) { b.y = floor; b.vy = -Math.abs(b.vy) * 0.42; b.vx *= 0.92; }
      if (b.x - b.r < 0) { b.x = b.r; b.vx = Math.abs(b.vx) * 0.6; }
      if (b.x + b.r > stage.width) { b.x = stage.width - b.r; b.vx = -Math.abs(b.vx) * 0.6; }
      if (b.y - b.r < 56) { b.y = 56 + b.r; b.vy = Math.abs(b.vy) * 0.5; }
    }

    for (let i = 0; i < blocks.length; i++) {
      const a = blocks[i];
      if (a.dead) continue;
      for (let j = i + 1; j < blocks.length; j++) {
        const b = blocks[j];
        if (b.dead) continue;
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        const d = Math.hypot(dx, dy) || 0.001;
        const min = (a.r + b.r) * 0.92;
        if (d >= min) continue;
        if (a.v === b.v && a.v < 2048 && a.lock <= 0 && b.lock <= 0) {
          merge(a, b);
          break;
        }
        dx /= d;
        dy /= d;
        const overlap = min - d;
        a.x -= dx * overlap * 0.5;
        a.y -= dy * overlap * 0.5;
        b.x += dx * overlap * 0.5;
        b.y += dy * overlap * 0.5;
        const p = (a.vx - b.vx) * dx + (a.vy - b.vy) * dy;
        if (p > 0) {
          a.vx -= p * dx * 0.85;
          a.vy -= p * dy * 0.85;
          b.vx += p * dx * 0.85;
          b.vy += p * dy * 0.85;
        }
        a.flash = 0.08;
        b.flash = 0.08;
      }
    }

    for (const b of blocks) {
      if (b.dead) continue;
      const dx = ball.x - b.x;
      const dy = ball.y - b.y;
      const d = Math.hypot(dx, dy) || 0.001;
      const min = ball.r + b.r * 0.92;
      if (d < min) {
        const nx = dx / d;
        const ny = dy / d;
        ball.x = b.x + nx * min;
        ball.y = b.y + ny * min;
        const dot = ball.vx * nx + ball.vy * ny;
        if (dot < 0) {
          ball.vx -= 2 * dot * nx;
          ball.vy -= 2 * dot * ny;
          b.vx -= nx * 26;
          b.vy -= ny * 26;
          b.flash = 0.1;
          audio.tone({ freq: 240 + b.v * 0.6, dur: 0.03, type: 'triangle', vol: 0.02 });
          particles.burst(ball.x, ball.y, colorOf(b.v), 3);
        }
      }
    }

    blocks = blocks.filter((b) => !b.dead);

    if (ball.y - ball.r > stage.height + 30) {
      lives--;
      shake = 10;
      audio.lose();
      updateHud();
      if (lives <= 0) { gameOver(); return; }
      resetBall();
      ui.toast('BALL LOST — ' + lives + ' left');
    }

    particles.update(dt);

    if (blocks.length === 0 && levelClearT <= 0) {
      levelClearT = 1.2;
      score += 500;
      lives = Math.min(5, lives + 1);
      updateHud();
      ui.toast('LEVEL CLEAR +500');
      audio.win();
    }
    if (levelClearT > 0) {
      levelClearT -= dt;
      if (levelClearT <= 0) {
        level++;
        spawnLevel();
        resetBall();
        updateHud();
        ui.toast('LEVEL ' + level);
      }
    }
  };

  const draw = () => {
    const { ctx } = stage;
    const W = stage.width;
    const H = stage.height;
    ctx.save();
    if (shake > 0) ctx.translate(rand(-shake, shake), rand(-shake, shake));
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0d1524');
    g.addColorStop(1, '#0b0f17');
    ctx.fillStyle = g;
    ctx.fillRect(-20, -20, W + 40, H + 40);

    ctx.strokeStyle = '#ef444433';
    ctx.setLineDash([6, 8]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, H * 0.74);
    ctx.lineTo(W, H * 0.74);
    ctx.stroke();
    ctx.setLineDash([]);

    for (const b of blocks) {
      const s = b.r * 2;
      ctx.save();
      ctx.shadowColor = colorOf(b.v);
      ctx.shadowBlur = b.flash > 0 ? 22 : 8;
      ctx.fillStyle = b.flash > 0 ? '#ffffff' : colorOf(b.v);
      rr(ctx, b.x - b.r, b.y - b.r, s, s, 8);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#00000022';
      rr(ctx, b.x - b.r + 3, b.y - b.r + 3, s - 6, s * 0.42, 6);
      ctx.fill();
      ctx.fillStyle = '#0b0f17cc';
      ctx.font = `bold ${Math.max(12, b.r * 0.72)}px ui-monospace, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(b.v), b.x, b.y + 1);
      ctx.restore();
    }

    particles.draw(ctx);

    ctx.save();
    ctx.shadowColor = '#5eead4';
    ctx.shadowBlur = 16;
    ctx.fillStyle = '#5eead4';
    rr(ctx, paddle.x - paddle.w / 2, paddle.y, paddle.w, paddle.h, 6);
    ctx.fill();
    ctx.restore();

    if (stuck) {
      ctx.strokeStyle = '#5eead455';
      ctx.setLineDash([4, 7]);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(ball.x, ball.y);
      ctx.lineTo(ball.x + Math.cos(launchAngle) * 120, ball.y + Math.sin(launchAngle) * 120);
      ctx.stroke();
      ctx.setLineDash([]);
    } else {
      for (let i = 0; i < ball.trail.length; i++) {
        const t = ball.trail[i];
        ctx.globalAlpha = (i / ball.trail.length) * 0.35;
        ctx.fillStyle = '#5eead4';
        ctx.beginPath();
        ctx.arc(t.x, t.y, ball.r * (i / ball.trail.length), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    ctx.save();
    ctx.shadowColor = '#ffffff';
    ctx.shadowBlur = 18;
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, ball.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = '#93a4c3';
    ctx.font = '12px ui-monospace, monospace';
    ctx.textAlign = 'center';
    if (stuck && phase === 'playing') ctx.fillText('CLICK / TAP TO LAUNCH', W / 2, H - 16);
    ctx.restore();
  };

  input.onPointerDown((x) => {
    paddle.target = x;
    launch();
  });

  input.onKey((key) => {
    if (key === ' ') launch();
    else if (key === 'r' && phase !== 'playing') start();
    else if (key === 'enter' && phase !== 'playing') start();
  });

  progression = attachProgression(ui, {
    gameId: 'merge-breaker',
    upgrades: UPGRADES,
    apply: applyUpgrades,
    coresForRun: (result) => (result.level ?? 1) * 2 + Math.floor(result.score / 200),
  });
  progression.refresh();
  updateHud();
  showMenu();

  return { update: step, draw };
}