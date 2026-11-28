/* Real-DOM smoke test for the Next.js-only game modules.
   Boots each game with jsdom + canvas/WebAudio stubs and runs fixed updates. */
import { JSDOM } from 'jsdom';
import { AudioKit, createInput, createStage } from '@webgames/engine';
import { createUI } from '@webgames/ui';
import { LOADERS } from '../apps/hub/lib/loaders';

function makeCtx() {
  const gradient = { addColorStop() {} };
  const base: Record<string, unknown> = {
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
    get(target, prop: string) {
      if (prop in target) return target[prop];
      return () => {};
    },
    set(target, prop: string, value) {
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
    currentTime = 0;
    state = 'running';
    sampleRate = 44100;
    destination = new Node();
    createGain() { return Object.assign(new Node(), { gain: new Param() }); }
    createOscillator() { return Object.assign(new Node(), { frequency: new Param(), type: 'sine' }); }
    createBuffer(_channels: number, length: number) {
      return { getChannelData: () => new Float32Array(Math.max(1, length)) };
    }
    createBufferSource() { return Object.assign(new Node(), { buffer: null }); }
    resume() { this.state = 'running'; return Promise.resolve(); }
  };
}

function installDom() {
  const dom = new JSDOM('<!doctype html><html><body><canvas id="game"></canvas><div id="ui"></div></body></html>', {
    pretendToBeVisual: true,
    url: 'http://localhost/',
  });
  const w = dom.window as unknown as Record<string, unknown>;
  w.HTMLCanvasElement.prototype.getContext = () => makeCtx();
  (w as { AudioContext: unknown }).AudioContext = makeAudio();
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    localStorage: dom.window.localStorage,
    requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
    cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window),
    HTMLElement: dom.window.HTMLElement,
    HTMLCanvasElement: dom.window.HTMLCanvasElement,
    Node: dom.window.Node,
    Event: dom.window.Event,
    KeyboardEvent: dom.window.KeyboardEvent,
    MouseEvent: dom.window.MouseEvent,
  });
  return dom;
}

async function runGame(slug: string): Promise<string[]> {
  const errors: string[] = [];
  const dom = installDom();
  const w = dom.window;
  const canvas = w.document.getElementById('game') as HTMLCanvasElement;
  const uiRoot = w.document.getElementById('ui') as HTMLElement;

  try {
    const mod = await LOADERS[slug]();
    const stage = createStage(canvas);
    const input = createInput(canvas, stage);
    const audio = new AudioKit();
    const ui = createUI(uiRoot);
    const game = mod.createGame({ stage, input, audio, ui });

    const frame = (n: number) => {
      for (let i = 0; i < n; i++) {
        game.update(1 / 60, i / 60);
        game.draw(1, i / 60);
      }
    };

    frame(5);
    const key = (k: string) => {
      w.dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true }));
      w.dispatchEvent(new w.KeyboardEvent('keyup', { key: k, bubbles: true }));
    };
    key('Enter');
    frame(3);
    key('ArrowRight');
    key('ArrowDown');
    key(' ');

    const pointer = (type: string, x: number, y: number) => {
      const ev = new w.MouseEvent(type, { clientX: x, clientY: y, bubbles: true });
      Object.defineProperty(ev, 'pointerId', { value: 1 });
      Object.defineProperty(ev, 'pointerType', { value: 'mouse' });
      canvas.dispatchEvent(ev);
    };
    pointer('pointermove', 700, 300);
    pointer('pointerdown', 512, 384);
    pointer('pointerup', 512, 384);
    frame(5);
    key('r');
    frame(3);

    game.destroy?.();
    input.destroy();
    ui.destroy();
    stage.destroy();
  } catch (error) {
    errors.push(error instanceof Error ? error.message : String(error));
  }
  dom.window.close();
  return errors;
}

async function main() {
  const slugs = Object.keys(LOADERS).sort();
  let failed = 0;
  for (const slug of slugs) {
    const errors = await runGame(slug);
    if (errors.length) {
      failed++;
      console.log('✗ ' + slug);
      for (const e of [...new Set(errors)].slice(0, 5)) console.log('   ' + e);
    } else {
      console.log('✓ ' + slug);
    }
  }
  console.log(failed ? `\n${failed} game(s) failed` : '\nAll Next.js games passed smoke test');
  process.exit(failed ? 1 : 0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});