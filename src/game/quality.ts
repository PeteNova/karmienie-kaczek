// Jakość grafiki: ręczny poziom albo dopasowanie, które obniża poziomy, gdy brakuje kl./s. Tylko w dół, żeby nie migotało.
export const LEVELS = [
  { maxPixels: 1_450_000, reflectionEvery: 1, maxDucks: 5 },
  { maxPixels: 1_000_000, reflectionEvery: 1, maxDucks: 5 },
  { maxPixels: 800_000, reflectionEvery: 2, maxDucks: 5 },
  { maxPixels: 600_000, reflectionEvery: 3, maxDucks: 4 },
  { maxPixels: 450_000, reflectionEvery: 4, maxDucks: 3 },
] as const;

/** auto30 i auto60 dopasowują poziom do karty; cyfra to stały poziom z LEVELS. */
export const GRAPHICS = ['auto60', 'auto30', '0', '1', '2', '3', '4'] as const;
export type Graphics = (typeof GRAPHICS)[number];

export const MIN_FPS = 34;
/** Ekran 60 Hz daje najwyżej 60, więc drobne wahania nie obniżają jakości. */
export const MIN_FPS_60 = 57;
const WINDOW = 4;
const SETTLE = 3;

export class Quality {
  level = 0;
  /** Płynność z ostatniej sekundy, do pokazania w ustawieniach. */
  fps = 0;
  private mode: Graphics = 'auto30';
  private shownTime = 0;
  private shownFrames = 0;
  private time = -SETTLE;
  private frames = 0;

  get current(): (typeof LEVELS)[number] {
    return LEVELS[this.level];
  }

  /** Zwraca true, gdy poziom się zmienił. Zmiana trybu na automatyczny zaczyna dopasowanie od najwyższego. */
  setMode(mode: Graphics): boolean {
    if (mode === this.mode) return false;
    const before = this.level;
    this.mode = mode;
    this.level = mode.startsWith('auto') ? 0 : Number(mode);
    this.time = -SETTLE;
    this.frames = 0;
    return this.level !== before;
  }

  /** dt: rzeczywisty czas klatki. Zwraca true, gdy poziom się zmienił. */
  update(dt: number): boolean {
    // Długa przerwa to uśpiona karta, nie wolna grafika.
    if (dt > 0.5) {
      this.time = -SETTLE;
      this.frames = 0;
      return false;
    }
    this.shownTime += dt;
    this.shownFrames++;
    if (this.shownTime >= 1) {
      this.fps = this.shownFrames / this.shownTime;
      this.shownTime = this.shownFrames = 0;
    }
    if (!this.mode.startsWith('auto')) return false;
    this.time += dt;
    if (this.time <= 0) return false;
    this.frames++;
    if (this.time < WINDOW) return false;
    const fps = this.frames / this.time;
    this.time = -SETTLE;
    this.frames = 0;
    const wanted = this.mode === 'auto60' ? MIN_FPS_60 : MIN_FPS;
    if (fps >= wanted || this.level === LEVELS.length - 1) return false;
    // Daleko od celu schodzimy o dwa poziomy, żeby dopasowanie nie trwało pół minuty.
    this.level = Math.min(LEVELS.length - 1, this.level + (this.mode === 'auto60' && fps < wanted * 0.65 ? 2 : 1));
    return true;
  }
}
