import type { Stage } from './canvas.js';

export interface PointerState {
  x: number;
  y: number;
  down: boolean;
  active: boolean;
}

export interface StickState {
  active: boolean;
  dx: number;
  dy: number;
  id: number;
  ox: number;
  oy: number;
}

export interface InputOptions {
  /** Fraction of the left side that starts the virtual stick on touch. */
  stickZone?: number;
}

export interface Input {
  keys: Set<string>;
  pointer: PointerState;
  stick: StickState;
  axis: () => { x: number; y: number };
  onKey: (cb: (key: string, ev: KeyboardEvent) => void) => void;
  onPointerDown: (cb: (x: number, y: number, ev: PointerEvent) => void) => void;
  destroy: () => void;
}

const PREVENT = new Set(['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ']);

export function createInput(canvas: HTMLCanvasElement, stage: Stage, options: InputOptions = {}): Input {
  const keys = new Set<string>();
  const pointer: PointerState = { x: stage.width / 2, y: stage.height / 2, down: false, active: false };
  const stick: StickState = { active: false, dx: 0, dy: 0, id: -1, ox: 0, oy: 0 };
  const stickZone = options.stickZone ?? 0.45;
  const keyCbs: ((key: string, ev: KeyboardEvent) => void)[] = [];
  const pointerCbs: ((x: number, y: number, ev: PointerEvent) => void)[] = [];

  const onKeyDown = (ev: KeyboardEvent) => {
    const key = ev.key.toLowerCase();
    if (PREVENT.has(key)) ev.preventDefault();
    if (!keys.has(key)) {
      keys.add(key);
      for (const cb of keyCbs) cb(key, ev);
    }
  };
  const onKeyUp = (ev: KeyboardEvent) => keys.delete(ev.key.toLowerCase());

  const updatePointer = (ev: PointerEvent) => {
    const p = stage.toLocal(ev.clientX, ev.clientY);
    pointer.x = p.x;
    pointer.y = p.y;
    pointer.active = true;
  };

  const onPointerDown = (ev: PointerEvent) => {
    updatePointer(ev);
    pointer.down = true;
    canvas.setPointerCapture?.(ev.pointerId);
    if (ev.pointerType === 'touch' && pointer.x < stage.width * stickZone) {
      stick.active = true;
      stick.id = ev.pointerId;
      stick.ox = pointer.x;
      stick.oy = pointer.y;
      stick.dx = 0;
      stick.dy = 0;
    }
    for (const cb of pointerCbs) cb(pointer.x, pointer.y, ev);
  };

  const onPointerMove = (ev: PointerEvent) => {
    if (ev.pointerType === 'mouse' || pointer.down) updatePointer(ev);
    if (stick.active && ev.pointerId === stick.id) {
      let dx = pointer.x - stick.ox;
      let dy = pointer.y - stick.oy;
      const len = Math.hypot(dx, dy) || 1;
      const max = 46;
      if (len > max) {
        dx = (dx / len) * max;
        dy = (dy / len) * max;
      }
      stick.dx = dx / max;
      stick.dy = dy / max;
    }
  };

  const onPointerUp = (ev: PointerEvent) => {
    pointer.down = false;
    if (stick.active && ev.pointerId === stick.id) {
      stick.active = false;
      stick.dx = 0;
      stick.dy = 0;
      stick.id = -1;
    }
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);

  return {
    keys,
    pointer,
    stick,
    axis: () => {
      let x = 0;
      let y = 0;
      if (keys.has('a') || keys.has('arrowleft')) x--;
      if (keys.has('d') || keys.has('arrowright')) x++;
      if (keys.has('w') || keys.has('arrowup')) y--;
      if (keys.has('s') || keys.has('arrowdown')) y++;
      if (stick.active) {
        x += stick.dx;
        y += stick.dy;
      }
      const len = Math.hypot(x, y);
      if (len > 1) {
        x /= len;
        y /= len;
      }
      return { x, y };
    },
    onKey: (cb) => keyCbs.push(cb),
    onPointerDown: (cb) => pointerCbs.push(cb),
    destroy: () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    },
  };
}