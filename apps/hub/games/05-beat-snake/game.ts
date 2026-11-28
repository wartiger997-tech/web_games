import type { AudioKit, Input, Stage } from '@webgames/engine';
import { Particles, clamp, loadNumber, rand, saveNumber } from '@webgames/engine';
import type { UI } from '@webgames/ui';
import { attachProgression, type UpgradeDef } from '@webgames/ui';

interface Point { x: number; y: number }
interface Hazard extends Point { spin: number }
interface Deps { stage: Stage; input: Input; audio: AudioKit; ui: UI }

const COLS = 20;
const ROWS = 20;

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
  let snake: Point[] = [];
  let dir: Point = { x: 1, y: 0 };
  let dirQueue: Point[] = [];
  let food: Point = { x: 0, y: 0 };
  let hazards: Hazard[] = [];
  let score = 0;
  let foods = 0;
  let interval = 0.52;
  let beatIndex = 0;
  let nextStep = 0;
  let dashCooldown = 0;
  let dashUntil = 0;
  let shake = 0;
  let swipe: Point | null = null;
  let best = loadNumber('beat-snake-best', 0);
  let dashMax = 8;
  let startInterval = 0.52;
  let scoreMult = 1;
  let progression: ReturnType<typeof attachProgression>;

  const UPGRADES: UpgradeDef[] = [
    { id: 'cooldown', name: 'Quick Dash', desc: '-1 beat dash cooldown per level', max: 4, cost: 25 },
    { id: 'slow', name: 'Slow Start', desc: '+0.02 s starting beat interval', max: 5, cost: 20 },
    { id: 'score', name: 'Score Core', desc: '+10% score per level', max: 5, cost: 20 },
  ];

  const applyUpgrades = (levels: Record<string, number>) => {
    dashMax = Math.max(4, 8 - (levels.cooldown ?? 0));
    startInterval = 0.52 + (levels.slow ?? 0) * 0.02;
    scoreMult = 1 + (levels.score ?? 0) * 0.1;
  };

  const layout = () => {
    const cell = Math.max(10, Math.floor(Math.min((stage.width - 26) / COLS, (stage.height - 150) / ROWS)));
    return { cell, ox: stage.width / 2 - (COLS * cell) / 2, oy: stage.height * 0.54 - (ROWS * cell) / 2 };
  };

  const updateHud = () => {
    const mult = 1 + Math.floor(foods / 5);
    ui.setHud({
      title: '×' + mult + ' · ' + Math.round(60 / interval) + ' BPM',
      stats: [{ label: 'SCORE', value: score }],
      rightStats: [
        { label: 'DASH', value: dashCooldown <= 0 ? 'READY' : dashCooldown + ' BEATS', color: dashCooldown <= 0 ? '#facc15' : '#93a4c3' },
        { label: 'BEST', value: Math.max(best, score) },
      ],
      buttons: [{ id: 'restart', label: 'Restart', onClick: start }],
    });
  };

  const showMenu = () => {
    ui.setOverlay({
      title: 'Beat Snake',
      text: 'The snake moves one tile per beat. Collect orbs, grow, and survive. Press Space / DASH on the downbeat (every 4th beat) to slice through red hazards.',
      buttonLabel: 'Start the Beat',
      onButton: start,
    });
  };

  const spawnFood = () => {
    let x = 0;
    let y = 0;
    let tries = 0;
    do {
      x = Math.floor(Math.random() * COLS);
      y = Math.floor(Math.random() * ROWS);
      tries++;
    } while (tries < 500 && (snake.some((s) => s.x === x && s.y === y) || hazards.some((h) => h.x === x && h.y === y)));
    food = { x, y };
  };

  const addHazard = () => {
    if (hazards.length >= 8) return;
    let x = 0;
    let y = 0;
    let tries = 0;
    do {
      x = Math.floor(Math.random() * COLS);
      y = Math.floor(Math.random() * ROWS);
      tries++;
    } while (tries < 300 && (snake.some((s) => s.x === x && s.y === y) || hazards.some((h) => h.x === x && h.y === y) || (food.x === x && food.y === y)));
    hazards.push({ x, y, spin: rand(0, 6) });
  };

  const start = () => {
    snake = [{ x: 8, y: 10 }, { x: 7, y: 10 }, { x: 6, y: 10 }];
    dir = { x: 1, y: 0 };
    dirQueue = [];
    hazards = [];
    score = 0;
    foods = 0;
    progression.refresh();
    interval = startInterval;
    beatIndex = 0;
    dashCooldown = 0;
    dashUntil = 0;
    shake = 0;
    particles.clear();
    spawnFood();
    addHazard();
    addHazard();
    phase = 'playing';
    nextStep = audio.now() + 0.9;
    ui.setOverlay(null);
    updateHud();
    audio.click();
    ui.toast('FEEL THE BEAT');
  };

  const gameOver = (reason: string) => {
    if (phase !== 'playing') return;
    phase = 'over';
    shake = 12;
    best = Math.max(best, score);
    saveNumber('beat-snake-best', best);
    audio.lose();
    const cores = progression.award({ score });
    ui.setOverlay({
      title: 'Off Beat',
      text: 'Hit ' + reason + '. Dashes only work on the downbeat — watch the four dots.',
      tone: 'lose',
      stats: [
        { label: 'SCORE', value: score },
        { label: 'BEST', value: best },
        { label: 'CORES', value: '+' + cores, color: '#facc15' },
      ],
      buttonLabel: 'Play Again',
      onButton: start,
    });
  };

  const turn = (nx: number, ny: number) => {
    if (phase !== 'playing') return;
    const last = dirQueue.length ? dirQueue[dirQueue.length - 1] : dir;
    if (nx === -last.x && ny === -last.y) return;
    if (nx === last.x && ny === last.y) return;
    if (dirQueue.length < 2) dirQueue.push({ x: nx, y: ny });
  };

  const canDash = () => {
    if (dashCooldown > 0) return false;
    const until = nextStep - audio.now();
    return beatIndex % 4 === 0 || (beatIndex % 4 === 3 && until < 0.2);
  };

  const dash = () => {
    if (phase !== 'playing') return;
    if (!canDash()) { ui.toast('Wait for the downbeat', 900); return; }
    dashCooldown = dashMax;
    dashUntil = audio.now() + interval * 1.15;
    particles.burst(snake[0].x + 0.5, snake[0].y + 0.5, '#a78bfa', 14);
    audio.tone({ freq: 880, dur: 0.12, type: 'sawtooth', vol: 0.05, slideTo: 220 });
    ui.toast('DASH!', 700);
  };

  const step = () => {
    const dashing = audio.now() < dashUntil;
    if (dirQueue.length) dir = dirQueue.shift()!;
    const head = { x: snake[0].x + dir.x, y: snake[0].y + dir.y };

    if (head.x < 0 || head.y < 0 || head.x >= COLS || head.y >= ROWS) { gameOver('WALL'); return; }
    const grow = head.x === food.x && head.y === food.y;
    const body = grow ? snake : snake.slice(0, -1);
    if (body.some((s) => s.x === head.x && s.y === head.y)) { gameOver('SELF'); return; }

    snake.unshift(head);

    const hz = hazards.findIndex((h) => h.x === head.x && h.y === head.y);
    if (hz >= 0) {
      if (dashing) {
        hazards.splice(hz, 1);
        score += 50;
        particles.burst(head.x + 0.5, head.y + 0.5, '#a78bfa', 18);
        audio.tone({ freq: 300, dur: 0.1, type: 'square', vol: 0.04, slideTo: 90 });
        updateHud();
      } else { gameOver('HAZARD'); return; }
    }

    if (grow) {
      foods++;
      const mult = 1 + Math.floor(foods / 5);
      score += Math.round(10 * mult * scoreMult);
      particles.burst(head.x + 0.5, head.y + 0.5, '#5eead4', 10);
      audio.tone({ freq: 660 + (foods % 5) * 60, dur: 0.08, type: 'triangle', vol: 0.04 });
      if (foods % 4 === 0) interval = Math.max(0.26, interval * 0.94);
      if (foods % 5 === 0) {
        addHazard();
        ui.toast('SPEED UP · ×' + (1 + Math.floor(foods / 5)));
      }
      spawnFood();
      updateHud();
    } else {
      snake.pop();
    }

    if (beatIndex % 2 === 0) {
      for (const h of hazards) {
        h.spin += 0.4;
        const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        const d = dirs[Math.floor(Math.random() * 4)];
        const nx = h.x + d[0];
        const ny = h.y + d[1];
        const blocked = nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS ||
          snake.some((s) => s.x === nx && s.y === ny) ||
          hazards.some((o) => o !== h && o.x === nx && o.y === ny) ||
          (food.x === nx && food.y === ny);
        if (!blocked) { h.x = nx; h.y = ny; }
        if (h.x === snake[0].x && h.y === snake[0].y) {
          if (dashing) {
            const index = hazards.indexOf(h);
            if (index >= 0) hazards.splice(index, 1);
            score += 50;
            updateHud();
          } else { gameOver('HAZARD'); return; }
        }
      }
    }

    if (dashCooldown > 0) dashCooldown--;
    beatIndex++;
    updateHud();
  };

  const update = (dt: number) => {
    particles.update(dt);
    shake = Math.max(0, shake - dt * 30);
    if (phase !== 'playing') return;
    const t = audio.now();
    let guard = 0;
    while (t >= nextStep && phase === 'playing' && guard++ < 4) {
      audio.tone({ freq: 150, dur: 0.13, type: 'sine', vol: 0.16, slideTo: 45 });
      audio.noise(0.02, 0.012);
      audio.tone({ freq: [55, 55, 65.4, 49][beatIndex % 4], dur: 0.18, type: 'triangle', vol: 0.05 });
      step();
      nextStep += interval;
    }
  };

  const draw = () => {
    const ctx = stage.ctx;
    const W = stage.width;
    const H = stage.height;
    const { cell, ox, oy } = layout();
    ctx.save();
    if (shake > 0) ctx.translate(rand(-shake, shake), rand(-shake, shake));
    ctx.fillStyle = '#0b0f17';
    ctx.fillRect(-20, -20, W + 40, H + 40);

    const phase01 = clamp(1 - (nextStep - audio.now()) / interval, 0, 1);
    ctx.fillStyle = `rgba(94,234,212,${0.03 + phase01 * 0.05})`;
    ctx.fillRect(ox, oy, COLS * cell, ROWS * cell);

    ctx.strokeStyle = '#ffffff08';
    ctx.lineWidth = 1;
    for (let x = 0; x <= COLS; x++) {
      ctx.beginPath(); ctx.moveTo(ox + x * cell, oy); ctx.lineTo(ox + x * cell, oy + ROWS * cell); ctx.stroke();
    }
    for (let y = 0; y <= ROWS; y++) {
      ctx.beginPath(); ctx.moveTo(ox, oy + y * cell); ctx.lineTo(ox + COLS * cell, oy + y * cell); ctx.stroke();
    }
    ctx.strokeStyle = '#5eead455';
    ctx.lineWidth = 2;
    ctx.strokeRect(ox, oy, COLS * cell, ROWS * cell);

    const fx = ox + (food.x + 0.5) * cell;
    const fy = oy + (food.y + 0.5) * cell;
    const p = 1 + Math.sin(audio.now() * 5) * 0.12;
    ctx.save();
    ctx.shadowColor = '#5eead4';
    ctx.shadowBlur = 18;
    ctx.fillStyle = '#5eead4';
    ctx.beginPath();
    ctx.arc(fx, fy, cell * 0.26 * p, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#5eead466';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(fx, fy, cell * 0.4 * p, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    for (const h of hazards) {
      const hx = ox + (h.x + 0.5) * cell;
      const hy = oy + (h.y + 0.5) * cell;
      ctx.save();
      ctx.translate(hx, hy);
      ctx.rotate(h.spin + audio.now() * 0.8);
      ctx.shadowColor = '#ef4444';
      ctx.shadowBlur = 12;
      ctx.fillStyle = '#7f1d1d';
      const s = cell * 0.34;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const r = i % 2 ? s * 0.55 : s;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = '#f87171';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    }

    const dashing = audio.now() < dashUntil;
    for (let i = snake.length - 1; i >= 0; i--) {
      const s = snake[i];
      const x = ox + s.x * cell;
      const y = oy + s.y * cell;
      const t = i / Math.max(1, snake.length - 1);
      ctx.save();
      if (dashing) { ctx.shadowColor = '#a78bfa'; ctx.shadowBlur = 16; }
      ctx.fillStyle = dashing ? '#c4b5fd' : `hsl(${168 - t * 40}, ${70 - t * 20}%, ${62 - t * 22}%)`;
      const pad = Math.max(1, cell * 0.08);
      rr(ctx, x + pad, y + pad, cell - pad * 2, cell - pad * 2, cell * 0.28);
      ctx.fill();
      if (i === 0) {
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#0b0f17';
        const ex = x + cell / 2 + dir.x * cell * 0.16;
        const ey = y + cell / 2 + dir.y * cell * 0.16;
        const px = -dir.y * cell * 0.16;
        const py = dir.x * cell * 0.16;
        ctx.beginPath(); ctx.arc(ex + px, ey + py, cell * 0.07, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(ex - px, ey - py, cell * 0.07, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }

    particles.draw(ctx);

    const cur = beatIndex % 4;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.arc(W / 2 - 27 + i * 18, 78, 5, 0, Math.PI * 2);
      ctx.fillStyle = i === cur ? (i === 0 ? '#facc15' : '#5eead4') : '#22304a';
      ctx.fill();
    }

    ctx.fillStyle = '#93a4c3';
    ctx.font = '12px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('SPACE / DASH ON THE YELLOW BEAT', W / 2, H - 18);
    ctx.restore();
  };

  input.onKey((key) => {
    if (phase !== 'playing') {
      if (key === 'enter' || key === 'r') start();
      return;
    }
    if (key === 'arrowup' || key === 'w') turn(0, -1);
    else if (key === 'arrowdown' || key === 's') turn(0, 1);
    else if (key === 'arrowleft' || key === 'a') turn(-1, 0);
    else if (key === 'arrowright' || key === 'd') turn(1, 0);
    else if (key === ' ') dash();
    else if (key === 'r' && phase !== 'playing') start();
  });

  input.onPointerDown((x, y) => { swipe = { x, y }; });
  const onPointerUp = (ev: PointerEvent) => {
    if (!swipe || phase !== 'playing') { swipe = null; return; }
    const p = stage.toLocal(ev.clientX, ev.clientY);
    const dx = p.x - swipe.x;
    const dy = p.y - swipe.y;
    if (Math.hypot(dx, dy) < 22) dash();
    else if (Math.abs(dx) > Math.abs(dy)) turn(Math.sign(dx), 0);
    else turn(0, Math.sign(dy));
    swipe = null;
  };
  stage.canvas.addEventListener('pointerup', onPointerUp);

  progression = attachProgression(ui, {
    gameId: 'beat-snake',
    upgrades: UPGRADES,
    apply: applyUpgrades,
    coresForRun: (result) => Math.max(1, Math.floor(result.score / 60)),
  });
  progression.refresh();
  updateHud();
  showMenu();
  return { update, draw };
}