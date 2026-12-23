// Automatyczna jakość: gdy kl./s spada, obniżamy kolejne poziomy. Tylko w dół, żeby nie migotało.
export const LEVELS = [
  { maxPixels: 1_450_000, reflectionEvery: 1, maxDucks: 5 },
  { maxPixels: 1_000_000, reflectionEvery: 1, maxDucks: 5 },
  { maxPixels: 800_000, reflectionEvery: 2, maxDucks: 5 },
  { maxPixels: 600_000, reflectionEvery: 3, maxDucks: 4 },
  { maxPixels: 450_000, reflectionEvery: 4, maxDucks: 3 },
] as const;

export const MIN_FPS = 34;
const WINDOW = 4;
const SETTLE = 3;

export class Quality {
  level = 0;
  private time = -SETTLE;
  private frames = 0;

  get current(): (typeof LEVELS)[number] {
    return LEVELS[this.level];
  }

  /** dt: rzeczywisty czas klatki. Zwraca true, gdy poziom się zmienił. */
  update(dt: number): boolean {
    // Długa przerwa to uśpiona karta, nie wolna grafika.
    if (dt > 0.5) {
      this.time = -SETTLE;
      this.frames = 0;
      return false;
    }
    this.time += dt;
    if (this.time <= 0) return false;
    this.frames++;
    if (this.time < WINDOW) return false;
    const fps = this.frames / this.time;
    this.time = -SETTLE;
    this.frames = 0;
    if (fps >= MIN_FPS || this.level === LEVELS.length - 1) return false;
    this.level++;
    return true;
  }
}
