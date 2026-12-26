// Kiedy spada następny liść: w spokoju tylko pojedynczy co kilka sekund, a gęsto sypie się wyłącznie wtedy,
// gdy na kilka sekund zrywa się wiatr. Podmuch uderza szybko, szarpie i powoli słabnie, więc ostatnie liście
// opadają już spokojnie.

const CALM = { from: 4, to: 9 }; // s między liśćmi
const GUST = 0.035; // s między liśćmi w środku podmuchu
const LONG = { from: 7, to: 11 }; // ile trwa podmuch (s)
const PAUSE = { from: 35, to: 70 }; // spokój między podmuchami (s)
const FIRST = { from: 12, to: 25 }; // do pierwszego podmuchu (s)

/** Na tyle liści (w powietrzu i pływających po upadku) starcza miejsca także zaraz po podmuchu. */
export const LEAVES = 210;

export class LeafFall {
  private next = 1.5;
  private start: number;
  private length: number;
  private readonly random: () => number;

  constructor(random: () => number) {
    this.random = random;
    this.start = this.pick(FIRST);
    this.length = this.pick(LONG);
  }

  private pick({ from, to }: { from: number; to: number }): number {
    return from + (to - from) * this.random();
  }

  /** 0 = spokojnie, 1 = środek podmuchu. `now`: sekundy od startu. */
  gust(now: number): number {
    const t = (now - this.start) / this.length;
    if (t <= 0 || t >= 1) return 0;
    const rise = Math.min(1, t / 0.12), fade = Math.min(1, (1 - t) / 0.45);
    return rise * fade * (0.85 + 0.15 * Math.sin(now * 2.7));
  }

  /** Czy w tej chwili ma spaść liść; najwyżej jeden na klatkę. */
  due(now: number): boolean {
    if (now > this.start + this.length) {
      this.start = now + this.pick(PAUSE);
      this.length = this.pick(LONG);
    }
    // Narastający podmuch przyspiesza też liść, na który czekało się jeszcze w spokojnym tempie.
    const strength = this.gust(now);
    if (strength > 0) this.next = Math.min(this.next, now + GUST / strength);
    if (now < this.next) return false;
    const calm = this.pick(CALM);
    this.next = now + calm + (GUST * (0.6 + 0.8 * this.random()) - calm) * strength;
    return true;
  }
}
