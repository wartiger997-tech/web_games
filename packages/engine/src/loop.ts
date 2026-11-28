export interface LoopOptions {
  /** Fixed simulation step in seconds. 1/120 gives smooth, stable physics. */
  step?: number;
  /** Clamp for a single animation frame (tab switches, GC pauses). */
  maxFrame?: number;
  autoPause?: boolean;
}

export interface Loop {
  start: () => void;
  stop: () => void;
  setPaused: (paused: boolean) => void;
  isPaused: () => boolean;
  destroy: () => void;
}

/**
 * Fixed-timestep accumulator loop.
 * update() always receives the same dt, so physics is deterministic and
 * frame-rate independent. draw() receives an interpolation alpha.
 */
export function createLoop(
  update: (dt: number, time: number) => void,
  draw: (alpha: number, time: number) => void,
  options: LoopOptions = {},
): Loop {
  const step = options.step ?? 1 / 120;
  const maxFrame = options.maxFrame ?? 0.1;
  let raf = 0;
  let last = 0;
  let acc = 0;
  let running = false;
  let paused = false;

  const frame = (now: number) => {
    if (!running) return;
    if (!last) last = now;
    let dt = (now - last) / 1000;
    last = now;
    if (dt > maxFrame) dt = maxFrame;

    if (!paused) {
      acc += dt;
      let guard = 0;
      while (acc >= step && guard++ < 16) {
        update(step, now / 1000);
        acc -= step;
      }
      if (guard >= 16) acc = 0;
    }

    draw(paused ? 1 : acc / step, now / 1000);
    raf = requestAnimationFrame(frame);
  };

  const onVisibility = () => {
    if (options.autoPause === false) return;
    paused = document.hidden;
    last = 0;
    acc = 0;
  };

  return {
    start() {
      if (running) return;
      running = true;
      last = 0;
      acc = 0;
      document.addEventListener('visibilitychange', onVisibility);
      raf = requestAnimationFrame(frame);
    },
    stop() {
      running = false;
      cancelAnimationFrame(raf);
    },
    setPaused(value: boolean) {
      paused = value;
      last = 0;
      acc = 0;
    },
    isPaused: () => paused,
    destroy() {
      running = false;
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVisibility);
    },
  };
}