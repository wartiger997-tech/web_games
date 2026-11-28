#!/usr/bin/env node
/* Real-DOM smoke test for the TypeScript/Vite builds in public/games/.
   Uses jsdom + a canvas 2D stub, boots each bundle, runs frames and fires input. */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { JSDOM } from 'jsdom';

const root = resolve(new URL('..', import.meta.url).pathname);
const publicDir = join(root, 'public', 'games');
const games = readdirSync(publicDir, { withFileTypes: true })
  .filter((d) => d.isDirectory() && existsSync(join(publicDir, d.name, 'index.html')))
  .map((d) => d.name)
  .sort();

function makeCtx() {
  const gradient = { addColorStop() {} };
  const base = {
    canvas: { width: 1024, height: 768 },
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
    createPattern: () => null,
    measureText: () => ({ width: 10 }),
    setTransform() {}, save() {}, restore() {}, translate() {}, rotate() {}, scale() {},
    beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, arc() {}, arcTo() {}, rect() {},
    fill() {}, stroke() {}, clip() {}, fillRect() {}, strokeRect() {}, clearRect() {},
    fillText() {}, strokeText() {}, setLineDash() {}, drawImage() {},
    quadraticCurveTo() {}, bezierCurveTo() {},
  };
  return new Proxy(base, {
    get(target, prop) {
      if (prop in target) return target[prop];
      return () => {};
    },
    set(target, prop, value) {
      target[prop] = value;
      return true;
    },
  });
}

function makeAudio() {
  class Param {
    setValueAtTime() {}
    exponentialRampToValueAtTime() {}
    setTargetAtTime() {}
    linearRampToValueAtTime() {}
  }
  class Node {
    connect() {}
    disconnect() {}
    start() {}
    stop() {}
  }
  return class AudioContextStub {
    constructor() {
      this.currentTime = 0;
      this.state = 'running';
      this.sampleRate = 44100;
      this.destination = new Node();
    }
    createGain() { return Object.assign(new Node(), { gain: new Param() }); }
    createOscillator() { return Object.assign(new Node(), { frequency: new Param(), type: 'sine' }); }
    createBuffer(_channels, length) {
      return { getChannelData: () => new Float32Array(Math.max(1, length)) };
    }
    createBufferSource() { return Object.assign(new Node(), { buffer: null }); }
    resume() { this.state = 'running'; return Promise.resolve(); }
  };
}

async function runGame(slug) {
  const dir = join(publicDir, slug);
  const html = readFileSync(join(dir, 'index.html'), 'utf8');
  const assets = readdirSync(join(dir, 'assets')).filter((f) => f.endsWith('.js'));
  const bundle = assets.map((f) => readFileSync(join(dir, 'assets', f), 'utf8')).join('\n');

  const dom = new JSDOM(html, {
    runScripts: 'outside-only',
    pretendToBeVisual: true,
    url: `http://localhost/games/${slug}/`,
  });
  const { window } = dom;
  const errors = [];

  window.HTMLCanvasElement.prototype.getContext = () => makeCtx();
  window.AudioContext = makeAudio();
  window.addEventListener('error', (e) => errors.push(e.message || String(e.error)));
  window.addEventListener('unhandledrejection', (e) => errors.push(String(e.reason)));

  try {
    window.eval(bundle);
  } catch (e) {
    errors.push('init: ' + e.message);
  }

  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  await wait(120);

  const key = (k) => {
    window.dispatchEvent(new window.KeyboardEvent('keydown', { key: k, bubbles: true }));
    window.dispatchEvent(new window.KeyboardEvent('keyup', { key: k, bubbles: true }));
  };
  const pointer = (type, x, y) => {
    const ev = new window.MouseEvent(type, { clientX: x, clientY: y, bubbles: true });
    Object.defineProperty(ev, 'pointerId', { value: 1 });
    Object.defineProperty(ev, 'pointerType', { value: 'mouse' });
    window.document.getElementById('game')?.dispatchEvent(ev);
  };

  key('Enter');
  await wait(60);
  key('ArrowRight');
  key('ArrowDown');
  key(' ');
  pointer('pointermove', 700, 300);
  pointer('pointerdown', 512, 384);
  pointer('pointerup', 512, 384);
  await wait(120);
  key('r');
  await wait(80);

  return errors;
}

let failed = 0;
for (const slug of games) {
  const errors = await runGame(slug);
  if (errors.length) {
    failed++;
    console.log('✗ ' + slug);
    for (const e of [...new Set(errors)].slice(0, 5)) console.log('   ' + e);
  } else {
    console.log('✓ ' + slug);
  }
}
console.log(failed ? `\n${failed} game(s) failed` : '\nAll Next-stack games passed smoke test');
process.exit(failed ? 1 : 0);