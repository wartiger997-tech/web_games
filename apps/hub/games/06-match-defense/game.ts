import type { AudioKit, Input, Stage } from '@webgames/engine';
import { Particles, clamp, loadNumber, rand, saveNumber } from '@webgames/engine';
import type { UI } from '@webgames/ui';
import { attachProgression, type UpgradeDef } from '@webgames/ui';

interface Tile { c: number; tier: number; pop: number; glow: number }
interface Enemy {
  x: number; y: number; hp: number; maxHp: number; speed: number; r: number;
  dmg: number; boss: boolean; flash: number; wob: number; color: string; dead: boolean;
}
interface Projectile {
  x: number; y: number; target: Enemy | null; dmg: number; color: string; life: number; trail: { x: number; y: number }[];
}
interface Deps { stage: Stage; input: Input; audio: AudioKit; ui: UI }

const COLS = 6;
const ROWS = 6;
const COLORS = ['#f87171', '#60a5fa', '#4ade80', '#facc15'];
const idx = (x: number, y: number) => y * COLS + x;
const inB = (x: number, y: number) => x >= 0 && y >= 0 && x < COLS && y < ROWS;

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
  let board: (Tile | null)[][] = [];
  let enemies: Enemy[] = [];
  let projectiles: Projectile[] = [];
  let base = { hp: 100, maxHp: 100, x: 34 };
  let score = 0;
  let wave = 1;
  let elapsed = 0;
  let spawnTimer = 1.2;
  let bossSpawned = false;
  let combo = 0;
  let resolving = false;
  let resolveTimer = 0;
  let selected: number | null = null;
  let shake = 0;
  let best = loadNumber('match-defense-best', 0);
  let baseBonus = 0;
  let towerStart = 0;
  let damageMult = 1;
  let progression: ReturnType<typeof attachProgression>;

  const UPGRADES: UpgradeDef[] = [
    { id: 'base', name: 'Fortify', desc: '+20 base HP per level', max: 5, cost: 20 },
    { id: 'tower', name: 'Pre-Forged', desc: 'Start with +1 tower tier per level', max: 3, cost: 35 },
    { id: 'damage', name: 'Heavy Rounds', desc: '+5% tower damage per level', max: 5, cost: 25 },
  ];

  const applyUpgrades = (levels: Record<string, number>) => {
    baseBonus = (levels.base ?? 0) * 20;
    towerStart = Math.min(3, levels.tower ?? 0);
    damageMult = 1 + (levels.damage ?? 0) * 0.05;
    if (base) {
      base.maxHp = 100 + baseBonus;
      base.hp = base.maxHp;
    }
    for (const row of board) for (const t of row) {
      if (t) t.tier = Math.min(4, 1 + towerStart);
    }
  };

  const layout = () => {
    const size = Math.floor(Math.min(stage.width * 0.94, stage.height * 0.44));
    const cell = size / COLS;
    return { size, cell, gx: stage.width / 2 - size / 2, gy: stage.height - size - 14 };
  };

  const newTile = (c?: number): Tile => ({ c: c ?? Math.floor(Math.random() * 4), tier: 1, pop: 0, glow: 0 });

  const updateHud = () => {
    ui.setHud({
      title: 'WAVE ' + wave,
      bar: { value: base.hp, max: base.maxHp, color: 'linear-gradient(90deg,#ef4444,#f97316)' },
      stats: [{ label: 'SCORE', value: score.toLocaleString() }],
      rightStats: [{ label: 'COMBO', value: '×' + Math.max(1, combo), color: '#facc15' }],
      buttons: [{ id: 'restart', label: 'Restart', onClick: start }],
    });
  };

  const showMenu = () => {
    ui.setOverlay({
      title: 'Match Defense',
      text: 'Enemies march toward your base. Your towers are the match-3 grid: swap adjacent tiles to match 3+ and every matched tower fires. Same-colour neighbours upgrade tower tiers.',
      buttonLabel: 'Defend',
      onButton: start,
    });
  };

  const makeBoard = () => {
    board = [];
    for (let y = 0; y < ROWS; y++) {
      const row: (Tile | null)[] = [];
      for (let x = 0; x < COLS; x++) {
        let c = 0;
        let guard = 0;
        do {
          c = Math.floor(Math.random() * 4);
          guard++;
        } while (guard < 30 && ((x >= 2 && row[x - 1]?.c === c && row[x - 2]?.c === c) ||
          (y >= 2 && board[y - 1][x]?.c === c && board[y - 2][x]?.c === c)));
        row.push(newTile(c));
      }
      board.push(row);
    }
  };

  const start = () => {
    makeBoard();
    enemies = [];
    projectiles = [];
    particles.clear();
    base = { hp: 100, maxHp: 100, x: 34 };
    progression.refresh();
    base.hp = base.maxHp;
    score = 0;
    wave = 1;
    elapsed = 0;
    spawnTimer = 1.2;
    bossSpawned = false;
    combo = 0;
    resolving = false;
    resolveTimer = 0;
    selected = null;
    shake = 0;
    phase = 'playing';
    ui.setOverlay(null);
    updateHud();
    audio.click();
    ui.toast('MATCH 3 TO FIRE');
  };

  const gameOver = () => {
    phase = 'over';
    best = Math.max(best, score);
    saveNumber('match-defense-best', best);
    audio.lose();
    const cores = progression.award({ score, level: wave });
    ui.setOverlay({
      title: 'Base Destroyed',
      text: 'Match 4+ and same-colour neighbours to raise tower tiers.',
      tone: 'lose',
      stats: [
        { label: 'WAVE', value: wave },
        { label: 'SCORE', value: score.toLocaleString() },
        { label: 'BEST', value: best.toLocaleString() },
        { label: 'CORES', value: '+' + cores, color: '#facc15' },
      ],
      buttonLabel: 'Defend Again',
      onButton: start,
    });
  };

  const findRuns = () => {
    const runs: { cells: number[]; color: number; len: number }[] = [];
    for (let y = 0; y < ROWS; y++) {
      let x = 0;
      while (x < COLS) {
        const c = board[y][x]!.c;
        let e = x + 1;
        while (e < COLS && board[y][e]!.c === c) e++;
        if (e - x >= 3) runs.push({ cells: Array.from({ length: e - x }, (_, i) => idx(x + i, y)), color: c, len: e - x });
        x = e;
      }
    }
    for (let x = 0; x < COLS; x++) {
      let y = 0;
      while (y < ROWS) {
        const c = board[y][x]!.c;
        let e = y + 1;
        while (e < ROWS && board[e][x]!.c === c) e++;
        if (e - y >= 3) runs.push({ cells: Array.from({ length: e - y }, (_, i) => idx(x, y + i)), color: c, len: e - y });
        y = e;
      }
    }
    return runs;
  };

  const areAdjacent = (a: number, b: number) => {
    const ax = a % COLS;
    const ay = Math.floor(a / COLS);
    const bx = b % COLS;
    const by = Math.floor(b / COLS);
    return Math.abs(ax - bx) + Math.abs(ay - by) === 1;
  };

  const fire = (x: number, y: number, color: number, dmg: number) => {
    const { cell, gx, gy } = layout();
    let target: Enemy | null = null;
    let bestX = Infinity;
    for (const e of enemies) {
      if (!e.dead && e.x < bestX) { bestX = e.x; target = e; }
    }
    projectiles.push({ x: gx + (x + 0.5) * cell, y: gy + (y + 0.5) * cell, target, dmg, color: COLORS[color], life: 2.2, trail: [] });
    particles.burst(gx + (x + 0.5) * cell, gy + (y + 0.5) * cell, COLORS[color], 4);
  };

  const collapse = () => {
    for (let x = 0; x < COLS; x++) {
      const col: Tile[] = [];
      for (let y = ROWS - 1; y >= 0; y--) {
        const t = board[y][x];
        if (t) col.push(t);
      }
      for (let y = ROWS - 1; y >= 0; y--) {
        const t = col[ROWS - 1 - y] ?? newTile();
        t.pop = 1;
        board[y][x] = t;
      }
    }
  };

  const resolve = () => {
    const runs = findRuns();
    if (!runs.length) {
      resolving = false;
      combo = 0;
      updateHud();
      return;
    }
    combo++;
    const matched = new Set<number>();
    const runLen = new Map<number, number>();
    for (const r of runs) {
      for (const i of r.cells) {
        matched.add(i);
        runLen.set(i, Math.max(runLen.get(i) ?? 0, r.len));
      }
    }
    for (const i of matched) {
      const x = i % COLS;
      const y = Math.floor(i / COLS);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (!inB(x + dx, y + dy)) continue;
        const n = idx(x + dx, y + dy);
        if (matched.has(n)) continue;
        const t = board[y + dy][x + dx]!;
        if (t.c === board[y][x]!.c && t.tier < 4) {
          t.tier++;
          t.glow = 1;
          t.pop = 1;
        }
      }
    }
    for (const i of matched) {
      const x = i % COLS;
      const y = Math.floor(i / COLS);
      const t = board[y][x]!;
      const dmg = 4 * t.tier * (1 + 0.4 * ((runLen.get(i) ?? 3) - 3)) * damageMult;
      fire(x, y, t.c, dmg);
      t.pop = 1;
    }
    score += matched.size * 10 * combo;
    for (const i of matched) board[Math.floor(i / COLS)][i % COLS] = null;
    collapse();
    resolveTimer = 0.17;
    audio.tone({ freq: 600 + combo * 60, dur: 0.06, type: 'triangle', vol: 0.03 });
    updateHud();
  };

  const swap = (a: number, b: number) => {
    const ax = a % COLS;
    const ay = Math.floor(a / COLS);
    const bx = b % COLS;
    const by = Math.floor(b / COLS);
    const t = board[ay][ax];
    board[ay][ax] = board[by][bx];
    board[by][bx] = t;
    if (!findRuns().length) {
      const t2 = board[ay][ax];
      board[ay][ax] = board[by][bx];
      board[by][bx] = t2;
      shake = 4;
      audio.tone({ freq: 140, dur: 0.08, type: 'square', vol: 0.025 });
      return;
    }
    resolving = true;
    resolveTimer = 0;
    audio.click();
  };

  const spawnEnemy = (boss: boolean) => {
    const hp = boss ? 320 + wave * 40 : 18 + wave * 4;
    enemies.push({
      x: stage.width + 30,
      y: layout().gy * 0.46 + rand(-26, 26),
      hp,
      maxHp: hp,
      speed: boss ? 16 : rand(22, 34) + wave * 1.6,
      r: boss ? 26 : 13,
      dmg: boss ? 30 : 8,
      boss,
      flash: 0,
      wob: rand(0, 7),
      color: boss ? '#f472b6' : ['#94a3b8', '#fbbf24', '#f87171'][Math.floor(Math.random() * 3)],
      dead: false,
    });
  };

  const update = (dt: number) => {
    particles.update(dt);
    if (phase !== 'playing') return;
    elapsed += dt;
    shake = Math.max(0, shake - dt * 30);
    for (const row of board) {
      for (const t of row) {
        if (!t) continue;
        t.pop = Math.max(0, t.pop - dt * 4);
        t.glow = Math.max(0, t.glow - dt * 2);
      }
    }

    const newWave = 1 + Math.floor(elapsed / 18);
    if (newWave !== wave) {
      wave = newWave;
      if (wave % 5 === 0 && !bossSpawned) {
        bossSpawned = true;
        spawnEnemy(true);
        ui.toast('WAVE ' + wave + ' — BOSS');
      } else {
        bossSpawned = false;
        ui.toast('WAVE ' + wave, 1100);
      }
      updateHud();
    }

    spawnTimer -= dt;
    if (spawnTimer <= 0 && enemies.length < 42) {
      spawnEnemy(false);
      spawnTimer = Math.max(0.42, 1.5 - wave * 0.07);
    }

    if (resolving) {
      resolveTimer -= dt;
      if (resolveTimer <= 0) resolve();
    }

    for (const e of enemies) {
      e.flash = Math.max(0, e.flash - dt);
      e.wob += dt * 5;
      e.x -= e.speed * dt;
      e.y += Math.sin(e.wob) * 8 * dt;
      if (e.x < base.x + 18) {
        e.dead = true;
        base.hp -= e.dmg;
        shake = 10;
        particles.burst(base.x + 20, e.y, '#ef4444', 14);
        audio.hit();
        updateHud();
        if (base.hp <= 0) { base.hp = 0; updateHud(); gameOver(); return; }
      }
    }
    enemies = enemies.filter((e) => !e.dead);

    for (const p of projectiles) {
      p.life -= dt;
      if (p.target && (p.target.dead || p.target.hp <= 0)) p.target = null;
      if (!p.target) {
        let bestX = Infinity;
        for (const e of enemies) {
          if (!e.dead && e.x < bestX) { bestX = e.x; p.target = e; }
        }
      }
      const tx = p.target ? p.target.x : p.x;
      const ty = p.target ? p.target.y : -40;
      const dx = tx - p.x;
      const dy = ty - p.y;
      const d = Math.hypot(dx, dy) || 1;
      p.trail.push({ x: p.x, y: p.y });
      if (p.trail.length > 6) p.trail.shift();
      p.x += (dx / d) * 760 * dt;
      p.y += (dy / d) * 760 * dt;
      if (p.target && d < 14) {
        const e = p.target;
        e.hp -= p.dmg;
        e.flash = 0.1;
        p.life = 0;
        particles.burst(p.x, p.y, p.color, 5);
        if (e.hp <= 0) {
          e.dead = true;
          score += e.boss ? 300 : 15;
          particles.burst(e.x, e.y, e.color, e.boss ? 30 : 10);
          if (e.boss) { ui.toast('BOSS DOWN +300'); audio.win(); }
          updateHud();
        }
      }
      if (p.y < -30) p.life = 0;
    }
    projectiles = projectiles.filter((p) => p.life > 0);
  };

  const draw = () => {
    const ctx = stage.ctx;
    const W = stage.width;
    const H = stage.height;
    const { size, cell, gx, gy } = layout();
    const laneY = Math.max(90, gy * 0.46);
    ctx.save();
    if (shake > 0) ctx.translate(rand(-shake, shake), rand(-shake, shake));
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0d1524');
    g.addColorStop(1, '#0b0f17');
    ctx.fillStyle = g;
    ctx.fillRect(-20, -20, W + 40, H + 40);

    ctx.strokeStyle = '#22304a';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 10]);
    ctx.beginPath();
    ctx.moveTo(0, laneY);
    ctx.lineTo(W, laneY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#ffffff05';
    ctx.fillRect(0, laneY - 42, W, 84);

    ctx.save();
    ctx.shadowColor = base.hp > 40 ? '#5eead4' : '#ef4444';
    ctx.shadowBlur = 18;
    ctx.fillStyle = base.hp > 40 ? '#134e4a' : '#7f1d1d';
    rr(ctx, base.x - 16, laneY - 34, 34, 68, 8);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = base.hp > 40 ? '#5eead4' : '#f87171';
    ctx.lineWidth = 2;
    rr(ctx, base.x - 16, laneY - 34, 34, 68, 8);
    ctx.stroke();
    ctx.fillStyle = '#e8eefc';
    ctx.font = 'bold 11px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('BASE', base.x + 1, laneY + 4);
    ctx.restore();

    for (const e of enemies) {
      ctx.save();
      ctx.fillStyle = e.flash > 0 ? '#ffffff' : e.color;
      ctx.shadowColor = e.color;
      ctx.shadowBlur = e.boss ? 22 : 8;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#0b0f17';
      ctx.beginPath(); ctx.arc(e.x - e.r * 0.3, e.y - e.r * 0.2, e.r * 0.14, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(e.x + e.r * 0.3, e.y - e.r * 0.2, e.r * 0.14, 0, Math.PI * 2); ctx.fill();
      if (e.hp < e.maxHp) {
        const w = e.r * 2;
        ctx.fillStyle = '#0008';
        ctx.fillRect(e.x - w / 2, e.y - e.r - 9, w, 4);
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(e.x - w / 2, e.y - e.r - 9, w * clamp(e.hp / e.maxHp, 0, 1), 4);
      }
      ctx.restore();
    }

    for (const p of projectiles) {
      for (let i = 0; i < p.trail.length; i++) {
        ctx.globalAlpha = (i / p.trail.length) * 0.4;
        ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.arc(p.trail[i].x, p.trail[i].y, 3, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.save();
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 12;
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    ctx.fillStyle = '#0d1523';
    rr(ctx, gx - 8, gy - 8, size + 16, size + 16, 14);
    ctx.fill();
    ctx.strokeStyle = '#22304a';
    ctx.lineWidth = 2;
    rr(ctx, gx - 8, gy - 8, size + 16, size + 16, 14);
    ctx.stroke();

    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const t = board[y][x];
        if (!t) continue;
        const px = gx + x * cell;
        const py = gy + y * cell;
        const pad = cell * 0.07;
        const sc = 1 + t.pop * 0.08;
        ctx.save();
        ctx.translate(px + cell / 2, py + cell / 2);
        ctx.scale(sc, sc);
        ctx.translate(-cell / 2, -cell / 2);
        ctx.fillStyle = COLORS[t.c];
        if (t.glow > 0) {
          ctx.shadowColor = '#ffffff';
          ctx.shadowBlur = 18 * t.glow;
        }
        rr(ctx, pad, pad, cell - pad * 2, cell - pad * 2, cell * 0.18);
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#00000022';
        rr(ctx, pad + 3, pad + 3, cell - pad * 2 - 6, (cell - pad * 2) * 0.4, cell * 0.12);
        ctx.fill();
        if (t.tier > 1) {
          ctx.fillStyle = '#0b0f17cc';
          ctx.font = `bold ${cell * 0.3}px ui-monospace, monospace`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('T' + t.tier, cell / 2, cell / 2 + 1);
        }
        if (selected === idx(x, y)) {
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 3;
          rr(ctx, pad, pad, cell - pad * 2, cell - pad * 2, cell * 0.18);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    particles.draw(ctx);
    ctx.restore();
  };

  const cellAt = (x: number, y: number): number | null => {
    const { cell, gx, gy } = layout();
    const cx = Math.floor((x - gx) / cell);
    const cy = Math.floor((y - gy) / cell);
    return inB(cx, cy) ? idx(cx, cy) : null;
  };

  input.onPointerDown((x, y) => {
    if (phase !== 'playing' || resolving) return;
    const c = cellAt(x, y);
    if (c === null) { selected = null; return; }
    if (selected === null) selected = c;
    else if (selected === c) selected = null;
    else if (areAdjacent(selected, c)) { swap(selected, c); selected = null; }
    else selected = c;
  });

  input.onKey((key) => {
    if ((key === 'r' || key === 'enter') && phase !== 'playing') start();
  });

  makeBoard();
  progression = attachProgression(ui, {
    gameId: 'match-defense',
    upgrades: UPGRADES,
    apply: applyUpgrades,
    coresForRun: (result) => (result.level ?? 1) * 2 + Math.floor(result.score / 150),
  });
  progression.refresh();
  updateHud();
  showMenu();
  return { update, draw };
}