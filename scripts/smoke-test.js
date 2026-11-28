#!/usr/bin/env node
/* Headless smoke test: stubs DOM + canvas, runs each game for a few frames,
   fires keyboard/pointer events, and fails on any uncaught runtime error. */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const GAMES = fs.readdirSync(path.join(ROOT, 'games')).sort();

function makeEl(id, doc) {
  const el = {
    id, style: {}, dataset: {}, children: [], listeners: {},
    textContent: '', innerHTML: '', className: '',
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    addEventListener(t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); },
    removeEventListener() {},
    appendChild(c) { this.children.push(c); return c; },
    querySelectorAll() { return []; },
    querySelector() { return null; },
    closest() { return null; },
    animate() { return { finished: Promise.resolve(), cancel() {} }; },
    getBoundingClientRect() { return { left: 0, top: 0, width: 1024, height: 768, right: 1024, bottom: 768 }; },
    setPointerCapture() {}, releasePointerCapture() {},
    setAttribute(k, v) { this[k] = v; }, getAttribute(k) { return this[k]; },
    focus() {}, click() {},
    getContext() { return makeCtx(); },
    width: 1024, height: 768
  };
  return el;
}
function makeCtx() {
  const grad = { addColorStop() {} };
  const target = {
    canvas: { width: 1024, height: 768 },
    createLinearGradient: () => grad,
    createRadialGradient: () => grad,
    createPattern: () => null,
    measureText: () => ({ width: 10 }),
    getImageData: () => ({ data: [] }),
    setTransform() {}, save() {}, restore() {}, translate() {}, rotate() {}, scale() {},
    beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, arc() {}, arcTo() {}, rect() {},
    fill() {}, stroke() {}, clip() {}, fillRect() {}, strokeRect() {}, clearRect() {},
    fillText() {}, strokeText() {}, setLineDash() {}, drawImage() {}, quadraticCurveTo() {}, bezierCurveTo() {}
  };
  return new Proxy(target, {
    get(t, p) { if (p in t) return t[p]; return () => {}; },
    set(t, p, v) { t[p] = v; return true; }
  });
}

function runGame(slug) {
  const dir = path.join(ROOT, 'games', slug);
  const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  const ids = new Set([...html.matchAll(/id="([^"]+)"/g)].map(m => m[1]));
  const modeButtons = [...html.matchAll(/data-mode="([^"]+)"/g)].map(m => m[1]);

  const elements = new Map();
  const getEl = id => {
    if (!ids.has(id)) return null;               // missing id -> null, like the real DOM
    if (!elements.has(id)) elements.set(id, makeEl(id));
    return elements.get(id);
  };

  const rafQueue = [];
  const windowListeners = {};
  const doc = {
    getElementById: getEl,
    createElement: tag => makeEl(tag),
    querySelectorAll(sel) {
      if (sel === '#beatdots i') return Array.from({ length: 4 }, (_, i) => makeEl('dot' + i));
      if (sel === '.mode[data-mode]') return modeButtons.map(m => { const e = makeEl('mode-' + m); e.dataset.mode = m; return e; });
      return [];
    },
    querySelector() { return null; },
    addEventListener(t, f) { (windowListeners[t] = windowListeners[t] || []).push(f); },
    body: makeEl('body'),
    documentElement: makeEl('html')
  };
  const store = new Map();
  const localStorage = {
    getItem: k => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: k => store.delete(k)
  };
  const win = {
    innerWidth: 1024, innerHeight: 768, devicePixelRatio: 2,
    addEventListener(t, f) { (windowListeners[t] = windowListeners[t] || []).push(f); },
    removeEventListener() {},
    requestAnimationFrame: cb => { rafQueue.push(cb); return rafQueue.length; },
    cancelAnimationFrame() {},
    setTimeout: (f, ms) => setTimeout(f, 0),
    clearTimeout,
    localStorage,
    performance: { now: () => Date.now() },
    document: doc,
    navigator: { userAgent: 'node' },
    location: { href: 'http://localhost/' }
  };
  win.window = win;
  const sandbox = {
    window: win, document: doc, localStorage, performance: win.performance,
    requestAnimationFrame: win.requestAnimationFrame, cancelAnimationFrame() {},
    setTimeout: win.setTimeout, clearTimeout, console, Math, Date, JSON, Set, Map, Array, Object, Number, String, Boolean, RegExp, Error, isNaN, parseInt, parseFloat,
    devicePixelRatio: 2, innerWidth: 1024, innerHeight: 768,
    addEventListener: win.addEventListener, removeEventListener() {},
    navigator: win.navigator, location: win.location
  };
  sandbox.globalThis = sandbox;

  const code = fs.readFileSync(path.join(dir, 'game.js'), 'utf8');
  const errors = [];
  const ctx = vm.createContext(sandbox);
  try {
    vm.runInContext(code, ctx, { filename: slug + '/game.js' });
  } catch (e) {
    errors.push('init: ' + e.message);
  }

  const fire = (target, type, ev) => {
    const ls = (target && target.listeners && target.listeners[type]) || [];
    for (const f of ls) {
      try { f(Object.assign({ preventDefault() {}, stopPropagation() {}, pointerId: 1, pointerType: 'mouse', clientX: 512, clientY: 384, key: '', target }, ev)); }
      catch (e) { errors.push(type + ': ' + e.message); }
    }
  };
  const fireWindow = (type, ev) => {
    for (const f of windowListeners[type] || []) {
      try { f(Object.assign({ preventDefault() {}, stopPropagation() {}, key: '', clientX: 512, clientY: 384, pointerId: 1, pointerType: 'mouse' }, ev)); }
      catch (e) { errors.push('window ' + type + ': ' + e.message); }
    }
  };

  let t = 0;
  const frame = (n = 1) => {
    for (let i = 0; i < n; i++) {
      t += 16.7;
      const q = rafQueue.splice(0);
      for (const cb of q) {
        try { cb(t); } catch (e) { errors.push('frame: ' + e.message); }
      }
    }
  };

  frame(3);
  fireWindow('keydown', { key: 'Enter' });
  frame(3);
  fireWindow('keydown', { key: 'ArrowRight' });
  fireWindow('keydown', { key: ' ' });
  frame(3);
  const canvas = getEl('game');
  fire(canvas, 'pointerdown', {});
  fire(canvas, 'pointermove', { clientX: 700, clientY: 300 });
  fire(canvas, 'pointerup', {});
  frame(5);
  fireWindow('keydown', { key: 'r' });
  frame(3);

  return errors;
}

let failed = 0;
for (const g of GAMES) {
  const errs = runGame(g);
  if (errs.length) {
    failed++;
    console.log('✗ ' + g);
    for (const e of [...new Set(errs)].slice(0, 6)) console.log('   ' + e);
  } else {
    console.log('✓ ' + g);
  }
}
console.log(failed ? `\n${failed} game(s) failed` : '\nAll games passed smoke test');
process.exit(failed ? 1 : 0);