import type { AudioKit, Input, Stage } from '@webgames/engine';
import { loadJSON, saveJSON } from '@webgames/engine';
import type { UI } from '@webgames/ui';
import { attachProgression, type UpgradeDef } from '@webgames/ui';

interface Deps { stage: Stage; input: Input; audio: AudioKit; ui: UI }
interface Stats { played: number; won: number; streak: number; maxStreak: number; dist: number[] }

const RAW_WORDS = `
about above abuse actor acute admit adopt adult after again agent agree ahead alarm album alert alike alive allow alone along alter among anger angle angry apart apple apply arena argue arise armor array arrow aside asset audio audit avoid award aware badly baker bases basic basis beach began begin begun being below bench birth black blame blank blast blind block blood board boost booth bound brain brand brass brave bread break breed brief bring broad broke brown build built buyer cable carry catch cause chain chair chart chase cheap check chest chief child chose civil claim class clean clear click climb clock close coach coast could count court cover craft crash cream crime cross crowd crown curve cycle daily dance dated dealt death debut delay depth doing doubt dozen draft drama drawn dream dress drill drink drive drove dying eager early earth eight elite empty enemy enjoy enter entry equal error event every exact exist extra faith false fault fiber field fifth fifty fight final first fixed flash fleet floor fluid focus force forth forty forum found frame frank fraud fresh front fruit fully funny giant given glass globe going grace grade grand grant grass great green gross group grown guard guess guest guide happy heart heavy hence horse hotel house human ideal image index inner input issue joint judge known label large laser later laugh layer learn lease least leave legal level light limit links lives local logic loose lower lucky lunch lying magic major maker march match maybe mayor meant media metal might minor minus mixed model money month moral motor mount mouse mouth movie music needs never newly night noise north noted novel nurse occur ocean offer often order other ought paint panel paper party peace phase phone photo piece pilot pitch place plain plane plant plate point pound power press price pride prime print prior prize proof proud prove queen quick quiet quite radio raise range rapid ratio reach ready realm reason rebel refer right rival river robin rough round route royal rural scale scene scope score sense serve seven shall shape share sharp sheet shelf shell shift shirt shock shoot short shown sight since sixth sixty sized skill sleep slide small smart smile smoke solid solve sorry sound south space spare speak speed spend spent split spoke sport staff stage stake stand start state steam steel stick still stock stone stood store storm story strip stuck study stuff style sugar suite super sweet table taken taste taxes teach teeth thank theft their theme there these thick thing think third those three threw throw tiger times tired title today topic total touch tough tower track trade train treat trend trial tried tries truck truly trust truth twice under undue union unity until upper upset urban usage usual valid value video virus visit vital voice waste watch water wheel where which while white whole whose woman women world worry worse worst worth would wound write wrong wrote yield young youth
`.trim().split(/\s+/);

const WORDS = [...new Set(RAW_WORDS.filter((w) => /^[a-z]{5}$/.test(w)))];
const ROWS = 6;
const COLS = 5;
const KEY_ROWS = ['qwertyuiop'.split(''), 'asdfghjkl'.split(''), ['enter', ...'zxcvbnm'.split(''), 'backspace']];
const COLORS = { correct: '#22c55e', present: '#eab308', absent: '#3f4a5f' };
type Mark = 'correct' | 'present' | 'absent';

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

const dayIndex = () => Math.floor((Date.now() - Date.UTC(2024, 0, 1)) / 86400000);

