// Jakość grafiki: stały poziom z LEVELS albo dopasowanie, które zmienia tylko rozdzielczość, żeby
// utrzymać płynność. Kaczki i efekty zostają w komplecie.
export const LEVELS = [
  { maxPixels: 1_450_000, reflectionEvery: 1, maxDucks: 6 },
  { maxPixels: 1_000_000, reflectionEvery: 1, maxDucks: 6 },
  { maxPixels: 800_000, reflectionEvery: 2, maxDucks: 6 },
  { maxPixels: 600_000, reflectionEvery: 3, maxDucks: 5 },
  { maxPixels: 450_000, reflectionEvery: 4, maxDucks: 4 },
] as const;

/** auto30 i auto60 dopasowują poziom do karty; cyfra to stały poziom z LEVELS. */
export const GRAPHICS = ['auto60', 'auto30', '0', '1', '2', '3', '4'] as const;
export type Graphics = (typeof GRAPHICS)[number];

export const MIN_FPS = 30;
/** Ekran 60 Hz daje najwyżej 60, więc drobne wahania nie obniżają jakości. */
export const MIN_FPS_60 = 57;
/** Po obniżeniu celujemy tu, a podnosimy dopiero przy wyraźnym zapasie, żeby obraz nie migotał. */
const TARGET_FPS = 36;
const SPARE_FPS = 42;
/** Najmniejsza część pikseli ekranu: poniżej obraz byłby nieczytelny. */
export const MIN_SCALE = 0.15;
const WINDOW = 3;
const SETTLE = 2;

export class Quality {
  level = 0;
  /** W trybie automatycznym: jaka część pikseli ekranu jest rysowana (1 = pełna rozdzielczość). */
  scale = 1;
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

  get auto(): boolean {
    return this.mode.startsWith('auto');
  }

  /** Ile razy zmniejszyć bok obrazu; `screen` to liczba pikseli ekranu w pełnej rozdzielczości. */
  ratio(screen: number): number {
    return Math.sqrt(this.auto ? this.scale : Math.min(1, this.current.maxPixels / screen));
  }

  /** Zwraca true, gdy tryb się zmienił. Dopasowanie zaczyna od pełnej rozdzielczości. */
  setMode(mode: Graphics): boolean {
    if (mode === this.mode) return false;
    this.mode = mode;
    this.level = this.auto ? 0 : Number(mode);
    this.scale = 1;
    this.time = -SETTLE;
    this.frames = 0;
    return true;
  }

  /** dt: rzeczywisty czas klatki. Zwraca true, gdy zmieniła się rozdzielczość. */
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
    if (!this.auto) return false;
    this.time += dt;
    if (this.time <= 0) return false;
    this.frames++;
    if (this.time < WINDOW) return false;
    const fps = this.frames / this.time;
    this.time = -SETTLE;
    this.frames = 0;
    const sixty = this.mode === 'auto60';
    let next = this.scale;
    if (fps < (sixty ? MIN_FPS_60 : MIN_FPS)) {
      // Im dalej od celu, tym większy krok: koszt wody rośnie z liczbą pikseli.
      const step = Math.min(0.9, Math.max(0.4, fps / (sixty ? 60 : TARGET_FPS)));
      next = Math.max(MIN_SCALE, this.scale * step);
    } else if (!sixty && fps > SPARE_FPS) {
      next = Math.min(1, this.scale * 1.15);
    }
    if (next === this.scale) return false;
    this.scale = next;
    return true;
  }
}
