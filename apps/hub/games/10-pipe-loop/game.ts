import type { AudioKit, Input, Stage } from '@webgames/engine';
import { loadNumber, saveNumber } from '@webgames/engine';
import type { UI } from '@webgames/ui';
import { attachProgression, type UpgradeDef } from '@webgames/ui';

interface Deps { stage: Stage; input: Input; audio: AudioKit; ui: UI }

const N = 7;
const NBit = 1;
const EBit = 2;
const SBit = 4;
const WBit = 8;
const DIRS = [
  { bit: NBit, opp: SBit, dx: 0, dy: -1 },
  { bit: EBit, opp: WBit, dx: 1, dy: 0 },
  { bit: SBit, opp: NBit, dx: 0, dy: 1 },
  { bit: WBit, opp: EBit, dx: -1, dy: 0 },
];
const idx = (x: number, y: number) => y * N + x;
const inB = (x: number, y: number) => x >= 0 && y >= 0 && x < N && y < N;
const rotCW = (mask: number) => ((mask << 1) | (mask >> 3)) & 15;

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
  let phase: 'menu' | 'playing' | 'won' = 'menu';
  let conn: number[] = [];
  let spin: number[] = [];
  let fixed: boolean[] = [];
  let src = 0;
  let sink = 0;
  let connected = new Set<number>();
  let level = 1;
  let moves = 0;
  let elapsed = 0;
  let started = false;
  let hover: number | null = null;
  let bestMoves = loadNumber('pipe-best-1', 0);
  let hintCount = 0;
  let freeRotations = 0;
  let solution: number[] = [];
  let progression: ReturnType<typeof attachProgression>;

  const UPGRADES: UpgradeDef[] = [
    { id: 'hint', name: 'Circuit Hint', desc: 'Auto-fix 1 tile at level start', max: 3, cost: 30 },
    { id: 'free', name: 'Free Rotation', desc: '+1 rotation that costs no move', max: 3, cost: 25 },
  ];

  const applyUpgrades = (levels: Record<string, number>) => {
    hintCount = levels.hint ?? 0;
    freeRotations = levels.free ?? 0;
  };

  const layout = () => {
    const size = Math.floor(Math.min(stage.width * 0.94, stage.height * 0.66));
    const cell = size / N;
    return { size, cell, ox: stage.width / 2 - size / 2, oy: stage.height / 2 - size / 2 + 8 };
  };

  const updateHud = () => {
    const s = Math.floor(elapsed);
    ui.setHud({
      title: 'LEVEL ' + level,
      stats: [
        { label: 'MOVES', value: moves },
        { label: 'TIME', value: Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') },
      ],
      rightStats: [{ label: 'BEST', value: bestMoves ? bestMoves + ' MOVES' : '—' }],
      buttons: [{ id: 'restart', label: 'Restart', onClick: restart }],
    });
  };

  const computeConnected = (): Set<number> => {
    const seen = new Set<number>([src]);
    const stack = [src];
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % N;
      const y = Math.floor(i / N);
      for (const d of DIRS) {
        if (!(conn[i] & d.bit)) continue;
        const nx = x + d.dx;
        const ny = y + d.dy;
        if (!inB(nx, ny)) continue;
        const ni = idx(nx, ny);
        if (seen.has(ni) || !(conn[ni] & d.opp)) continue;
        seen.add(ni);
        stack.push(ni);
      }
    }
    return seen;
  };

  const isSolved = () => computeConnected().has(sink);

  const gen = () => {
    conn = Array(N * N).fill(0);
    spin = Array(N * N).fill(0);
    fixed = Array(N * N).fill(false);
    const visited = Array(N * N).fill(false);
    const stack = [Math.floor(Math.random() * N * N)];
    visited[stack[0]] = true;
    while (stack.length) {
      const i = stack[stack.length - 1];
      const x = i % N;
      const y = Math.floor(i / N);
      const options = DIRS.filter((d) => inB(x + d.dx, y + d.dy) && !visited[idx(x + d.dx, y + d.dy)]);
      if (!options.length) { stack.pop(); continue; }
      const d = options[Math.floor(Math.random() * options.length)];
      const ni = idx(x + d.dx, y + d.dy);
      conn[i] |= d.bit;
      conn[ni] |= d.opp;
      visited[ni] = true;
      stack.push(ni);
    }
    const mid = Math.floor(N / 2);
    src = idx(0, mid);
    sink = idx(N - 1, mid);
    conn[src] |= WBit;
    conn[sink] |= EBit;
    fixed[src] = true;
    fixed[sink] = true;
    solution = conn.slice();

    let guard = 0;
    do {
      for (let i = 0; i < N * N; i++) {
        if (fixed[i]) continue;
        let mask = conn[i];
        const r = Math.floor(Math.random() * 4);
        for (let k = 0; k < r; k++) mask = rotCW(mask);
        conn[i] = mask;
      }
      guard++;
    } while (isSolved() && guard < 30);

    moves = 0;
    elapsed = 0;
    started = false;
    hover = null;
    if (hintCount > 0) {
      const candidates: number[] = [];
      for (let i = 0; i < N * N; i++) if (!fixed[i]) candidates.push(i);
      for (let k = 0; k < hintCount && candidates.length; k++) {
        const j = Math.floor(Math.random() * candidates.length);
        const i = candidates.splice(j, 1)[0];
        conn[i] = solution[i];
        spin[i] = 0;
      }
    }
    bestMoves = loadNumber('pipe-best-' + level, 0);
    connected = computeConnected();
    updateHud();
  };

  const start = () => {
    gen();
    phase = 'playing';
    ui.setOverlay(null);
    audio.click();
    ui.toast('LEVEL ' + level);
  };

  const restart = () => {
    gen();
    phase = 'playing';
    ui.setOverlay(null);
  };

  const showMenu = () => {
    ui.setOverlay({
      title: 'Pipe Loop',
      text: 'Rotate tiles to build a continuous circuit from the green generator to the yellow bulb. Every puzzle is generated from a spanning tree, so it is always solvable.',
      buttonLabel: 'Start',
      onButton: start,
    });
  };

  const win = () => {
    phase = 'won';
    if (!bestMoves || moves < bestMoves) {
      bestMoves = moves;
      saveNumber('pipe-best-' + level, moves);
    }
    const cores = progression.award({ score: Math.max(1, 6 - moves), level });
    audio.win();
    const s = Math.floor(elapsed);
    ui.setOverlay({
      title: 'Circuit Complete!',
      text: 'Every puzzle is generated from a spanning tree — always solvable.',
      tone: 'win',
      stats: [
        { label: 'LEVEL', value: level },
        { label: 'MOVES', value: moves },
        { label: 'TIME', value: Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') },
        { label: 'CORES', value: '+' + cores, color: '#facc15' },
      ],
      buttonLabel: 'Next Level →',
      onButton: () => {
        level++;
        start();
      },
    });
    updateHud();
  };

  const rotate = (i: number) => {
    if (phase !== 'playing' || fixed[i]) return;
    conn[i] = rotCW(conn[i]);
    spin[i] = -Math.PI / 2;
    if (freeRotations > 0) freeRotations--;
    else moves++;
    started = true;
    connected = computeConnected();
    audio.tone({ freq: 420 + (conn[i] % 4) * 40, dur: 0.04, type: 'square', vol: 0.02 });
    updateHud();
    if (connected.has(sink)) win();
  };

  const cellAt = (x: number, y: number): number | null => {
    const { cell, ox, oy } = layout();
    const cx = Math.floor((x - ox) / cell);
    const cy = Math.floor((y - oy) / cell);
    return inB(cx, cy) ? idx(cx, cy) : null;
  };

  const update = (dt: number) => {
    if (phase === 'playing' && started) elapsed += dt;
    for (let i = 0; i < spin.length; i++) if (spin[i] < 0) spin[i] = Math.min(0, spin[i] + dt * 9);
  };

  const draw = () => {
    const ctx = stage.ctx;
    const W = stage.width;
    const H = stage.height;
    const { size, cell, ox, oy } = layout();
    ctx.save();
    ctx.fillStyle = '#0b0f17';
    ctx.fillRect(0, 0, W, H);
    const g = ctx.createRadialGradient(W / 2, H / 2, 30, W / 2, H / 2, Math.max(W, H) * 0.7);
    g.addColorStop(0, '#122036');
    g.addColorStop(1, '#0b0f17');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = '#0d1523';
    rr(ctx, ox - 10, oy - 10, size + 20, size + 20, 14);
    ctx.fill();
    ctx.strokeStyle = '#22304a';
    ctx.lineWidth = 2;
    rr(ctx, ox - 10, oy - 10, size + 20, size + 20, 14);
    ctx.stroke();

    for (let i = 0; i < N * N; i++) {
      const x = i % N;
      const y = Math.floor(i / N);
      const px = ox + x * cell;
      const py = oy + y * cell;
      const isSrc = i === src;
      const isSink = i === sink;
      const on = connected.has(i);
      const pad = cell * 0.06;

      ctx.save();
      ctx.translate(px + cell / 2, py + cell / 2);
      if (spin[i] < 0) ctx.rotate(spin[i]);
      ctx.translate(-cell / 2, -cell / 2);

      ctx.fillStyle = hover === i && !fixed[i] ? '#1b2b4a' : '#131f31';
      rr(ctx, pad, pad, cell - pad * 2, cell - pad * 2, cell * 0.14);
      ctx.fill();
      ctx.strokeStyle = isSrc ? '#4ade80' : isSink ? '#facc15' : on ? '#5eead455' : '#22304a';
      ctx.lineWidth = isSrc || isSink ? 2.5 : 1;
      rr(ctx, pad, pad, cell - pad * 2, cell - pad * 2, cell * 0.14);
      ctx.stroke();

      const cx = cell / 2;
      const cy = cell / 2;
      const col = isSrc ? '#4ade80' : isSink ? '#facc15' : on ? '#5eead4' : '#3f5170';
      ctx.strokeStyle = col;
      ctx.lineWidth = cell * 0.17;
      ctx.lineCap = 'round';
      if (on || isSrc || isSink) {
        ctx.shadowColor = col;
        ctx.shadowBlur = on ? 10 : 4;
      }
      for (const d of DIRS) {
        if (!(conn[i] & d.bit)) continue;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + d.dx * cell / 2, cy + d.dy * cell / 2);
        ctx.stroke();
      }
      ctx.shadowBlur = 0;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(cx, cy, cell * 0.1, 0, Math.PI * 2);
      ctx.fill();

      if (isSrc || isSink) {
        ctx.fillStyle = isSrc ? '#052e2b' : '#3b2f05';
        ctx.beginPath();
        ctx.arc(cx, cy, cell * 0.16, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = isSrc ? '#4ade80' : '#facc15';
        ctx.font = `bold ${cell * 0.2}px ui-sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(isSrc ? '⚡' : '☀', cx, cy + 1);
      }
      ctx.restore();

      if (isSrc || isSink) {
        ctx.strokeStyle = isSrc ? '#4ade80' : '#facc15';
        ctx.lineWidth = cell * 0.17;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(px + cell / 2, py + cell / 2);
        ctx.lineTo(isSrc ? px - cell * 0.25 : px + cell * 1.25, py + cell / 2);
        ctx.stroke();
      }
    }

    ctx.fillStyle = '#93a4c3';
    ctx.font = '12px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('GREEN SOURCE → YELLOW BULB', W / 2, oy + size + 34);
    ctx.restore();
  };

  input.onPointerDown((x, y) => {
    const i = cellAt(x, y);
    if (i !== null) rotate(i);
  });
  input.onKey((key) => {
    if (key === 'r') restart();
    else if (key === 'enter' && phase !== 'playing') start();
  });

  progression = attachProgression(ui, {
    gameId: 'pipe-loop',
    upgrades: UPGRADES,
    apply: applyUpgrades,
    coresForRun: (result) => Math.max(1, 5 - Math.min(5, result.score)) + (result.level ?? 1),
  });
  progression.refresh();
  gen();
  showMenu();
  return { update, draw };
}