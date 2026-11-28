import type { AudioKit, Input, Stage } from '@webgames/engine';
import { Particles, clamp, loadNumber, rand, saveNumber } from '@webgames/engine';
import type { UI } from '@webgames/ui';
import { attachProgression, type UpgradeDef } from '@webgames/ui';

interface Tile {
  power: number;
  loot: 'atk' | 'shield' | 'heal' | 'gold' | null;
  revealed: boolean;
  exit: boolean;
  boss: boolean;
  anim: number;
}
interface Player { hp: number; maxHp: number; atk: number; shield: number; gold: number }
interface Floater { x: number; y: number; text: string; life: number; c: string }
interface Deps { stage: Stage; input: Input; audio: AudioKit; ui: UI }

const N = 9;
const TOTAL = N * N;
const idx = (x: number, y: number) => y * N + x;
const inB = (x: number, y: number) => x >= 0 && y >= 0 && x < N && y < N;
const NUM_COLORS = ['#94a3b8', '#60a5fa', '#4ade80', '#facc15', '#fb923c', '#f87171', '#c084fc'];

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
  let phase: 'menu' | 'playing' | 'over' | 'win' = 'menu';
  let tiles: Tile[] = [];
  let player: Player = { hp: 100, maxHp: 100, atk: 5, shield: 0, gold: 0 };
  let floor = 1;
  let revealedCount = 0;
  let exitTile!: Tile;
  let exitLocked = false;
  let bossTile: Tile | null = null;
  let floaters: Floater[] = [];
  let shake = 0;
  let hover: number | null = null;
  let cursor = { x: 0, y: 0 };
  let best = loadNumber('dungeon-sweeper-best', 0);
  let progression: ReturnType<typeof attachProgression>;

  const UPGRADES: UpgradeDef[] = [
    { id: 'atk', name: 'Honed Blade', desc: '+1 ATK per level', max: 5, cost: 20 },
    { id: 'shield', name: 'Ward', desc: '+4 starting shield per level', max: 5, cost: 20 },
    { id: 'hp', name: 'Vitality', desc: '+10 max HP per level', max: 5, cost: 25 },
  ];

  const applyUpgrades = (levels: Record<string, number>) => {
    player.maxHp = 100 + (levels.hp ?? 0) * 10;
    player.hp = player.maxHp;
    player.atk = 5 + (levels.atk ?? 0);
    player.shield = (levels.shield ?? 0) * 4;
  };

  const layout = () => {
    const ts = Math.max(24, Math.floor(Math.min((stage.width - 28) / N, (stage.height - 150) / N)));
    return { ts, gx: stage.width / 2 - (N * ts) / 2, gy: stage.height * 0.55 - (N * ts) / 2 };
  };

  const updateHud = () => {
    ui.setHud({
      title: 'FLOOR ' + floor + ' / 5',
      bar: { value: player.hp, max: player.maxHp, color: 'linear-gradient(90deg,#ef4444,#f97316)' },
      stats: [
        { label: 'ATK', value: player.atk },
        { label: 'SHIELD', value: player.shield },
        { label: 'GOLD', value: player.gold },
      ],
      rightStats: [{ label: 'TILES', value: TOTAL - revealedCount }],
      buttons: [{ id: 'restart', label: 'Restart', onClick: start }],
    });
  };

  const showMenu = () => {
    ui.setOverlay({
      title: 'Dungeon Sweeper',
      text: 'Reveal tiles. Numbers are the total enemy attack power in the 8 neighbouring tiles. Your ATK and SHIELD absorb damage. Collect loot, find the exit. Five floors, one boss.',
      buttonLabel: 'Enter Dungeon',
      onButton: start,
    });
  };

  const neighbors = (i: number): number[] => {
    const x = i % N;
    const y = Math.floor(i / N);
    const out: number[] = [];
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        if (inB(x + dx, y + dy)) out.push(idx(x + dx, y + dy));
      }
    }
    return out;
  };

  const checkExitReveal = () => {
    if (!exitTile.revealed && revealedCount >= TOTAL * 0.5) {
      exitTile.revealed = true;
      exitTile.anim = 1;
      audio.tone({ freq: 760, dur: 0.12, type: 'sine', vol: 0.035 });
      ui.toast(exitLocked ? 'EXIT FOUND — DEFEAT THE BOSS' : 'EXIT REVEALED — REACH THE GREEN DOOR');
    }
  };

  const applyLoot = (t: Tile) => {
    if (!t.loot) return;
    const k = t.loot;
    t.loot = null;
    const { ts, gx, gy } = layout();
    const i = tiles.indexOf(t);
    const x = gx + ((i % N) + 0.5) * ts;
    const y = gy + (Math.floor(i / N) + 0.5) * ts;
    if (k === 'atk') { player.atk += 2; floaters.push({ x, y, text: 'ATK +2', life: 1.2, c: '#f87171' }); }
    if (k === 'shield') { player.shield += 8; floaters.push({ x, y, text: 'SHIELD +8', life: 1.2, c: '#60a5fa' }); }
    if (k === 'heal') { player.hp = Math.min(player.maxHp, player.hp + 22); floaters.push({ x, y, text: 'HP +22', life: 1.2, c: '#4ade80' }); }
    if (k === 'gold') { player.gold += 25; floaters.push({ x, y, text: '+25 GOLD', life: 1.2, c: '#facc15' }); }
    audio.tone({ freq: 880, dur: 0.06, type: 'triangle', vol: 0.025 });
  };

  const flood = (start: number) => {
    const stack = [start];
    while (stack.length) {
      const k = stack.pop()!;
      for (const n of neighbors(k)) {
        const t = tiles[n];
        if (t.revealed || t.power !== 0) continue;
        t.revealed = true;
        t.anim = 1;
        revealedCount++;
        if (t.exit) checkExitReveal();
        if (t.loot) applyLoot(t);
        stack.push(n);
      }
    }
    checkExitReveal();
  };

  const genFloor = () => {
    tiles = [];
    const danger = 0.13 + floor * 0.012;
    for (let i = 0; i < TOTAL; i++) {
      const r = Math.random();
      const power = r < danger ? 1 : r < danger + 0.07 ? 2 : r < danger + 0.1 ? 3 : 0;
      tiles.push({ power, loot: null, revealed: false, exit: false, boss: false, anim: 0 });
    }
    const corners = [TOTAL - 1, N - 1, TOTAL - N];
    const exitIdx = corners[Math.floor(Math.random() * corners.length)];
    exitTile = tiles[exitIdx];
    exitTile.exit = true;
    exitTile.power = 0;
    exitTile.loot = null;
    exitLocked = false;
    bossTile = null;

    if (floor === 5) {
      const ex = exitIdx % N;
      const ey = Math.floor(exitIdx / N);
      const candidates: number[] = [];
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = ex + dx;
          const ny = ey + dy;
          if (!inB(nx, ny)) continue;
          const ni = idx(nx, ny);
          if (ni !== exitIdx && ni !== 0) candidates.push(ni);
        }
      }
      const bossIdx = candidates[Math.floor(Math.random() * candidates.length)];
      bossTile = tiles[bossIdx];
      bossTile.power = 6;
      bossTile.boss = true;
      bossTile.loot = null;
      exitLocked = true;
    }

    for (const t of tiles) {
      if (t.power === 0 && !t.exit && Math.random() < 0.13) {
        const r = Math.random();
        t.loot = r < 0.3 ? 'atk' : r < 0.58 ? 'shield' : r < 0.8 ? 'heal' : 'gold';
      }
    }

    const startTile = tiles[0];
    startTile.revealed = true;
    startTile.anim = 1;
    revealedCount = 1;
    if (startTile.power === 0) flood(0);
    if (!exitTile.revealed) checkExitReveal();
    updateHud();
  };

  const start = () => {
    player = { hp: 100, maxHp: 100, atk: 5, shield: 0, gold: 0 };
    progression.refresh();
    floor = 1;
    floaters = [];
    particles.clear();
    shake = 0;
    cursor = { x: 0, y: 0 };
    hover = null;
    genFloor();
    phase = 'playing';
    ui.setOverlay(null);
    updateHud();
    audio.click();
    ui.toast('FLOOR 1 — reveal tiles, find the exit');
  };

  const gameOver = () => {
    phase = 'over';
    best = Math.max(best, player.gold);
    saveNumber('dungeon-sweeper-best', best);
    audio.lose();
    const cores = progression.award({ score: player.gold, level: floor });
    ui.setOverlay({
      title: 'You Died',
      text: 'ATK reduces each encounter; SHIELD is a damage pool. Loot the safe tiles.',
      tone: 'lose',
      stats: [
        { label: 'FLOOR', value: floor },
        { label: 'GOLD', value: player.gold },
        { label: 'BEST', value: best },
        { label: 'CORES', value: '+' + cores, color: '#facc15' },
      ],
      buttonLabel: 'Try Again',
      onButton: start,
    });
  };

  const win = () => {
    phase = 'win';
    const score = player.gold + 500;
    best = Math.max(best, score);
    saveNumber('dungeon-sweeper-best', best);
    audio.win();
    const cores = progression.award({ score, level: 5, won: true });
    ui.setOverlay({
      title: 'Dungeon Cleared!',
      text: 'The boss is dead and the dungeon is yours.',
      tone: 'win',
      stats: [
        { label: 'SCORE', value: score },
        { label: 'BEST', value: best },
        { label: 'CORES', value: '+' + cores, color: '#facc15' },
      ],
      buttonLabel: 'Run It Back',
      onButton: start,
    });
  };

  const tryExit = () => {
    if (!exitTile.revealed) return;
    if (exitLocked) { ui.toast('Defeat the boss to open the exit.'); return; }
    if (floor >= 5) { win(); return; }
    floor++;
    player.hp = Math.min(player.maxHp, player.hp + 15);
    player.shield += 4;
    genFloor();
    audio.tone({ freq: 600, dur: 0.1, type: 'sine', vol: 0.03 });
    ui.toast('FLOOR ' + floor + (floor === 5 ? ' — BOSS FLOOR' : ''));
  };

  const reveal = (i: number) => {
    if (phase !== 'playing') return;
    const t = tiles[i];
    if (t.revealed) { if (t.exit) tryExit(); return; }
    if (t.exit) { ui.toast(exitLocked ? 'The boss seals the exit.' : 'The exit is open!'); return; }
    t.revealed = true;
    t.anim = 1;
    revealedCount++;
    const { ts, gx, gy } = layout();
    const x = gx + ((i % N) + 0.5) * ts;
    const y = gy + (Math.floor(i / N) + 0.5) * ts;

    if (t.power > 0) {
      const raw = Math.max(0, t.power * 4 - player.atk);
      const absorbed = Math.min(player.shield, raw);
      player.shield -= absorbed;
      const dmg = raw - absorbed;
      player.hp -= dmg;
      shake = Math.min(14, 4 + t.power * 2);
      floaters.push({ x, y, text: dmg > 0 ? '-' + dmg + ' HP' : 'BLOCKED', life: 1, c: dmg > 0 ? '#f87171' : '#60a5fa' });
      particles.burst(x, y, dmg > 0 ? '#ef4444' : '#60a5fa', 10);
      if (dmg > 0) audio.hit();
      else audio.tone({ freq: 300, dur: 0.12, type: 'square', vol: 0.035 });
      if (t.boss) {
        exitLocked = false;
        player.gold += 100;
        ui.toast('BOSS SLAIN — EXIT OPEN');
      }
      if (player.hp <= 0) { player.hp = 0; updateHud(); gameOver(); return; }
    } else {
      applyLoot(t);
      flood(i);
    }
    checkExitReveal();
    updateHud();
  };

  const cellAt = (x: number, y: number): number | null => {
    const { ts, gx, gy } = layout();
    const cx = Math.floor((x - gx) / ts);
    const cy = Math.floor((y - gy) / ts);
    return inB(cx, cy) ? idx(cx, cy) : null;
  };

  const update = (dt: number) => {
    particles.update(dt);
    for (const f of floaters) {
      f.life -= dt;
      if (f.y) f.y -= 26 * dt;
    }
    floaters = floaters.filter((f) => f.life > 0);
    for (const t of tiles) t.anim = Math.max(0, t.anim - dt * 4);
    shake = Math.max(0, shake - dt * 30);
  };

  const draw = () => {
    const ctx = stage.ctx;
    const W = stage.width;
    const H = stage.height;
    const { ts, gx, gy } = layout();
    ctx.save();
    if (shake > 0) ctx.translate(rand(-shake, shake), rand(-shake, shake));
    ctx.fillStyle = '#0b0f17';
    ctx.fillRect(-20, -20, W + 40, H + 40);
    const g = ctx.createRadialGradient(W / 2, H / 2, 40, W / 2, H / 2, Math.max(W, H) * 0.7);
    g.addColorStop(0, '#12203a');
    g.addColorStop(1, '#0b0f17');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let i = 0; i < TOTAL; i++) {
      const t = tiles[i];
      const x = gx + (i % N) * ts;
      const y = gy + Math.floor(i / N) * ts;
      const pad = Math.max(1.5, ts * 0.05);
      const sc = 1 + t.anim * 0.12;
      ctx.save();
      ctx.translate(x + ts / 2, y + ts / 2);
      ctx.scale(sc, sc);
      ctx.translate(-ts / 2, -ts / 2);

      if (!t.revealed) {
        ctx.fillStyle = hover === i ? '#243654' : '#1a2537';
        rr(ctx, pad, pad, ts - pad * 2, ts - pad * 2, 5);
        ctx.fill();
        ctx.strokeStyle = hover === i ? '#5eead4' : '#2b3b57';
        ctx.lineWidth = hover === i ? 2 : 1;
        ctx.stroke();
        if (t.boss) {
          ctx.fillStyle = '#ef4444';
          ctx.font = `bold ${ts * 0.3}px ui-sans-serif`;
          ctx.fillText('☠', ts / 2, ts / 2 + 1);
        }
      } else {
        ctx.fillStyle = t.exit ? '#052e2b' : '#0d1523';
        rr(ctx, pad, pad, ts - pad * 2, ts - pad * 2, 5);
        ctx.fill();
        ctx.strokeStyle = t.exit ? '#5eead4' : '#1e2b42';
        ctx.lineWidth = 1;
        ctx.stroke();
        if (t.exit) {
          ctx.save();
          ctx.shadowColor = exitLocked ? '#ef4444' : '#5eead4';
          ctx.shadowBlur = exitLocked ? 8 : 16;
          ctx.fillStyle = exitLocked ? '#7f1d1d' : '#10b981';
          const dw = ts * 0.42;
          const dh = ts * 0.5;
          rr(ctx, ts / 2 - dw / 2, ts / 2 - dh / 2, dw, dh, 3);
          ctx.fill();
          ctx.shadowBlur = 0;
          ctx.fillStyle = exitLocked ? '#fca5a5' : '#d1fae5';
          ctx.font = `bold ${ts * 0.26}px ui-sans-serif`;
          ctx.fillText(exitLocked ? '×' : '↑', ts / 2, ts / 2 + 1);
          ctx.restore();
        } else if (t.power > 0) {
          ctx.fillStyle = NUM_COLORS[Math.min(t.power, 6)];
          ctx.font = `bold ${Math.floor(ts * 0.46)}px ui-monospace, monospace`;
          ctx.fillText(String(t.power), ts / 2, ts / 2 + 1);
        } else if (t.loot) {
          const c = t.loot === 'atk' ? '#f87171' : t.loot === 'shield' ? '#60a5fa' : t.loot === 'heal' ? '#4ade80' : '#facc15';
          const ch = t.loot === 'atk' ? 'A' : t.loot === 'shield' ? 'S' : t.loot === 'heal' ? 'H' : 'G';
          ctx.fillStyle = c;
          ctx.beginPath();
          ctx.arc(ts / 2, ts / 2, ts * 0.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#0b0f17';
          ctx.font = `bold ${ts * 0.24}px ui-monospace, monospace`;
          ctx.fillText(ch, ts / 2, ts / 2 + 1);
        }
      }
      ctx.restore();

      if (phase === 'playing' && cursor.x === i % N && cursor.y === Math.floor(i / N)) {
        ctx.strokeStyle = '#ffffffaa';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 4]);
        ctx.strokeRect(x + 2, y + 2, ts - 4, ts - 4);
        ctx.setLineDash([]);
      }
    }

    particles.draw(ctx);
    for (const f of floaters) {
      ctx.globalAlpha = clamp(f.life, 0, 1);
      ctx.fillStyle = f.c;
      ctx.font = 'bold 14px ui-monospace, monospace';
      ctx.fillText(f.text, f.x || W / 2, f.y || 120);
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  };

  input.onPointerDown((x, y) => {
    const i = cellAt(x, y);
    if (i === null) return;
    cursor = { x: i % N, y: Math.floor(i / N) };
    reveal(i);
  });
  input.onKey((key) => {
    if (phase !== 'playing') {
      if (key === 'enter' || key === 'r') start();
      return;
    }
    if (key === 'arrowleft') cursor.x = clamp(cursor.x - 1, 0, N - 1);
    if (key === 'arrowright') cursor.x = clamp(cursor.x + 1, 0, N - 1);
    if (key === 'arrowup') cursor.y = clamp(cursor.y - 1, 0, N - 1);
    if (key === 'arrowdown') cursor.y = clamp(cursor.y + 1, 0, N - 1);
    if (key === 'enter' || key === ' ') reveal(idx(cursor.x, cursor.y));
  });

  progression = attachProgression(ui, {
    gameId: 'dungeon-sweeper',
    upgrades: UPGRADES,
    apply: applyUpgrades,
    coresForRun: (result) => (result.level ?? 1) * 3 + Math.floor(result.score / 30),
  });
  progression.refresh();
  genFloor();
  updateHud();
  showMenu();
  return { update, draw };
}