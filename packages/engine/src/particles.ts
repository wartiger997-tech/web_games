export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
  gravity: number;
  drag: number;
}

export interface BurstOptions {
  gravity?: number;
  drag?: number;
  size?: number;
  speedMin?: number;
  speedMax?: number;
  lifeMin?: number;
  lifeMax?: number;
}

/** Pooled particle system — zero allocation during play. */
export class Particles {
  items: Particle[] = [];
  private pool: Particle[] = [];

  burst(x: number, y: number, color: string, count: number, options: BurstOptions = {}): void {
    const {
      gravity = 0,
      drag = 0.94,
      size = 3,
      speedMin = 40,
      speedMax = 200,
      lifeMin = 0.25,
      lifeMax = 0.6,
    } = options;
    for (let i = 0; i < count; i++) {
      const p = this.pool.pop() ?? ({} as Particle);
      const angle = Math.random() * Math.PI * 2;
      const speed = speedMin + Math.random() * (speedMax - speedMin);
      const life = lifeMin + Math.random() * (lifeMax - lifeMin);
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed;
      p.life = life;
      p.maxLife = life;
      p.color = color;
      p.size = size;
      p.gravity = gravity;
      p.drag = drag;
      this.items.push(p);
    }
  }

  update(dt: number): void {
    const items = this.items;
    for (let i = items.length - 1; i >= 0; i--) {
      const p = items[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.pool.push(p);
        items[i] = items[items.length - 1];
        items.pop();
        continue;
      }
      p.vy += p.gravity * dt;
      p.vx *= p.drag;
      p.vy *= p.drag;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  }

  draw(ctx: CanvasRenderingContext2D): void {
    for (const p of this.items) {
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life / p.maxLife));
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
  }

  clear(): void {
    for (const p of this.items) this.pool.push(p);
    this.items.length = 0;
  }
}