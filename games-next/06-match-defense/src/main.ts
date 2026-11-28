import '@webgames/ui/theme.css';
import './style.css';
import { AudioKit, createInput, createLoop, createStage, $ } from '@webgames/engine';
import { createUI } from '@webgames/ui';
import { createGame } from './game';

const canvas = $<HTMLCanvasElement>('game');
const stage = createStage(canvas);
const input = createInput(canvas, stage);
const audio = new AudioKit();
const ui = createUI($('ui'));

const game = createGame({ stage, input, audio, ui });
const loop = createLoop(
  (dt) => game.update(dt),
  () => game.draw(),
  { step: 1 / 120 },
);

window.addEventListener('pointerdown', () => audio.unlock(), { once: true });
window.addEventListener('keydown', () => audio.unlock(), { once: true });
loop.start();

window.addEventListener('beforeunload', () => {
  loop.destroy();
  input.destroy();
  ui.destroy();
});
