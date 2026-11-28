import type { AudioKit, Input, Stage } from '@webgames/engine';
import { Particles, SpatialHash, clamp, loadNumber, rand, saveNumber } from '@webgames/engine';
import type { UI } from '@webgames/ui';
import { attachProgression, type UpgradeDef } from '@webgames/ui';

interface Cell {
  x: number;
  y: number;
  mass: number;
  name: string;
  color: string;
  tx: number;
  ty: number;
  think: number;
}
interface Pellet { x: number; y: number; c: string; r: number; dead?: boolean }
interface Deps { stage: Stage; input: Input; audio: AudioKit; ui: UI }

const WORLD = 2600;
const PELLETS = 460;
const BOTS = 18;
const NAMES = ['Nibbles', 'Orbit', 'Blip', 'Vortex', 'Mochi', 'Zephyr', 'Pixel', 'Quark', 'Nimbus', 'Echo', 'Sable', 'Rune', 'Cinder', 'Lumen', 'Onyx', 'Pip', 'Halo', 'Juno'];
const radius = (m: number) => Math.sqrt(m) * 4;
const speedOf = (m: number) => Math.max(82, 250 * Math.pow(20 / m, 0.22));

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
  const pelletHash = new SpatialHash<Pellet>(120);
  let phase: 'menu' | 'playing' | 'over' = 'menu';
  let player: Cell;
  let bots: Cell[] = [];
  let pellets: Pellet[] = [];
  const cam = { x: 0, y: 0, scale: 1 };
  let maxMass = 20;
  let best = loadNumber('cell-arena-best', 0);
  let startMass = 20;
  let speedBonus = 1;
  let eatBonus = 1;
  let progression: ReturnType<typeof attachProgression>;

  const UPGRADES: UpgradeDef[] = [
    { id: 'mass', name: 'Starting Mass', desc: '+5 starting mass per level', max: 5, cost: 20 },
    { id: 'speed', name: 'Motility', desc: '+3% move speed per level', max: 5, cost: 25 },
    { id: 'eat', name: 'Wide Mouth', desc: '+10% eat radius per level', max: 4, cost: 25 },
  ];

  const applyUpgrades = (levels: Record<string, number>) => {
    startMass = 20 + (levels.mass ?? 0) * 5;
    speedBonus = 1 + (levels.speed ?? 0) * 0.03;
    eatBonus = 1 + (levels.eat ?? 0) * 0.1;
  };
  let shake = 0;

  const makeBot = (i: number): Cell => {
    const mass = rand(14, 90);
    return {
      x: rand(60, WORLD - 60),
      y: rand(60, WORLD - 60),
      mass,
      name: NAMES[i % NAMES.length],
      color: `hsl(${(i * 47) % 360}, 70%, 60%)`,
      tx: 0,
      ty: 0,
      think: rand(0, 0.4),
    };
  };

  const makePellet = (): Pellet => ({
    x: rand(20, WORLD - 20),
    y: rand(20, WORLD - 20),
    c: `hsl(${Math.floor(Math.random() * 360)}, 80%, 65%)`,
    r: rand(2.5, 4.5),
  });

  const updateHud = () => {
    ui.setHud({
      title: 'MASS ' + Math.floor(player.mass),
      stats: [{ label: 'BEST', value: Math.max(best, Math.floor(maxMass)) }],
      buttons: [{ id: 'restart', label: 'Restart', onClick: start }],
    });
  };

  const showMenu = () => {
    ui.setOverlay({
      title: 'Cell Arena',
      text: 'Move with the mouse / drag. Eat pellets and smaller cells. Avoid anything bigger than you. Climb the leaderboard.',
      buttonLabel: 'Play',
      onButton: start,
    });
  };

  const start = () => {
    player = { x: WORLD / 2, y: WORLD / 2, mass: startMass, name: 'YOU', color: '#5eead4', tx: 0, ty: 0, think: 0 };
    progression.refresh();
    player.mass = startMass;
    bots = Array.from({ length: BOTS }, (_, i) => makeBot(i));
    pellets = Array.from({ length: PELLETS }, makePellet);
    particles.clear();
    cam.x = player.x;
    cam.y = player.y;
    cam.scale = 1;
    maxMass = 20;
    shake = 0;
    phase = 'playing';
    ui.setOverlay(null);
    updateHud();
    audio.click();
    ui.toast('EAT · GROW · SURVIVE');
  };

  const gameOver = (by: Cell) => {
    phase = 'over';
    shake = 14;
    const score = Math.floor(maxMass);
    best = Math.max(best, score);
    saveNumber('cell-arena-best', best);
    audio.lose();
    const cores = progression.award({ score, level: 1 });
    ui.setOverlay({
      title: 'Eaten by ' + by.name,
      text: by.name + ' had ' + Math.floor(by.mass) + ' mass.',
      tone: 'lose',
      stats: [
        { label: 'PEAK', value: score },
        { label: 'BEST', value: best },
        { label: 'CORES', value: '+' + cores, color: '#facc15' },
      ],
      buttonLabel: 'Play Again',
      onButton: start,
    });
  };

  const moveToward = (c: Cell, tx: number, ty: number, dt: number) => {
    const dx = tx - c.x;
    const dy = ty - c.y;
    const d = Math.hypot(dx, dy);
    if (d < 1) return;
    const step = Math.min(d, speedOf(c.mass) * speedBonus * dt);
    c.x = clamp(c.x + (dx / d) * step, 0, WORLD);
    c.y = clamp(c.y + (dy / d) * step, 0, WORLD);
  };

  const think = (bot: Cell) => {
    let threat: Cell | null = null;
    let td = Infinity;
    for (const other of [player, ...bots]) {
      if (other === bot || other.mass <= bot.mass * 1.15) continue;
      const d = Math.hypot(other.x - bot.x, other.y - bot.y);
      if (d < 360 && d < td) { td = d; threat = other; }
    }
    if (threat) {
      bot.tx = bot.x + ((bot.x - threat.x) / (td || 1)) * 320;
      bot.ty = bot.y + ((bot.y - threat.y) / (td || 1)) * 320;
      return;
    }
    let prey: Cell | null = null;
    let pd = Infinity;
    for (const other of [player, ...bots]) {
      if (other === bot || bot.mass <= other.mass * 1.15) continue;
      const d = Math.hypot(other.x - bot.x, other.y - bot.y);
      if (d < 420 && d < pd) { pd = d; prey = other; }
    }
    if (prey) { bot.tx = prey.x; bot.ty = prey.y; return; }
    let pellet: Pellet | null = null;
    pd = Infinity;
    for (const p of pellets) {
      const d = Math.hypot(p.x - bot.x, p.y - bot.y);
      if (d < pd) { pd = d; pellet = p; }
    }
    if (pellet && pd < 600) { bot.tx = pellet.x; bot.ty = pellet.y; }
    else { bot.tx = rand(40, WORLD - 40); bot.ty = rand(40, WORLD - 40); }
  };

  const respawnBot = (b: Cell) => {
    b.x = rand(60, WORLD - 60);
    b.y = rand(60, WORLD - 60);
    b.mass = rand(14, 70);
    b.think = 0;
  };

  const update = (dt: number) => {
    particles.update(dt);
    shake = Math.max(0, shake - dt * 30);
    if (phase !== 'playing') return;

    let tx = player.x;
    let ty = player.y;
    if (input.pointer.active) {
      tx = (input.pointer.x - stage.width / 2) / cam.scale + cam.x;
      ty = (input.pointer.y - stage.height / 2) / cam.scale + cam.y;
    }
    moveToward(player, tx, ty, dt);
    maxMass = Math.max(maxMass, player.mass);

    for (const b of bots) {
      b.think -= dt;
      if (b.think <= 0 || Math.hypot(b.tx - b.x, b.ty - b.y) < 20) {
        think(b);
        b.think = rand(0.3, 0.7);
      }
      moveToward(b, b.tx, b.ty, dt);
    }

    const pr = radius(player.mass) * eatBonus;
    pelletHash.rebuild(pellets);
    const near = pelletHash.query(player.x, player.y, pr + 12);
    for (const p of near) {
      if (!p.dead && Math.hypot(p.x - player.x, p.y - player.y) < pr + p.r) {
        player.mass += 1;
        p.dead = true;
        Object.assign(p, makePellet());
      }
    }
    for (const b of bots) {
      const br = radius(b.mass);
      for (const p of pelletHash.query(b.x, b.y, br + 8)) {
        if (!p.dead && Math.hypot(p.x - b.x, p.y - b.y) < br) {
          b.mass += 1;
          p.dead = true;
          Object.assign(p, makePellet());
        }
      }
    }
    for (const p of pellets) p.dead = false;

    for (const b of bots) {
      const br = radius(b.mass);
      const d = Math.hypot(b.x - player.x, b.y - player.y);
      if (player.mass > b.mass * 1.15 && d < pr - br * 0.4) {
        player.mass += b.mass;
        particles.burst(b.x, b.y, b.color, 16);
        respawnBot(b);
        audio.merge(2);
        ui.toast('ATE ' + b.name.toUpperCase(), 1000);
      } else if (b.mass > player.mass * 1.15 && d < br - pr * 0.4) {
        gameOver(b);
        return;
      }
    }

    for (let i = 0; i < bots.length; i++) {
      for (let j = i + 1; j < bots.length; j++) {
        const a = bots[i];
        const b = bots[j];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (a.mass > b.mass * 1.2 && d < radius(a.mass) - radius(b.mass) * 0.4) {
          a.mass += b.mass;
          respawnBot(b);
        } else if (b.mass > a.mass * 1.2 && d < radius(b.mass) - radius(a.mass) * 0.4) {
          b.mass += a.mass;
          respawnBot(a);
        }
      }
    }

    cam.x += (player.x - cam.x) * Math.min(1, dt * 8);
    cam.y += (player.y - cam.y) * Math.min(1, dt * 8);
    const targetScale = clamp(1.05 * Math.pow(20 / player.mass, 0.18), 0.42, 1.15);
    cam.scale += (targetScale - cam.scale) * Math.min(1, dt * 4);
    updateHud();
  };

  const sx = (x: number) => (x - cam.x) * cam.scale + stage.width / 2;
  const sy = (y: number) => (y - cam.y) * cam.scale + stage.height / 2;

  const draw = () => {
    const ctx = stage.ctx;
    const W = stage.width;
    const H = stage.height;
    ctx.save();
    if (shake > 0) ctx.translate(rand(-shake, shake), rand(-shake, shake));
    ctx.fillStyle = '#0b0f17';
    ctx.fillRect(-20, -20, W + 40, H + 40);

    const step = 100;
    const startX = Math.floor((cam.x - W / 2 / cam.scale) / step) * step;
    const endX = cam.x + W / 2 / cam.scale;
    const startY = Math.floor((cam.y - H / 2 / cam.scale) / step) * step;
    const endY = cam.y + H / 2 / cam.scale;
    ctx.strokeStyle = '#ffffff08';
    ctx.lineWidth = 1;
    for (let x = startX; x < endX; x += step) {
      ctx.beginPath(); ctx.moveTo(sx(x), 0); ctx.lineTo(sx(x), H); ctx.stroke();
    }
    for (let y = startY; y < endY; y += step) {
      ctx.beginPath(); ctx.moveTo(0, sy(y)); ctx.lineTo(W, sy(y)); ctx.stroke();
    }
    ctx.strokeStyle = '#ef444455';
    ctx.lineWidth = 4;
    ctx.strokeRect(sx(0), sy(0), WORLD * cam.scale, WORLD * cam.scale);

    for (const p of pellets) {
      const x = sx(p.x);
      const y = sy(p.y);
      if (x < -10 || y < -10 || x > W + 10 || y > H + 10) continue;
      ctx.fillStyle = p.c;
      ctx.beginPath();
      ctx.arc(x, y, Math.max(1.5, p.r * cam.scale), 0, Math.PI * 2);
      ctx.fill();
    }

    const cells = [...bots, player].sort((a, b) => a.mass - b.mass);
    for (const c of cells) {
      const x = sx(c.x);
      const y = sy(c.y);
      const r = radius(c.mass) * cam.scale;
      if (x < -r || y < -r || x > W + r || y > H + r) continue;
      ctx.save();
      ctx.shadowColor = c.color;
      ctx.shadowBlur = c === player ? 24 : 10;
      ctx.fillStyle = c.color;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.lineWidth = c === player ? 3 : 2;
      ctx.strokeStyle = c === player ? '#ffffff' : '#00000033';
      ctx.stroke();
      ctx.fillStyle = '#ffffff22';
      ctx.beginPath();
      ctx.arc(x - r * 0.3, y - r * 0.35, r * 0.35, 0, Math.PI * 2);
      ctx.fill();
      if (r > 16) {
        ctx.fillStyle = '#0b0f17cc';
        ctx.font = `700 ${clamp(r * 0.34, 10, 20)}px ui-sans-serif, system-ui`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(c.name, x, y - r * 0.08);
        ctx.font = `600 ${clamp(r * 0.26, 8, 15)}px ui-monospace, monospace`;
        ctx.fillText(String(Math.floor(c.mass)), x, y + r * 0.3);
      }
      ctx.restore();
    }

    particles.draw(ctx);

    const board = [player, ...bots].sort((a, b) => b.mass - a.mass).slice(0, 5);
    const bw = 158;
    const bh = 26 + board.length * 18;
    ctx.fillStyle = '#0d1726cc';
    rr(ctx, W - bw - 12, 64, bw, bh, 10);
    ctx.fill();
    ctx.strokeStyle = '#22304a';
    ctx.lineWidth = 1;
    rr(ctx, W - bw - 12, 64, bw, bh, 10);
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#93a4c3';
    ctx.font = '600 10px ui-monospace, monospace';
    ctx.fillText('LEADERBOARD', W - bw - 2, 78);
    board.forEach((c, i) => {
      const y = 96 + i * 18;
      ctx.fillStyle = c === player ? '#5eead4' : '#cbd5e1';
      ctx.font = '600 11px ui-monospace, monospace';
      ctx.fillText(`${i + 1}. ${c.name}`, W - bw - 2, y);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#93a4c3';
      ctx.fillText(String(Math.floor(c.mass)), W - 22, y);
      ctx.textAlign = 'left';
    });

    const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
    g.addColorStop(0, '#00000000');
    g.addColorStop(1, '#00000088');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  };

  input.onKey((key) => {
    if ((key === 'r' || key === 'enter') && phase !== 'playing') start();
  });

  progression = attachProgression(ui, {
    gameId: 'cell-arena',
    upgrades: UPGRADES,
    apply: applyUpgrades,
    coresForRun: (result) => Math.max(1, Math.floor(result.score / 50)),
  });
  progression.refresh();
  player = { x: WORLD / 2, y: WORLD / 2, mass: startMass, name: 'YOU', color: '#5eead4', tx: 0, ty: 0, think: 0 };
  bots = Array.from({ length: BOTS }, (_, i) => makeBot(i));
  pellets = Array.from({ length: PELLETS }, makePellet);
  updateHud();
  showMenu();
  return { update, draw };
}