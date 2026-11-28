import { loadJSON, saveJSON } from './storage.js';

export interface ToneOptions {
  freq: number;
  dur?: number;
  type?: OscillatorType;
  vol?: number;
  slideTo?: number;
  delay?: number;
}

/** Tiny synthesized-audio kit. No assets, unlocked on the first gesture. */
export class AudioKit {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  muted = loadJSON<boolean>('muted', false);

  unlock(): void {
    if (!this.ctx) {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.9;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  /** Shared audio clock — use it to sync rhythm games to the audio hardware. */
  now(): number {
    return this.ctx ? this.ctx.currentTime : performance.now() / 1000;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    saveJSON('muted', muted);
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(muted ? 0 : 0.9, this.ctx.currentTime, 0.01);
  }

  tone({ freq, dur = 0.08, type = 'square', vol = 0.03, slideTo, delay = 0 }: ToneOptions): void {
    if (!this.ctx || !this.master || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(1, freq), t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(1, slideTo), t + dur);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  noise(dur = 0.08, vol = 0.02, delay = 0): void {
    if (!this.ctx || !this.master || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const length = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    const gain = this.ctx.createGain();
    src.buffer = buffer;
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(gain);
    gain.connect(this.master);
    src.start(t);
  }

  chord(freqs: number[], dur = 0.25, type: OscillatorType = 'sine', vol = 0.025): void {
    freqs.forEach((freq, i) => this.tone({ freq, dur, type, vol, delay: i * 0.03 }));
  }

  /** Convenience helpers used across games. */
  click(): void { this.tone({ freq: 520, dur: 0.04, type: 'triangle', vol: 0.025 }); }
  merge(step = 0): void { this.tone({ freq: 300 + step * 55, dur: 0.07, type: 'triangle', vol: 0.03 }); }
  hit(): void { this.tone({ freq: 180, dur: 0.06, type: 'square', vol: 0.025, slideTo: 90 }); }
  win(): void {
    this.chord([523, 659, 784, 1047], 0.22, 'sine', 0.03);
  }
  lose(): void { this.tone({ freq: 140, dur: 0.35, type: 'sawtooth', vol: 0.045, slideTo: 45 }); }
}