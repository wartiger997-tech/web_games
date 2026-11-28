/* Wordle — daily + endless, duplicate-aware scoring, local stats. */
(() => {
'use strict';

const RAW_WORDS = `
about above abuse actor acute admit adopt adult after again agent agree ahead alarm album alert alike alive allow alone along alter among anger angle angry apart apple apply arena argue arise armor array arrow aside asset audio audit avoid award aware badly baker bases basic basis beach began begin begun being below bench birth black blame blank blast blind block blood board boost booth bound brain brand brass brave bread break breed brief bring broad broke brown build built buyer cable carry catch cause chain chair chart chase cheap check chest chief child chose civil claim class clean clear click climb clock close coach coast could count court cover craft crash cream crime cross crowd crown curve cycle daily dance dated dealt death debut delay depth doing doubt dozen draft drama drawn dream dress drill drink drive drove dying eager early earth eight elite empty enemy enjoy enter entry equal error event every exact exist extra faith false fault fiber field fifth fifty fight final first fixed flash fleet floor fluid focus force forth forty forum found frame frank fraud fresh front fruit fully funny giant given glass globe going grace grade grand grant grass great green gross group grown guard guess guest guide happy heart heavy hence horse hotel house human ideal image index inner input issue joint judge known label large laser later laugh layer learn lease least leave legal level light limit links lives local logic loose lower lucky lunch lying magic major maker march match maybe mayor meant media metal might minor minus mixed model money month moral motor mount mouse mouth movie music needs never newly night noise north noted novel nurse occur ocean offer often order other ought paint panel paper party peace phase phone photo piece pilot pitch place plain plane plant plate point pound power press price pride prime print prior prize proof proud prove queen quick quiet quite radio raise range rapid ratio reach ready realm reason rebel refer right rival river robin rough round route royal rural scale scene scope score sense serve seven shall shape share sharp sheet shelf shell shift shirt shock shoot short shown sight since sixth sixty sized skill sleep slide small smart smile smoke solid solve sorry sound south space spare speak speed spend spent split spoke sport staff stage stake stand start state steam steel stick still stock stone stood store storm story strip stuck study stuff style sugar suite super sweet table taken taste taxes teach teeth thank theft their theme there these thick thing think third those three threw throw tiger times tired title today topic total touch tough tower track trade train treat trend trial tried tries truck truly trust truth twice under undue union unity until upper upset urban usage usual valid value video virus visit vital voice waste watch water wheel where which while white whole whose woman women world worry worse worst worth would wound write wrong wrote yield young youth
`.trim().split(/\s+/);

const WORDS = [...new Set(RAW_WORDS.filter(w => /^[a-z]{5}$/.test(w)))];
const $ = id => document.getElementById(id);
const boardEl = $('board'), kbEl = $('keyboard'), toastEl = $('toast');
const overlay = $('overlay'), ovTitle = $('ovTitle'), ovText = $('ovText'), ovBtn = $('ovBtn'), ovStats = $('ovStats');

const ROWS = 6, COLS = 5;
const KEY_ROWS = ['qwertyuiop'.split(''), 'asdfghjkl'.split(''), ['enter', ...'zxcvbnm'.split(''), 'backspace']];

let state = 'menu';
let mode = 'daily';
let answer = '', guesses = [], current = '', results = [];
let stats = loadStats();
let toastT = 0, revealRow = -1, finished = false;

function loadStats() {
  try {
    const s = JSON.parse(localStorage.getItem('wordle-stats') || 'null');
    if (s && Array.isArray(s.dist)) return s;
  } catch (_) {}
  return { played: 0, won: 0, streak: 0, maxStreak: 0, dist: [0, 0, 0, 0, 0, 0] };
}
function saveStats() { try { localStorage.setItem('wordle-stats', JSON.stringify(stats)); } catch (_) {} }

function dayIndex() {
  const epoch = Date.UTC(2024, 0, 1);
  return Math.floor((Date.now() - epoch) / 86400000);
}
function newGame(m) {
  mode = m || mode;
  document.querySelectorAll('.mode[data-mode]').forEach(b => b.classList.toggle('active', b.dataset.mode === mode));
  answer = mode === 'daily'
    ? WORDS[((dayIndex() % WORDS.length) + WORDS.length) % WORDS.length]
    : WORDS[(Math.random() * WORDS.length) | 0];
  guesses = []; current = ''; results = []; finished = false; revealRow = -1;
  state = 'playing';
  overlay.classList.add('hidden');
  render();
  toast(mode === 'daily' ? 'DAILY #' + (dayIndex() + 1) : 'ENDLESS');
}
function toast(m) { toastEl.textContent = m; toastEl.classList.add('on'); toastT = 1.6; }

function evaluate(guess) {
  const res = Array(COLS).fill('absent');
  const counts = {};
  for (let i = 0; i < COLS; i++) {
    if (guess[i] === answer[i]) res[i] = 'correct';
    else counts[answer[i]] = (counts[answer[i]] || 0) + 1;
  }
  for (let i = 0; i < COLS; i++) {
    if (res[i] === 'correct') continue;
    if (counts[guess[i]] > 0) { res[i] = 'present'; counts[guess[i]]--; }
  }
  return res;
}

function key(k) {
  if (state !== 'playing' || finished) return;
  if (k === 'enter') return submit();
  if (k === 'backspace') { current = current.slice(0, -1); return render(); }
  if (/^[a-z]$/.test(k) && current.length < COLS) { current += k; render(); }
}
function submit() {
  if (current.length < COLS) { toast('Not enough letters'); shakeBoard(); return; }
  const res = evaluate(current);
  guesses.push(current); results.push(res);
  revealRow = guesses.length - 1;
  current = '';
  const wonNow = guesses[guesses.length - 1] === answer;
  render(revealRow);
  revealRow = -1;
  beep(wonNow ? 880 : 440, .08, 'triangle', .03);
  if (wonNow) return finish(true);
  if (guesses.length >= ROWS) return finish(false);
}
function finish(won) {
  finished = true;
  stats.played++;
  if (won) {
    stats.won++;
    stats.streak++;
    stats.maxStreak = Math.max(stats.maxStreak, stats.streak);
    stats.dist[guesses.length - 1]++;
  } else stats.streak = 0;
  saveStats();
  state = won ? 'won' : 'lost';
  setTimeout(() => showEnd(won), 700);
}
function showEnd(won) {
  ovTitle.textContent = won ? 'Solved!' : 'Out of Tries';
  ovText.innerHTML = `The word was <b>${answer.toUpperCase()}</b>${mode === 'daily' ? ' · Daily #' + (dayIndex() + 1) : ''}`;
  ovStats.innerHTML = `
    <div><b>${stats.played}</b><span>PLAYED</span></div>
    <div><b>${stats.played ? Math.round(stats.won / stats.played * 100) : 0}</b><span>WIN %</span></div>
    <div><b>${stats.streak}</b><span>STREAK</span></div>
    <div><b>${stats.maxStreak}</b><span>MAX</span></div>`;
  ovBtn.textContent = 'Play Again';
  overlay.classList.remove('hidden');
}
function shakeBoard() {
  boardEl.animate(
    [{ transform: 'translateX(0)' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(0)' }],
    { duration: 220, easing: 'ease-in-out' }
  );
}

function render(animRow = -1) {
  boardEl.innerHTML = '';
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const t = document.createElement('div');
      t.className = 'tile';
      t.setAttribute('role', 'gridcell');
      const g = guesses[r];
      const letter = g ? g[c] : (r === guesses.length ? current[c] : '');
      if (letter) { t.textContent = letter; if (!g) t.classList.add('filled'); }
      if (g) {
        t.classList.add(results[r][c]);
        if (r === animRow) {
          t.classList.add('reveal');
          t.style.animationDelay = (c * 90) + 'ms';
        }
      }
      boardEl.appendChild(t);
    }
  }
  renderKeyboard();
}
function renderKeyboard() {
  const status = {};
  const rank = { absent: 1, present: 2, correct: 3 };
  guesses.forEach((g, r) => {
    for (let i = 0; i < COLS; i++) {
      const ch = g[i], s = results[r][i];
      if (!status[ch] || rank[s] > rank[status[ch]]) status[ch] = s;
    }
  });
  kbEl.innerHTML = '';
  for (const row of KEY_ROWS) {
    const div = document.createElement('div');
    div.className = 'krow';
    for (const k of row) {
      const b = document.createElement('button');
      b.className = 'key' + (k.length > 1 ? ' wide' : '') + (status[k] ? ' ' + status[k] : '');
      b.textContent = k === 'backspace' ? '⌫' : k;
      b.dataset.key = k;
      div.appendChild(b);
    }
    kbEl.appendChild(div);
  }
}

kbEl.addEventListener('click', e => {
  const b = e.target.closest('.key');
  if (b) key(b.dataset.key);
});
window.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k === 'enter') { e.preventDefault(); key('enter'); }
  else if (k === 'backspace') { e.preventDefault(); key('backspace'); }
  else if (/^[a-z]$/.test(k)) key(k);
});
document.querySelectorAll('.mode[data-mode]').forEach(b => b.addEventListener('click', () => newGame(b.dataset.mode)));
$('statsBtn').addEventListener('click', () => {
  if (state === 'playing' || state === 'menu') { toast('Finish the round first'); return; }
  showEnd(state === 'won');
});
ovBtn.addEventListener('click', () => newGame(mode));

/* ---------- audio ---------- */
let actx = null;
function unlockAudio() {
  if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (_) {} }
  if (actx && actx.state === 'suspended') actx.resume();
}
window.addEventListener('pointerdown', unlockAudio, { once: true });
window.addEventListener('keydown', unlockAudio, { once: true });
function beep(freq = 440, dur = .06, type = 'square', vol = .03) {
  if (!actx) return;
  const o = actx.createOscillator(), g = actx.createGain();
  o.type = type; o.frequency.value = freq; g.gain.value = vol;
  o.connect(g); g.connect(actx.destination); o.start();
  g.gain.exponentialRampToValueAtTime(.0001, actx.currentTime + dur);
  o.stop(actx.currentTime + dur);
}

// menu preview
render();
requestAnimationFrame(function tick() {
  toastT -= 0.016;
  if (toastT <= 0) toastEl.classList.remove('on');
  requestAnimationFrame(tick);
});
})();