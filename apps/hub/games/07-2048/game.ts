import type { AudioKit, Input, Stage } from '@webgames/engine';
import { clamp, loadNumber, saveNumber } from '@webgames/engine';
import type { UI } from '@webgames/ui';
import { attachProgression, type UpgradeDef } from '@webgames/ui';

type Dir = 'left' | 'right' | 'up' | 'down';
type Phase = 'menu' | 'playing' | 'won' | 'over';

interface Tile {
  v: number;
  x: number;
  y: number;
  rx: number;
  ry: number;
  pop: number;
}

interface Deps {
  stage: Stage;
  input: Input;
  audio: AudioKit;
  ui: UI;
}

const N = 4;
const COLORS: Record<number, [string, string]> = {
  2: ['#2b3a55', '#e8eefc'],
  4: ['#33507a', '#e8eefc'],
  8: ['#2f6f8f', '#e8eefc'],
  16: ['#2f8f6f', '#e8eefc'],
  32: ['#3f9f5f', '#0b0f17'],
  64: ['#7ab648', '#0b0f17'],
  128: ['#d9c14a', '#0b0f17'],
  256: ['#e0a83c', '#0b0f17'],
  512: ['#e08a3c', '#0b0f17'],
  1024: ['#e06a3c', '#0b0f17'],
  2048: ['#5eead4', '#0b0f17'],
};
const colorOf = (v: number): [string, string] => COLORS[v] ?? ['#f8fafc', '#0b0f17'];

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
  let board: (Tile | null)[][] = [];
  let score = 0;
  let best = loadNumber('2048-best', 0);
  let scoreMult = 1;
  let fourChance = 0.1;
  let extraTiles = 0;
  let progression: ReturnType<typeof attachProgression>;

  const UPGRADES: UpgradeDef[] = [
    { id: 'score', name: 'Score Core', desc: '+10% score per level', max: 5, cost: 20 },
    { id: 'four', name: 'Lucky Four', desc: '+5% chance to spawn a 4', max: 4, cost: 25 },
    { id: 'head', name: 'Head Start', desc: 'Start with +1 random tile', max: 2, cost: 40 },
  ];

  const applyUpgrades = (levels: Record<string, number>) => {
    scoreMult = 1 + (levels.score ?? 0) * 0.1;
    fourChance = 0.1 + (levels.four ?? 0) * 0.05;
    extraTiles = levels.head ?? 0;
  };
  let phase: Phase = 'menu';
  let won = false;
  let keepPlaying = false;
  let swipe: { x: number; y: number } | null = null;

  const newTile = (v: number, x: number, y: number): Tile => ({ v, x, y, rx: x, ry: y, pop: 1 });

  const updateHud = () => {
    if (score > best) {
      best = score;
      saveNumber('2048-best', best);
    }
    ui.setHud({
      title: '2048',
      stats: [
        { label: 'SCORE', value: score },
        { label: 'BEST', value: best },
      ],
      buttons: [{ id: 'new', label: 'New Game', onClick: start }],
    });
  };

  const showMenu = () => {
    ui.setOverlay({
      title: '2048',
      text: 'Slide tiles with the arrow keys, WASD, or swipe. Equal tiles merge. Reach 2048.',
      buttonLabel: 'Play',
      onButton: start,
    });
  };

  const start = () => {
    board = Array.from({ length: N }, () => Array<Tile | null>(N).fill(null));
    score = 0;
    won = false;
    keepPlaying = false;
    phase = 'playing';
    progression.refresh();
    addRandom();
    addRandom();
    for (let i = 0; i < extraTiles; i++) addRandom();
    ui.setOverlay(null);
    updateHud();
    audio.click();
  };

  const addRandom = () => {
    const empty: [number, number][] = [];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (!board[y][x]) empty.push([x, y]);
    if (!empty.length) return;
    const [x, y] = empty[Math.floor(Math.random() * empty.length)];
    board[y][x] = newTile(Math.random() < fourChance ? 4 : 2, x, y);
  };

  const lines = (dir: Dir): [number, number][][] => {
    const out: [number, number][][] = [];
    if (dir === 'left') for (let y = 0; y < N; y++) out.push(Array.from({ length: N }, (_, x) => [x, y] as [number, number]));
    if (dir === 'right') for (let y = 0; y < N; y++) out.push(Array.from({ length: N }, (_, i) => [N - 1 - i, y] as [number, number]));
    if (dir === 'up') for (let x = 0; x < N; x++) out.push(Array.from({ length: N }, (_, y) => [x, y] as [number, number]));
    if (dir === 'down') for (let x = 0; x < N; x++) out.push(Array.from({ length: N }, (_, i) => [x, N - 1 - i] as [number, number]));
    return out;
  };

  const canMove = (): boolean => {
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const t = board[y][x];
        if (!t) return true;
        if (x < N - 1 && board[y][x + 1]?.v === t.v) return true;
        if (y < N - 1 && board[y + 1][x]?.v === t.v) return true;
      }
    }
    return false;
  };

  const gameOver = () => {
    phase = 'over';
    audio.lose();
    const cores = progression.award({ score });
    ui.setOverlay({
      title: 'Game Over',
      text: 'No moves left.',
      tone: 'lose',
      stats: [
        { label: 'SCORE', value: score },
        { label: 'BEST', value: best },
        { label: 'CORES', value: '+' + cores, color: '#facc15' },
      ],
      buttonLabel: 'Play Again',
      onButton: start,
    });
    updateHud();
  };

  const showWin = () => {
    phase = 'won';
    audio.win();
    ui.setOverlay({
      title: '2048!',
      text: 'You reached 2048. Keep going for a higher score?',
      tone: 'win',
      buttonLabel: 'Keep Playing',
      onButton: () => {
        keepPlaying = true;
        phase = 'playing';
        ui.setOverlay(null);
      },
    });
  };

  const move = (dir: Dir) => {
    if (phase !== 'playing' || (won && !keepPlaying)) return;
    let moved = false;
    let gained = 0;

    for (const line of lines(dir)) {
      const tiles: Tile[] = [];
      for (const [x, y] of line) {
        const t = board[y][x];
        if (t) tiles.push(t);
      }
      const out: Tile[] = [];
      for (let i = 0; i < tiles.length; i++) {
        const a = tiles[i];
        const b = tiles[i + 1];
        const ti = out.length;
        const [tx, ty] = line[ti];
        if (b && a.v === b.v) {
          const merged = newTile(a.v * 2, tx, ty);
          merged.rx = a.x;
          merged.ry = a.y;
          out.push(merged);
          gained += merged.v;
          moved = true;
          i++;
        } else {
          out.push(a);
          if (a.x !== tx || a.y !== ty) moved = true;
        }
      }
      for (let i = 0; i < N; i++) {
        const [x, y] = line[i];
        const t = out[i];
        if (t) {
          if (t.x !== x || t.y !== y) {
            t.rx = t.x;
            t.ry = t.y;
            t.x = x;
            t.y = y;
          }
          board[y][x] = t;
        } else {
          board[y][x] = null;
        }
      }
    }

    if (!moved) return;
    score += Math.round(gained * scoreMult);
    if (gained) audio.merge(Math.log2(gained));
    addRandom();
    updateHud();

    if (!won && board.flat().some((t) => t && t.v >= 2048)) {
      won = true;
      if (!keepPlaying) showWin();
    }
    if (!canMove()) gameOver();
  };

  const update = (dt: number) => {
    const k = 1 - Math.exp(-18 * dt);
    for (const row of board) {
      for (const t of row) {
        if (!t) continue;
        t.rx += (t.x - t.rx) * k;
        t.ry += (t.y - t.ry) * k;
        t.pop = Math.max(0, t.pop - dt * 5);
      }
    }
  };

  const draw = () => {
    const { ctx } = stage;
    const W = stage.width;
    const H = stage.height;
    ctx.fillStyle = '#0b0f17';
    ctx.fillRect(0, 0, W, H);
    const g = ctx.createRadialGradient(W / 2, H / 2, 30, W / 2, H / 2, Math.max(W, H) * 0.7);
    g.addColorStop(0, '#131f33');
    g.addColorStop(1, '#0b0f17');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    const size = Math.floor(Math.min(W - 32, H - 170));
    const cell = size / N;
    const bx = W / 2 - size / 2;
    const by = H / 2 - size / 2 + 18;

    ctx.fillStyle = '#0e1726';
    rr(ctx, bx - 10, by - 10, size + 20, size + 20, 14);
    ctx.fill();
    ctx.strokeStyle = '#22304a';
    ctx.lineWidth = 2;
    rr(ctx, bx - 10, by - 10, size + 20, size + 20, 14);
    ctx.stroke();

    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        ctx.fillStyle = '#16233a';
        rr(ctx, bx + x * cell + 5, by + y * cell + 5, cell - 10, cell - 10, 8);
        ctx.fill();
      }
    }

    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const t = board[y][x];
        if (!t) continue;
        const [bg, fg] = colorOf(t.v);
        const pad = 5;
        const s = (cell - pad * 2) * (1 + t.pop * 0.12);
        const cx = bx + (t.rx + 0.5) * cell;
        const cy = by + (t.ry + 0.5) * cell;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.fillStyle = bg;
        if (t.v >= 1024) {
          ctx.shadowColor = bg;
          ctx.shadowBlur = 18;
        }
        rr(ctx, -s / 2, -s / 2, s, s, 8);
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.fillStyle = fg;
        const digits = String(t.v).length;
        ctx.font = `700 ${Math.floor(cell * (digits > 3 ? 0.3 : digits > 2 ? 0.36 : 0.44))}px ui-sans-serif, system-ui`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(t.v), 0, 1);
        ctx.restore();
      }
    }

    ctx.fillStyle = '#93a4c3';
    ctx.font = '12px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('ARROWS / WASD / SWIPE', W / 2, by + size + 34);
  };

  input.onKey((key) => {
    if (key === 'arrowleft' || key === 'a') move('left');
    else if (key === 'arrowright' || key === 'd') move('right');
    else if (key === 'arrowup' || key === 'w') move('up');
    else if (key === 'arrowdown' || key === 's') move('down');
    else if (key === 'r') start();
    else if (key === 'enter' && phase !== 'playing') start();
  });

  input.onPointerDown((x, y) => {
    swipe = { x, y };
  });

  const onPointerUp = (ev: PointerEvent) => {
    if (!swipe) return;
    const p = stage.toLocal(ev.clientX, ev.clientY);
    const dx = p.x - swipe.x;
    const dy = p.y - swipe.y;
    if (Math.hypot(dx, dy) > 24) {
      if (Math.abs(dx) > Math.abs(dy)) move(dx > 0 ? 'right' : 'left');
      else move(dy > 0 ? 'down' : 'up');
    }
    swipe = null;
  };
  stage.canvas.addEventListener('pointerup', onPointerUp);

  board = Array.from({ length: N }, () => Array<Tile | null>(N).fill(null));
  addRandom();
  addRandom();
  progression = attachProgression(ui, {
    gameId: '2048',
    upgrades: UPGRADES,
    apply: applyUpgrades,
    coresForRun: (result) => Math.max(1, Math.floor(result.score / 300)),
  });
  progression.refresh();
  updateHud();
  showMenu();

  return {
    update,
    draw,
    destroy: () => stage.canvas.removeEventListener('pointerup', onPointerUp),
  };
}