import type { AudioKit, Input, Stage } from '@webgames/engine';
import { Particles, clamp, loadNumber, rand, saveNumber } from '@webgames/engine';
import type { UI } from '@webgames/ui';
import { attachProgression, type UpgradeDef } from '@webgames/ui';

interface Block { x: number; w: number }
interface Moving { x: number; w: number; dir: number }
interface Falling { x: number; w: number; y: number; vy: number }
interface Deps { stage: Stage; input: Input; audio: AudioKit; ui: UI }

const BH = 30;
const base = (h: number) => h - 74;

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
  let blocks: Block[] = [];
  let moving: Moving = { x: 0, w: 180, dir: 1 };
  let falling: Falling | null = null;
  let camera = 0;
  let score = 0;
  let combo = 0;
  let speed = 175;
  let shake = 0;
  let perfectFlash = 0;
  let dropping = false;
  let best = loadNumber('stack-tower-best', 0);
  let perfectWindow = 4;
  let speedMult = 1;
  let startWidth = 180;
  let progression: ReturnType<typeof attachProgression>;

  const UPGRADES: UpgradeDef[] = [
    { id: 'perfect', name: 'Steady Hands', desc: '+1 px perfect window per level', max: 5, cost: 20 },
    { id: 'slow', name: 'Slow Slide', desc: '-3% block speed per level', max: 5, cost: 25 },
    { id: 'width', name: 'Wide Base', desc: '+4 px starting width per level', max: 5, cost: 20 },
  ];

  const applyUpgrades = (levels: Record<string, number>) => {
    perfectWindow = 4 + (levels.perfect ?? 0);
    speedMult = 1 - (levels.slow ?? 0) * 0.03;
    startWidth = 180 + (levels.width ?? 0) * 4;
  };

  const updateHud = () => {
    if (score > best) {
      best = score;
      saveNumber('stack-tower-best', best);
    }
    ui.setHud({
      title: 'HEIGHT ' + score,
      stats: [
        { label: 'BEST', value: best },
        { label: 'PERFECT', value: '×' + combo, color: '#facc15' },
      ],
      buttons: [{ id: 'restart', label: 'Restart', onClick: start }],
    });
  };

  const showMenu = () => {
    ui.setOverlay({
      title: 'Stack Tower',
      text: 'Tap or press Space to drop the sliding block. Only the overlap survives — line it up perfectly to keep the full width and build a combo.',
      buttonLabel: 'Build',
      onButton: start,
    });
  };

  const movingY = () => base(stage.height) + camera - (blocks.length + 1) * BH;

  const spawnMoving = () => {
    const w = blocks[blocks.length - 1].w;
    const fromLeft = Math.random() < 0.5;
    moving = { x: fromLeft ? 0 : stage.width - w, w, dir: fromLeft ? 1 : -1 };
    speed = Math.min(560, (175 + blocks.length * 7) * speedMult);
  };

  const start = () => {
    blocks = [{ x: stage.width / 2 - startWidth / 2, w: startWidth }];
    progression.refresh();
    score = 0;
    combo = 0;
    camera = 0;
    particles.clear();
    shake = 0;
    perfectFlash = 0;
    dropping = false;
    falling = null;
    spawnMoving();
    phase = 'playing';
    ui.setOverlay(null);
    updateHud();
    audio.click();
  };

  const gameOver = () => {
    phase = 'over';
    audio.lose();
    const cores = progression.award({ score });
    ui.setOverlay({
      title: 'Tower Toppled',
      text: 'Only the overlap survives.',
      tone: 'lose',
      stats: [
        { label: 'HEIGHT', value: score },
        { label: 'BEST', value: best },
        { label: 'STREAK', value: '×' + combo },
        { label: 'CORES', value: '+' + cores, color: '#facc15' },
      ],
      buttonLabel: 'Build Again',
      onButton: start,
    });
    updateHud();
  };

  const drop = () => {
    if (phase !== 'playing' || dropping) return;
    const prev = blocks[blocks.length - 1];
    const left = Math.max(moving.x, prev.x);
    const right = Math.min(moving.x + moving.w, prev.x + prev.w);
    const overlap = right - left;

    if (overlap <= 0) {
      dropping = true;
      falling = { x: moving.x, w: moving.w, y: movingY(), vy: 0 };
      shake = 8;
      audio.lose();
      return;
    }

    const perfect = Math.abs(moving.x - prev.x) <= perfectWindow;
    if (perfect) {
      combo++;
      score += 2 + combo;
      perfectFlash = 1;
      particles.burst(moving.x + moving.w / 2, movingY(), '#facc15', 16, { speedMin: 50, speedMax: 240 });
      audio.merge(combo);
      ui.toast('PERFECT ×' + combo, 1000);
    } else {
      combo = 0;
      audio.hit();
      particles.burst(left + overlap / 2, movingY() + BH, '#5eead4', 6);
    }

    blocks.push({ x: perfect ? prev.x : left, w: perfect ? prev.w : overlap });
    score++;
    updateHud();
    spawnMoving();
  };

  const update = (dt: number) => {
    particles.update(dt);
    if (phase !== 'playing') return;
    shake = Math.max(0, shake - dt * 30);
    perfectFlash = Math.max(0, perfectFlash - dt * 2.5);

    if (dropping && falling) {
      falling.vy += 1400 * dt;
      falling.y += falling.vy * dt;
      if (falling.y > stage.height + 80) {
        falling = null;
        gameOver();
      }
    } else if (!dropping) {
      moving.x += moving.dir * speed * dt;
      if (moving.x < 0) { moving.x = 0; moving.dir = 1; }
      if (moving.x + moving.w > stage.width) { moving.x = stage.width - moving.w; moving.dir = -1; }
    }

    const target = Math.max(0, stage.height * 0.4 - base(stage.height) + (blocks.length + 1) * BH);
    camera += (target - camera) * Math.min(1, dt * 6);
  };

  const drawBlock = (x: number, y: number, w: number, hue: number, alpha = 1) => {
    const ctx = stage.ctx;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = `hsl(${hue}, 62%, 52%)`;
    rr(ctx, x, y, w, BH, 4);
    ctx.fill();
    ctx.fillStyle = `hsl(${hue}, 70%, 68%)`;
    rr(ctx, x, y, w, 7, 3);
    ctx.fill();
    ctx.fillStyle = '#00000022';
    ctx.fillRect(x, y + BH - 5, w, 5);
    ctx.globalAlpha = 1;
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

    ctx.fillStyle = '#ffffff12';
    for (let i = 0; i < 40; i++) ctx.fillRect((i * 97.13) % W, (i * 57.7) % (H * 0.7), 2, 2);

    const groundY = base(H) + camera;
    ctx.fillStyle = '#0d1524';
    ctx.fillRect(0, groundY + BH, W, H);
    ctx.strokeStyle = '#5eead455';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, groundY + BH);
    ctx.lineTo(W, groundY + BH);
    ctx.stroke();

    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      const y = base(H) + camera - (i + 1) * BH;
      if (y > H + 40 || y < -60) continue;
      drawBlock(b.x, y, b.w, (i * 9 + 190) % 360);
    }

    if (falling) {
      drawBlock(falling.x, falling.y, falling.w, (blocks.length * 9 + 190) % 360, 0.9);
    } else if (!dropping && phase === 'playing') {
      ctx.save();
      ctx.shadowColor = '#5eead4';
      ctx.shadowBlur = 16;
      drawBlock(moving.x, movingY(), moving.w, (blocks.length * 9 + 190) % 360);
      ctx.restore();
      ctx.strokeStyle = '#ffffff18';
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.moveTo(moving.x + moving.w / 2, movingY() + BH);
      ctx.lineTo(moving.x + moving.w / 2, groundY + BH);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    if (perfectFlash > 0) {
      ctx.fillStyle = `rgba(250,204,21,${perfectFlash * 0.12})`;
      ctx.fillRect(0, 0, W, H);
    }

    particles.draw(ctx);
    ctx.fillStyle = '#93a4c3';
    ctx.font = '12px ui-monospace, monospace';
    ctx.textAlign = 'center';
    if (phase === 'playing' && !dropping) ctx.fillText('TAP / SPACE TO DROP', W / 2, H - 24);
    ctx.restore();
  };

  input.onPointerDown(() => drop());
  input.onKey((key) => {
    if (key === ' ' || key === 'arrowdown') drop();
    else if (key === 'r' && phase !== 'playing') start();
    else if (key === 'enter' && phase !== 'playing') start();
  });

  progression = attachProgression(ui, {
    gameId: 'stack-tower',
    upgrades: UPGRADES,
    apply: applyUpgrades,
    coresForRun: (result) => Math.max(1, Math.floor(result.score / 2)),
  });
  progression.refresh();
  updateHud();
  showMenu();
  return { update, draw };
}