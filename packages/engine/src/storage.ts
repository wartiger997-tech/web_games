const PREFIX = 'wg:';

export function loadJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function saveJSON(key: string, value: unknown): void {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    /* private mode / quota — ignore */
  }
}

export function loadNumber(key: string, fallback = 0): number {
  const value = loadJSON<number>(key, fallback);
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export function saveNumber(key: string, value: number): void {
  saveJSON(key, value);
}