import type { AudioKit, Input, Stage } from '@webgames/engine';
import type { UI } from '@webgames/ui';

export interface GameDeps {
  stage: Stage;
  input: Input;
  audio: AudioKit;
  ui: UI;
}

export interface GameInstance {
  update: (dt: number, time?: number) => void;
  draw: (alpha?: number, time?: number) => void;
  destroy?: () => void;
}

export type GameFactory = (deps: GameDeps) => GameInstance;
export type GameModule = { createGame: GameFactory };