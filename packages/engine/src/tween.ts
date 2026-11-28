export { easeInCubic, easeOutCubic, easeInOutCubic, easeOutBack, lerp, damp, clamp } from './math.js';

export type Easing = (t: number) => number;

/** Minimal time-based tween, advanced by the fixed-step update. */
export class Tween {
  time = 0;
  duration: number;
  from: number;
  to: number;
  easing: Easing;
  done = false;

  constructor(from: number, to: number, duration: number, easing: Easing = (t) => t) {
    this.from = from;
    this.to = to;
    this.duration = Math.max(0.0001, duration);
    this.easing = easing;
  }

  update(dt: number): number {
    if (this.done) return this.to;
    this.time = Math.min(this.duration, this.time + dt);
    const t = this.easing(this.time / this.duration);
    if (this.time >= this.duration) this.done = true;
    return this.from + (this.to - this.from) * t;
  }
}