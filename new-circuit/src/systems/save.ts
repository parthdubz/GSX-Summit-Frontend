/** Local persistence. Validates everything it loads; never throws. */
export interface SaveData {
  version: 1;
  bestScore: number;
  highestLevel: number;
  completed: number;
  failed: number;
  bestStreak: number;
}

export const SAVE_KEY = 'circuit.save.v1';

export function defaults(): SaveData {
  return { version: 1, bestScore: 0, highestLevel: 0, completed: 0, failed: 0, bestStreak: 0 };
}

const count = (v: unknown, max = 1e9): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max ? Math.floor(v) : null;

/** Turn arbitrary parsed JSON into valid SaveData, field by field. */
export function sanitize(raw: unknown): SaveData {
  const d = defaults();
  if (typeof raw !== 'object' || raw === null) return d;
  const r = raw as Record<string, unknown>;
  d.bestScore = count(r.bestScore) ?? d.bestScore;
  d.highestLevel = count(r.highestLevel, 1e6) ?? d.highestLevel;
  d.completed = count(r.completed) ?? d.completed;
  d.failed = count(r.failed) ?? d.failed;
  d.bestStreak = count(r.bestStreak) ?? d.bestStreak;
  return d;
}

export interface StorageLike {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
}

export class SaveStore {
  data: SaveData;
  constructor(private storage: StorageLike | null = SaveStore.browserStorage()) {
    this.data = this.load();
  }

  private static browserStorage(): StorageLike | null {
    try {
      return typeof localStorage === 'undefined' ? null : localStorage;
    } catch {
      return null; // storage blocked (private mode, sandboxed iframe)
    }
  }

  load(): SaveData {
    try {
      const text = this.storage?.getItem(SAVE_KEY);
      return text ? sanitize(JSON.parse(text)) : defaults();
    } catch {
      return defaults();
    }
  }

  save(): void {
    try {
      this.storage?.setItem(SAVE_KEY, JSON.stringify(this.data));
    } catch {
      /* quota or blocked: keep playing with in-memory data */
    }
  }

  recordWin(level: number, score: number, streak: number): void {
    this.data.completed++;
    // "highestLevel" is stored as the furthest puzzle number reached; solving puzzle N means N+1 is reached.
    this.data.highestLevel = Math.max(this.data.highestLevel, level + 1);
    this.data.bestScore = Math.max(this.data.bestScore, score);
    this.data.bestStreak = Math.max(this.data.bestStreak, streak);
    this.save();
  }

  recordLevelReached(level: number): void {
    this.data.highestLevel = Math.max(this.data.highestLevel, level);
    this.save();
  }

  recordFail(score: number): void {
    this.data.failed++;
    this.data.bestScore = Math.max(this.data.bestScore, score);
    this.save();
  }
}
