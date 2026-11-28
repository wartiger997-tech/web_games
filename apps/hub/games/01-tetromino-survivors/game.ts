import type { AudioKit, Input, Stage } from '@webgames/engine';
import { Particles, clamp, loadNumber, rand, saveNumber } from '@webgames/engine';
import type { UI } from '@webgames/ui';
import { attachProgression, type UpgradeDef } from '@webgames/ui';

type PieceType = 'R' | 'B' | 'G' | 'Y' | 'P';
interface Piece { type: PieceType; cells: [number, number][]; tier: number }
interface Enemy {
  x: number; y: number; r: number; hp: number; maxHp: number; speed: number;
  dmg: number; boss: boolean; flash: number; wob: number;
}
interface Bullet {
  x: number; y: number; vx: number; vy: number; dmg: number; pierce: number;
  color: string; life: number; hit: Set<Enemy>;
}
interface Pickup { x: number; y: number; type: PieceType; bob: number; life: number; dead?: boolean }
interface Stats { dmg: number; rate: number; multi: number; pierce: number; maxHp: number; regen: number; color: string }
interface Deps { stage: Stage; input: Input; audio: AudioKit; ui: UI }

const TYPES: Record<PieceType, { name: string; color: string; glow: string }> = {
  R: { name: 'Overcharge', color: '#f87171', glow: '#ef4444' },
  B: { name: 'Rapid Fire', color: '#60a5fa', glow: '#3b82f6' },
  G: { name: 'Vitality', color: '#4ade80', glow: '#22c55e' },
  Y: { name: 'Multishot', color: '#facc15', glow: '#eab308' },
  P: { name: 'Pierce', color: '#c084fc', glow: '#a855f7' },
};
const SHAPES: [number, number][][] = [
  [[0, 0], [1, 0], [2, 0], [1, 1]],
  [[0, 0], [1, 0], [0, 1], [1, 1]],
  [[0, 0], [1, 0], [2, 0], [3, 0]],
  [[0, 0], [1, 0], [2, 0], [0, 1]],
  [[0, 0], [1, 0], [2, 0], [2, 1]],
  [[1, 0], [2, 0], [0, 1], [1, 1]],
];
const COLS = 6;
const ROWS = 4;
const QUEUE_MAX = 3;
const TYPES_LIST: PieceType[] = ['R', 'B', 'G', 'Y', 'P'];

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
  let player = { x: 0, y: 0, r: 14, hp: 100, speed: 235, face: 0 };
  let enemies: Enemy[] = [];
  let bullets: Bullet[] = [];
  let pickups: Pickup[] = [];
  let queue: Piece[] = [];
  let grid: (Piece | null)[][] = [];
  let selected: number | null = null;
  let bagOpen = false;
  let wave = 1;
  let score = 0;
  let spawnLeft = 8;
  let spawnTimer = 0;
  let fireCd = 0;
  let invuln = 0;
  let elapsed = 0;
  let shake = 0;
  let hudTimer = 0;
  let stats: Stats = { dmg: 10, rate: 0.42, multi: 1, pierce: 0, maxHp: 100, regen: 0, color: '#5eead4' };
  let best = loadNumber('tetromino-best', 0);
  let magnetBonus = 0;
  let progression: ReturnType<typeof attachProgression>;

  const UPGRADES: UpgradeDef[] = [
    { id: 'vitality', name: 'Reinforced Suit', desc: '+10 max HP per level', max: 5, cost: 20 },
    { id: 'power', name: 'Overclock', desc: '+1.5 weapon damage per level', max: 5, cost: 25 },
    { id: 'magnet', name: 'Scavenger', desc: '+20 pickup magnet radius per level', max: 4, cost: 20 },
  ];

  const applyUpgrades = (levels: Record<string, number>) => {
    stats = computeStats();
    stats.maxHp += (levels.vitality ?? 0) * 10;
    stats.dmg += (levels.power ?? 0) * 1.5;
    magnetBonus = (levels.magnet ?? 0) * 20;
    if (player) player.hp = Math.min(player.hp || stats.maxHp, stats.maxHp);
  };

  const makePiece = (type?: PieceType): Piece => {
    const cells = SHAPES[Math.floor(Math.random() * SHAPES.length)].map(([x, y]) => [x, y] as [number, number]);
    return { type: type ?? TYPES_LIST[Math.floor(Math.random() * TYPES_LIST.length)], cells, tier: 1 };
  };

  const rotateCells = (cells: [number, number][]): [number, number][] => {
    const rotated = cells.map(([x, y]) => [-y, x] as [number, number]);
    const minX = Math.min(...rotated.map((c) => c[0]));
    const minY = Math.min(...rotated.map((c) => c[1]));
    return rotated.map(([x, y]) => [x - minX, y - minY] as [number, number]);
  };

  const computeStats = (): Stats => {
    const s: Stats = { dmg: 10, rate: 0.42, multi: 1, pierce: 0, maxHp: 100, regen: 0, color: '#5eead4' };
    const count: Record<PieceType, number> = { R: 0, B: 0, G: 0, Y: 0, P: 0 };
    for (const row of grid) for (const p of row) if (p) count[p.type] += p.tier;
    s.dmg += count.R * 2.2;
    s.rate = Math.max(0.1, 0.42 / (1 + count.B * 0.07));
    s.maxHp += count.G * 9;
    s.regen = count.G * 0.35;
    s.multi = 1 + Math.floor(count.Y / 3);
    s.pierce = Math.min(4, Math.floor(count.P / 2));
    const bestType = [...TYPES_LIST].sort((a, b) => count[b] - count[a])[0];
    if (count[bestType] > 0) s.color = TYPES[bestType].color;
    return s;
  };

  const updateHud = () => {
    const buttons = [{ id: 'bag', label: bagOpen ? 'Close Bag' : '🎒 Bag (' + (queue.length + grid.flat().filter(Boolean).length) + ')', onClick: toggleBag, active: bagOpen }];
    if (bagOpen && selected !== null && queue[selected]) buttons.push({ id: 'rotate', label: '⟳ Rotate', onClick: rotateSelected, active: false });
    ui.setHud({
      title: 'WAVE ' + wave,
      bar: { value: player.hp, max: stats.maxHp, color: 'linear-gradient(90deg,#ef4444,#f97316)' },
      stats: [{ label: 'SCORE', value: score }],
      buttons,
    });
  };

  const showMenu = () => {
    ui.setOverlay({
      title: 'Tetromino Survivors',
      text: 'Auto-fire is always on. Collect tetromino drops, then pack them into your backpack. Adjacent matching pieces merge and overcharge.',
      buttonLabel: 'Play',
      onButton: start,
    });
  };

  const start = () => {
    player = { x: stage.width / 2, y: stage.height / 2, r: 14, hp: 100, speed: 235, face: 0 };
    enemies = [];
    bullets = [];
    pickups = [];
    queue = [];
    grid = Array.from({ length: ROWS }, () => Array<Piece | null>(COLS).fill(null));
    selected = null;
    bagOpen = false;
    wave = 1;
    score = 0;
    spawnLeft = 8;
    spawnTimer = 0;
    fireCd = 0;
    invuln = 0;
    elapsed = 0;
    shake = 0;
    particles.clear();
    stats = computeStats();
    player.hp = stats.maxHp;
    progression.refresh();
    player.hp = stats.maxHp;
    phase = 'playing';
    ui.setOverlay(null);
    updateHud();
    audio.click();
    ui.toast('WAVE 1 — collect the drops');
  };

  const gameOver = () => {
    phase = 'over';
    bagOpen = false;
    best = Math.max(best, score);
    saveNumber('tetromino-best', best);
    audio.lose();
    const cores = progression.award({ score, level: wave });
    ui.setOverlay({
      title: 'Run Over',
      text: 'Pack matching tetrominoes next to each other to overcharge them.',
      tone: 'lose',
      stats: [
        { label: 'WAVE', value: wave },
        { label: 'SCORE', value: score },
        { label: 'BEST', value: best },
        { label: 'CORES', value: '+' + cores, color: '#facc15' },
      ],
      buttonLabel: 'Play Again',
      onButton: start,
    });
  };

  const toggleBag = () => {
    if (phase !== 'playing') return;
    bagOpen = !bagOpen;
    if (!bagOpen) selected = null;
    updateHud();
  };

  const rotateSelected = () => {
    if (bagOpen && selected !== null && queue[selected]) {
      queue[selected].cells = rotateCells(queue[selected].cells);
      audio.click();
    }
  };

  const bagLayout = () => {
    const cell = clamp(Math.min(stage.width, stage.height) / 15, 26, 48);
    const gw = COLS * cell;
    const gh = ROWS * cell;
    return { cell, gw, gh, gx: stage.width / 2 - gw / 2, gy: stage.height / 2 - gh / 2 - 26 };
  };

  const bagClick = (x: number, y: number) => {
    const L = bagLayout();
    const slotW = L.cell * 2.2;
    const gap = 10;
    const totalW = QUEUE_MAX * slotW + (QUEUE_MAX - 1) * gap;
    const qx = stage.width / 2 - totalW / 2;
    const qy = L.gy + L.gh + 26;
    for (let i = 0; i < QUEUE_MAX; i++) {
      const sx = qx + i * (slotW + gap);
      if (x >= sx && x <= sx + slotW && y >= qy && y <= qy + slotW) {
        if (queue[i]) selected = selected === i ? null : i;
        updateHud();
        return;
      }
    }
    if (selected === null || !queue[selected]) return;
    const cx = Math.floor((x - L.gx) / L.cell);
    const cy = Math.floor((y - L.gy) / L.cell);
    if (cx < 0 || cy < 0 || cx >= COLS || cy >= ROWS) return;
    const piece = queue[selected];
    const abs = piece.cells.map(([px, py]) => [px + cx, py + cy] as [number, number]);
    if (abs.some(([ax, ay]) => ax < 0 || ay < 0 || ax >= COLS || ay >= ROWS || grid[ay][ax])) return;
    for (const [ax, ay] of abs) grid[ay][ax] = piece;
    queue.splice(selected, 1);
    selected = null;

    let merged = 0;
    for (const [ax, ay] of abs) {
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = ax + dx;
        const ny = ay + dy;
        if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) continue;
        const other = grid[ny][nx];
        if (other && other !== piece && other.type === piece.type) {
          if (piece.tier < 5) piece.tier++;
          if (other.tier < 5) other.tier++;
          merged++;
          particles.burst(L.gx + (nx + 0.5) * L.cell, L.gy + (ny + 0.5) * L.cell, TYPES[piece.type].color, 10);
        }
      }
    }
    if (merged) {
      score += merged * 25;
      audio.merge(merged);
      ui.toast('MERGE ×' + merged + '  +' + merged * 25);
    } else {
      audio.click();
      ui.toast(TYPES[piece.type].name + ' packed', 900);
    }
    const oldMax = stats.maxHp;
    stats = computeStats();
    player.hp = clamp(player.hp + (stats.maxHp - oldMax), 1, stats.maxHp);
    updateHud();
  };

  const spawnEnemy = () => {
    const edge = Math.floor(Math.random() * 4);
    let x = 0;
    let y = 0;
    if (edge === 0) { x = rand(0, stage.width); y = -30; }
    else if (edge === 1) { x = stage.width + 30; y = rand(0, stage.height); }
    else if (edge === 2) { x = rand(0, stage.width); y = stage.height + 30; }
    else { x = -30; y = rand(0, stage.height); }
    const boss = wave % 5 === 0 && spawnLeft === 1;
    const hp = boss ? 260 + wave * 45 : 18 + wave * 5;
    enemies.push({
      x, y, r: boss ? 34 : rand(11, 16), hp, maxHp: hp,
      speed: boss ? 42 : rand(38, 62) + wave * 2.2,
      dmg: boss ? 22 : 8, boss, flash: 0, wob: rand(0, 7),
    });
  };

  const dropPiece = (x: number, y: number) => {
    pickups.push({ x, y, type: TYPES_LIST[Math.floor(Math.random() * TYPES_LIST.length)], bob: rand(0, 7), life: 22 });
  };

  const update = (dt: number) => {
    particles.update(dt);
    if (phase !== 'playing') return;
    const scale = bagOpen ? 0.12 : 1;
    const sdt = dt * scale;
    elapsed += sdt;
    shake = Math.max(0, shake - dt * 30);
    invuln = Math.max(0, invuln - sdt);

    const axis = bagOpen ? { x: 0, y: 0 } : input.axis();
    player.x = clamp(player.x + axis.x * player.speed * sdt, player.r, stage.width - player.r);
    player.y = clamp(player.y + axis.y * player.speed * sdt, player.r, stage.height - player.r);
    if (Math.hypot(axis.x, axis.y) > 0.1) player.face = Math.atan2(axis.y, axis.x);
    if (stats.regen > 0) player.hp = Math.min(stats.maxHp, player.hp + stats.regen * sdt);

    fireCd -= sdt;
    if (fireCd <= 0) {
      let target: Enemy | null = null;
      let bd = Infinity;
      for (const e of enemies) {
        const d = (e.x - player.x) ** 2 + (e.y - player.y) ** 2;
        if (d < bd) { bd = d; target = e; }
      }
      if (target) {
        fireCd = stats.rate;
        const baseAngle = Math.atan2(target.y - player.y, target.x - player.x);
        for (let i = 0; i < stats.multi; i++) {
          const a = baseAngle + (i - (stats.multi - 1) / 2) * 0.16;
          bullets.push({ x: player.x, y: player.y, vx: Math.cos(a) * 540, vy: Math.sin(a) * 540, dmg: stats.dmg, pierce: stats.pierce, color: stats.color, life: 1.5, hit: new Set() });
        }
      }
    }

    if (spawnLeft > 0) {
      spawnTimer -= sdt;
      if (spawnTimer <= 0) {
        spawnEnemy();
        spawnLeft--;
        spawnTimer = Math.max(0.22, 0.95 - wave * 0.05);
      }
    }

    for (const e of enemies) {
      e.flash = Math.max(0, e.flash - sdt);
      const a = Math.atan2(player.y - e.y, player.x - e.x);
      e.x += Math.cos(a) * e.speed * sdt;
      e.y += Math.sin(a) * e.speed * sdt;
      e.wob += sdt * 6;
      if (invuln <= 0 && (e.x - player.x) ** 2 + (e.y - player.y) ** 2 < (e.r + player.r) ** 2) {
        player.hp -= e.dmg;
        invuln = 0.55;
        shake = 8;
        particles.burst(player.x, player.y, '#ef4444', 8);
        if (player.hp <= 0) { gameOver(); return; }
      }
    }

    for (const b of bullets) {
      b.x += b.vx * sdt;
      b.y += b.vy * sdt;
      b.life -= sdt;
      for (const e of enemies) {
        if (e.hp <= 0 || b.hit.has(e)) continue;
        if ((b.x - e.x) ** 2 + (b.y - e.y) ** 2 < (e.r + 5) ** 2) {
          e.hp -= b.dmg;
          e.flash = 0.1;
          b.hit.add(e);
          particles.burst(b.x, b.y, b.color, 3);
          if (b.pierce > 0) b.pierce--;
          else b.life = 0;
          if (e.hp <= 0) {
            score += e.boss ? 250 : 10;
            particles.burst(e.x, e.y, e.boss ? '#f87171' : '#94a3b8', e.boss ? 26 : 8);
            if (e.boss || Math.random() < 0.16) dropPiece(e.x, e.y);
            if (e.boss) {
              player.hp = Math.min(stats.maxHp, player.hp + 25);
              ui.toast('BOSS DOWN  +250');
              audio.win();
            }
          }
        }
      }
    }
    bullets = bullets.filter((b) => b.life > 0 && b.x > -40 && b.x < stage.width + 40 && b.y > -40 && b.y < stage.height + 40);
    enemies = enemies.filter((e) => e.hp > 0);

    for (const p of pickups) {
      p.life -= sdt;
      p.bob += sdt * 4;
      const d = Math.hypot(player.x - p.x, player.y - p.y);
      if (d < 110 + magnetBonus && d > 0) {
        p.x += ((player.x - p.x) / d) * 260 * sdt;
        p.y += ((player.y - p.y) / d) * 260 * sdt;
      }
      if (d < player.r + 12) {
        p.dead = true;
        if (queue.length < QUEUE_MAX) {
          queue.push(makePiece(p.type));
          ui.toast('+ ' + TYPES[p.type].name + '  [E] pack', 1100);
          audio.tone({ freq: 700, dur: 0.06, type: 'triangle', vol: 0.03 });
        } else {
          score += 15;
          ui.toast('Backpack full  +15', 900);
        }
        updateHud();
      }
    }
    pickups = pickups.filter((p) => !p.dead && p.life > 0);

    if (spawnLeft === 0 && enemies.length === 0) {
      wave++;
      score += 50;
      spawnLeft = 6 + wave * 3;
      spawnTimer = 1.1;
      player.hp = Math.min(stats.maxHp, player.hp + 12);
      dropPiece(player.x + rand(-50, 50), player.y + rand(-50, 50));
      dropPiece(player.x + rand(-50, 50), player.y + rand(-50, 50));
      ui.toast('WAVE ' + wave + '  +50');
      audio.win();
    }

    hudTimer -= dt;
    if (hudTimer <= 0) {
      hudTimer = 0.1;
      updateHud();
    }
  };

  const drawPiece = (piece: Piece, x: number, y: number, cell: number, alpha = 1, ghost = false) => {
    const ctx = stage.ctx;
    const t = TYPES[piece.type];
    ctx.save();
    ctx.globalAlpha = alpha;
    for (const [cx, cy] of piece.cells) {
      const px = x + cx * cell;
      const py = y + cy * cell;
      ctx.fillStyle = ghost ? t.color + '55' : t.color;
      rr(ctx, px + 1.5, py + 1.5, cell - 3, cell - 3, 5);
      ctx.fill();
      if (!ghost) {
        ctx.strokeStyle = '#00000055';
        ctx.lineWidth = 1;
        ctx.stroke();
        if (piece.tier > 1) {
          ctx.fillStyle = '#0b0f17';
          ctx.font = `bold ${cell * 0.42}px ui-monospace, monospace`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(piece.tier), px + cell / 2, py + cell / 2 + 1);
        }
      }
    }
    ctx.restore();
  };

  const drawBag = () => {
    const ctx = stage.ctx;
    const L = bagLayout();
    ctx.fillStyle = '#070b12e8';
    ctx.fillRect(0, 0, stage.width, stage.height);
    ctx.strokeStyle = '#22304a';
    ctx.lineWidth = 2;
    rr(ctx, L.gx - 10, L.gy - 10, L.gw + 20, L.gh + 20, 12);
    ctx.stroke();
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        ctx.strokeStyle = '#ffffff0d';
        ctx.lineWidth = 1;
        ctx.strokeRect(L.gx + x * L.cell, L.gy + y * L.cell, L.cell, L.cell);
        const p = grid[y][x];
        if (p) drawPiece(p, L.gx + x * L.cell, L.gy + y * L.cell, L.cell);
      }
    }
    const slotW = L.cell * 2.2;
    const gap = 10;
    const totalW = QUEUE_MAX * slotW + (QUEUE_MAX - 1) * gap;
    const qx = stage.width / 2 - totalW / 2;
    const qy = L.gy + L.gh + 26;
    for (let i = 0; i < QUEUE_MAX; i++) {
      const x = qx + i * (slotW + gap);
      ctx.fillStyle = selected === i ? '#5eead422' : '#121a26';
      ctx.strokeStyle = selected === i ? '#5eead4' : '#22304a';
      rr(ctx, x, qy, slotW, slotW, 8);
      ctx.fill();
      ctx.stroke();
      if (queue[i]) drawPiece(queue[i], x + 8, qy + 8, (slotW - 16) / 4);
      else {
        ctx.fillStyle = '#334155';
        ctx.font = '11px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.fillText('EMPTY', x + slotW / 2, qy + slotW / 2);
      }
    }
    if (selected !== null && queue[selected]) {
      const cx = Math.floor((input.pointer.x - L.gx) / L.cell);
      const cy = Math.floor((input.pointer.y - L.gy) / L.cell);
      if (cx >= 0 && cy >= 0 && cx < COLS && cy < ROWS) {
        const p = queue[selected];
        drawPiece(p, L.gx + cx * L.cell, L.gy + cy * L.cell, L.cell, 0.55, true);
        ctx.strokeStyle = '#5eead4';
        ctx.lineWidth = 2;
        for (const [ax, ay] of p.cells) {
          const gx2 = ax + cx;
          const gy2 = ay + cy;
          if (gx2 >= 0 && gy2 >= 0 && gx2 < COLS && gy2 < ROWS) ctx.strokeRect(L.gx + gx2 * L.cell, L.gy + gy2 * L.cell, L.cell, L.cell);
        }
      }
    }
    ctx.fillStyle = '#93a4c3';
    ctx.font = '13px ui-sans-serif, system-ui';
    ctx.textAlign = 'center';
    ctx.fillText('Click a piece below, then click the grid to pack it. R rotates. Matching neighbours merge.', stage.width / 2, L.gy - 26);
    ctx.fillStyle = '#5eead4';
    ctx.font = 'bold 12px ui-monospace, monospace';
    ctx.fillText('DAMAGE ' + stats.dmg.toFixed(0) + '   RATE ' + (1 / stats.rate).toFixed(1) + '/s   MULTI ' + stats.multi + '   PIERCE ' + stats.pierce + '   HP ' + stats.maxHp, stage.width / 2, L.gy + L.gh + 8 + slotW + 22);
  };

  const draw = () => {
    const ctx = stage.ctx;
    ctx.save();
    if (shake > 0) ctx.translate(rand(-shake, shake), rand(-shake, shake));
    ctx.fillStyle = '#0b0f17';
    ctx.fillRect(-20, -20, stage.width + 40, stage.height + 40);
    ctx.strokeStyle = '#ffffff06';
    ctx.lineWidth = 1;
    for (let x = 0; x < stage.width; x += 48) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, stage.height); ctx.stroke();
    }
    for (let y = 0; y < stage.height; y += 48) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(stage.width, y); ctx.stroke();
    }

    for (const p of pickups) {
      const t = TYPES[p.type];
      const s = 9;
      const yy = p.y + Math.sin(p.bob) * 3;
      ctx.save();
      ctx.translate(p.x, yy);
      ctx.rotate(Math.sin(p.bob * 0.5) * 0.15);
      ctx.shadowColor = t.glow;
      ctx.shadowBlur = 14;
      ctx.fillStyle = t.color;
      rr(ctx, -s * 1.5, -s * 1.5, s * 3, s * 3, 4);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#0b0f17';
      ctx.font = 'bold 11px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(p.type, 0, 1);
      ctx.restore();
    }

    for (const e of enemies) {
      ctx.save();
      ctx.fillStyle = e.flash > 0 ? '#ffffff' : e.boss ? '#7f1d1d' : '#334155';
      ctx.strokeStyle = e.boss ? '#f87171' : '#64748b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fca5a5';
      const ea = Math.atan2(player.y - e.y, player.x - e.x);
      ctx.beginPath(); ctx.arc(e.x + Math.cos(ea) * e.r * 0.35 - 4, e.y + Math.sin(ea) * e.r * 0.35 - 3, 2.6, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(e.x + Math.cos(ea) * e.r * 0.35 + 4, e.y + Math.sin(ea) * e.r * 0.35 - 3, 2.6, 0, Math.PI * 2); ctx.fill();
      if (e.hp < e.maxHp) {
        const w = e.r * 2;
        ctx.fillStyle = '#0008';
        ctx.fillRect(e.x - w / 2, e.y - e.r - 9, w, 4);
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(e.x - w / 2, e.y - e.r - 9, w * (e.hp / e.maxHp), 4);
      }
      ctx.restore();
    }

    for (const b of bullets) {
      ctx.save();
      ctx.shadowColor = b.color;
      ctx.shadowBlur = 10;
      ctx.fillStyle = b.color;
      ctx.beginPath();
      ctx.arc(b.x, b.y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    ctx.translate(player.x, player.y);
    ctx.rotate(player.face);
    ctx.shadowColor = stats.color;
    ctx.shadowBlur = 18;
    ctx.fillStyle = invuln > 0 && Math.floor(invuln * 20) % 2 ? '#ffffff' : '#5eead4';
    ctx.beginPath();
    ctx.arc(0, 0, player.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#0b0f17';
    ctx.beginPath();
    ctx.moveTo(player.r - 2, 0);
    ctx.lineTo(player.r - 9, -5);
    ctx.lineTo(player.r - 9, 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    particles.draw(ctx);
    if (bagOpen) drawBag();
    ctx.restore();
  };

  input.onKey((key) => {
    if (phase !== 'playing') {
      if (key === 'enter' || key === 'r') start();
      return;
    }
    if (key === 'e') toggleBag();
    if (key === 'r' && bagOpen) rotateSelected();
  });

  input.onPointerDown((x, y) => {
    if (phase === 'playing' && bagOpen) bagClick(x, y);
  });

  grid = Array.from({ length: ROWS }, () => Array<Piece | null>(COLS).fill(null));
  progression = attachProgression(ui, {
    gameId: 'tetromino-survivors',
    upgrades: UPGRADES,
    apply: applyUpgrades,
    coresForRun: (result) => Math.max(1, Math.floor(result.score / 80) + (result.level ?? 1)),
  });
  progression.refresh();
  updateHud();
  showMenu();
  return { update, draw };
}