export function createGame({ stage, input, audio, ui }: Deps) {
  let phase: 'menu' | 'playing' | 'won' | 'lost' = 'menu';
  let mode: 'daily' | 'endless' = 'daily';
  let answer = '';
  let guesses: string[] = [];
  let results: Mark[][] = [];
  let current = '';
  let revealRow = -1;
  let revealTime = 0;
  let stats: Stats = loadJSON<Stats>('wordle-stats', { played: 0, won: 0, streak: 0, maxStreak: 0, dist: [0, 0, 0, 0, 0, 0] });
  let maxRows = ROWS;
  let focusCount = 0;
  let focusLetters = new Set<number>();
  let progression: ReturnType<typeof attachProgression>;

  const UPGRADES: UpgradeDef[] = [
    { id: 'try', name: 'Extra Try', desc: '+1 guess per level', max: 2, cost: 40 },
    { id: 'focus', name: 'Focus', desc: 'Reveal 1 correct letter on the keyboard', max: 3, cost: 30 },
  ];

  const applyUpgrades = (levels: Record<string, number>) => {
    maxRows = ROWS + (levels.try ?? 0);
    focusCount = levels.focus ?? 0;
  };
  let toastTimer = 0;

  const layout = () => {
    const boardW = Math.min(stage.width * 0.92, 330, stage.height * 0.52);
    const tile = boardW / COLS;
    const gap = Math.max(4, tile * 0.06);
    const bx = stage.width / 2 - boardW / 2;
    const by = Math.max(70, stage.height * 0.5 - (maxRows * tile) / 2 - 30);
    const kbH = 46;
    const kbY = stage.height - kbH * 3 - 18;
    return { boardW, tile, gap, bx, by, kbH, kbY, kbW: Math.min(stage.width * 0.96, 480) };
  };

  const updateHud = () => {
    const buttons = [
      { id: 'daily', label: 'Daily', active: mode === 'daily', onClick: () => newGame('daily') },
      { id: 'endless', label: 'Endless', active: mode === 'endless', onClick: () => newGame('endless') },
    ];
    ui.setHud({
      title: mode === 'daily' ? 'DAILY #' + (dayIndex() + 1) : 'ENDLESS',
      stats: [{ label: 'TRIES', value: guesses.length + ' / 6' }],
      buttons,
    });
  };

  const showMenu = () => {
    ui.setOverlay({
      title: 'Wordle',
      text: 'Guess the 5-letter word in 6 tries. Green = right letter, right spot. Yellow = wrong spot. Gray = not in the word.',
      buttonLabel: 'Play',
      onButton: () => newGame(mode),
    });
  };

  const newGame = (m: 'daily' | 'endless') => {
    mode = m;
    answer = mode === 'daily'
      ? WORDS[((dayIndex() % WORDS.length) + WORDS.length) % WORDS.length]
      : WORDS[Math.floor(Math.random() * WORDS.length)];
    guesses = [];
    results = [];
    current = '';
    revealRow = -1;
    progression.refresh();
    focusLetters = new Set<number>();
    const pool = [0, 1, 2, 3, 4];
    for (let i = 0; i < focusCount && pool.length; i++) {
      const j = Math.floor(Math.random() * pool.length);
      focusLetters.add(pool.splice(j, 1)[0]);
    }
    phase = 'playing';
    ui.setOverlay(null);
    updateHud();
    audio.click();
    ui.toast(mode === 'daily' ? 'DAILY #' + (dayIndex() + 1) : 'ENDLESS', 1200);
  };

  const evaluate = (guess: string): Mark[] => {
    const res: Mark[] = Array(COLS).fill('absent');
    const counts: Record<string, number> = {};
    for (let i = 0; i < COLS; i++) {
      if (guess[i] === answer[i]) res[i] = 'correct';
      else counts[answer[i]] = (counts[answer[i]] || 0) + 1;
    }
    for (let i = 0; i < COLS; i++) {
      if (res[i] === 'correct') continue;
      if ((counts[guess[i]] || 0) > 0) {
        res[i] = 'present';
        counts[guess[i]]--;
      }
    }
    return res;
  };

  const finish = (won: boolean) => {
    stats.played++;
    if (won) {
      stats.won++;
      stats.streak++;
      stats.maxStreak = Math.max(stats.maxStreak, stats.streak);
      stats.dist[guesses.length - 1]++;
      audio.win();
    } else {
      stats.streak = 0;
      audio.lose();
    }
    const cores = progression.award({ score: won ? 100 : guesses.length, won });
    saveJSON('wordle-stats', stats);
    phase = won ? 'won' : 'lost';
    const winPct = stats.played ? Math.round((stats.won / stats.played) * 100) : 0;
    ui.setOverlay({
      title: won ? 'Solved!' : 'Out of Tries',
      text: 'The word was ' + answer.toUpperCase() + (mode === 'daily' ? ' · Daily #' + (dayIndex() + 1) : ''),
      tone: won ? 'win' : 'lose',
      stats: [
        { label: 'PLAYED', value: stats.played },
        { label: 'WIN %', value: winPct },
        { label: 'STREAK', value: stats.streak },
        { label: 'MAX', value: stats.maxStreak },
        { label: 'CORES', value: '+' + cores, color: '#facc15' },
      ],
      buttonLabel: 'Play Again',
      onButton: () => newGame(mode),
    });
  };

  const submit = () => {
    if (current.length < COLS) {
      ui.toast('Not enough letters', 900);
      audio.hit();
      return;
    }
    const res = evaluate(current);
    guesses.push(current);
    results.push(res);
    revealRow = guesses.length - 1;
    revealTime = 0;
    current = '';
    const wonNow = guesses[guesses.length - 1] === answer;
    audio.tone({ freq: wonNow ? 880 : 440, dur: 0.08, type: 'triangle', vol: 0.03 });
    if (wonNow) finish(true);
    else if (guesses.length >= maxRows) finish(false);
    updateHud();
  };

  const key = (k: string) => {
    if (phase !== 'playing') return;
    if (k === 'enter') { submit(); return; }
    if (k === 'backspace') { current = current.slice(0, -1); return; }
    if (/^[a-z]$/.test(k) && current.length < COLS) current += k;
  };

  const keyStatus = (): Record<string, Mark> => {
    const status: Record<string, Mark> = {};
    const rank: Record<Mark, number> = { absent: 1, present: 2, correct: 3 };
    guesses.forEach((g, r) => {
      for (let i = 0; i < COLS; i++) {
        const ch = g[i];
        const s = results[r][i];
        if (!status[ch] || rank[s] > rank[status[ch]]) status[ch] = s;
      }
    });
    for (const i of focusLetters) status[answer[i]] = 'correct';
    return status;
  };

  const update = (dt: number) => {
    if (revealRow >= 0) {
      revealTime += dt;
      if (revealTime > 0.6) revealRow = -1;
    }
    if (toastTimer > 0) toastTimer -= dt;
  };

  const draw = () => {
    const ctx = stage.ctx;
    const W = stage.width;
    const H = stage.height;
    const L = layout();
    ctx.fillStyle = '#0b0f17';
    ctx.fillRect(0, 0, W, H);
    const g = ctx.createRadialGradient(W / 2, H / 2, 30, W / 2, H / 2, Math.max(W, H) * 0.7);
    g.addColorStop(0, '#131f33');
    g.addColorStop(1, '#0b0f17');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    const gap = L.gap;
    const tile = L.tile - gap;
    for (let r = 0; r < maxRows; r++) {
      for (let c = 0; c < COLS; c++) {
        const x = L.bx + c * L.tile + gap / 2;
        const y = L.by + r * L.tile + gap / 2;
        const g = guesses[r];
        const letter = g ? g[c] : r === guesses.length ? current[c] : '';
        const mark = g ? results[r][c] : null;
        let scale = 1;
        if (r === revealRow) {
          const t = Math.max(0, Math.min(1, (revealTime - c * 0.09) / 0.25));
          scale = 0.6 + t * 0.4;
        }
        ctx.save();
        ctx.translate(x + tile / 2, y + tile / 2);
        ctx.scale(scale, scale);
        ctx.translate(-tile / 2, -tile / 2);
        ctx.fillStyle = mark ? COLORS[mark] : letter ? '#152033' : '#0e1726';
        rr(ctx, 0, 0, tile, tile, 6);
        ctx.fill();
        ctx.strokeStyle = mark ? COLORS[mark] : letter ? '#4a5f85' : '#2b3b57';
        ctx.lineWidth = 2;
        ctx.stroke();
        if (letter) {
          ctx.fillStyle = mark === 'present' ? '#0b0f17' : '#ffffff';
          ctx.font = `700 ${tile * 0.46}px ui-sans-serif, system-ui`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(letter.toUpperCase(), tile / 2, tile / 2 + 1);
        }
        ctx.restore();
      }
    }

    const status = keyStatus();
    const kw = L.kbW / 10;
    const kg = Math.max(3, kw * 0.08);
    for (let r = 0; r < KEY_ROWS.length; r++) {
      const row = KEY_ROWS[r];
      const rowW = row.length * kw + (row.length - 1) * kg;
      let x = W / 2 - rowW / 2;
      const y = L.kbY + r * (L.kbH + 6);
      for (const k of row) {
        const wide = k.length > 1;
        const w = wide ? kw * 1.6 : kw;
        const mark = status[k];
        ctx.fillStyle = mark ? COLORS[mark] : '#1a2537';
        rr(ctx, x, y, w - kg, L.kbH, 6);
        ctx.fill();
        ctx.strokeStyle = mark ? COLORS[mark] : '#2b3b57';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = mark === 'present' ? '#0b0f17' : '#e8eefc';
        ctx.font = `700 ${wide ? 11 : 13}px ui-sans-serif, system-ui`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(k === 'backspace' ? '⌫' : k.toUpperCase(), x + (w - kg) / 2, y + L.kbH / 2);
        x += w;
      }
    }
  };

  input.onKey((k) => key(k));
  input.onPointerDown((x, y) => {
    if (phase !== 'playing') return;
    const L = layout();
    const kw = L.kbW / 10;
    const kg = Math.max(3, kw * 0.08);
    for (let r = 0; r < KEY_ROWS.length; r++) {
      const row = KEY_ROWS[r];
      const rowW = row.length * kw + (row.length - 1) * kg;
      let kx = stage.width / 2 - rowW / 2;
      const ky = L.kbY + r * (L.kbH + 6);
      if (y < ky || y > ky + L.kbH) continue;
      for (const k of row) {
        const wide = k.length > 1;
        const w = wide ? kw * 1.6 : kw;
        if (x >= kx && x <= kx + w - kg) { key(k); return; }
        kx += w;
      }
      return;
    }
  });

  progression = attachProgression(ui, {
    gameId: 'wordle',
    upgrades: UPGRADES,
    apply: applyUpgrades,
    coresForRun: (result) => (result.won ? 3 : 1),
  });
  progression.refresh();
  updateHud();
  showMenu();
  return { update, draw };
}