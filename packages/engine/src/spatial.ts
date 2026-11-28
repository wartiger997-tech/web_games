export interface SpatialItem {
  x: number;
  y: number;
  r: number;
}

/** Uniform-grid spatial hash for broad-phase circle queries. */
export class SpatialHash<T extends SpatialItem> {
  private cells = new Map<number, T[]>();
  constructor(private cellSize = 64) {}

  private key(cx: number, cy: number): number {
    return cx * 73856093 ^ cy * 19349663;
  }

  clear(): void {
    this.cells.clear();
  }

  insert(item: T): void {
    const minX = Math.floor((item.x - item.r) / this.cellSize);
    const maxX = Math.floor((item.x + item.r) / this.cellSize);
    const minY = Math.floor((item.y - item.r) / this.cellSize);
    const maxY = Math.floor((item.y + item.r) / this.cellSize);
    for (let cy = minY; cy <= maxY; cy++) {
      for (let cx = minX; cx <= maxX; cx++) {
        const key = this.key(cx, cy);
        let bucket = this.cells.get(key);
        if (!bucket) {
          bucket = [];
          this.cells.set(key, bucket);
        }
        bucket.push(item);
      }
    }
  }

  query(x: number, y: number, r: number, out: T[] = []): T[] {
    out.length = 0;
    const minX = Math.floor((x - r) / this.cellSize);
    const maxX = Math.floor((x + r) / this.cellSize);
    const minY = Math.floor((y - r) / this.cellSize);
    const maxY = Math.floor((y + r) / this.cellSize);
    for (let cy = minY; cy <= maxY; cy++) {
      for (let cx = minX; cx <= maxX; cx++) {
        const bucket = this.cells.get(this.key(cx, cy));
        if (!bucket) continue;
        for (const item of bucket) if (!out.includes(item)) out.push(item);
      }
    }
    return out;
  }

  /** Rebuild every frame for moving entities. */
  rebuild(items: readonly T[]): void {
    this.clear();
    for (const item of items) this.insert(item);
  }
}