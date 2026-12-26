// Wierzch karmy w kubku: które płatki na nim leżą, jak zsuwają się ku wylewowi i które właśnie wypadają.
// Miejsca w częściach promienia kubka (koło o promieniu 1); wygląd i wysokość dolicza scene/bucket.ts.
import { REPOSE } from './cup.ts';
import type { Vec3 } from './food.ts';
import type { Point } from './pond.ts';

export const TOP = 640; // tyle płatków zakrywa pełną powierzchnię w kilku warstwach; reszta leży pod nimi
/** Zapas na płatki, które właśnie przechodzą przez krawędź, gdy na ich miejsce odsłoniły się następne. */
export const POOL = TOP + 360;
const FASTEST = 5; // promieni na sekundę: szybciej płatki po sobie nie zjeżdżają
const STEEP = 0.14; // rad: o tyle ponad kąt usypania stok wytrzyma, zanim się osunie
const SETTLED = 0.05; // rad: o tyle poniżej niego zatrzymuje się lawina
const AVALANCHE = 6; // rad/s: tak szybko osuwa się stok

/**
 * Stok karmy w kubku. Płatki trzymają się siebie, więc stok przechyla się razem z kubkiem i nie wyrównuje jak woda.
 * Dopiero za stromy osuwa się lawiną, i to tylko do kąta, przy którym płatki znów się trzymają.
 */
export class Bed {
  /** Prostopadła do stoku w układzie kubka (jednostkowa). */
  readonly normal: Vec3 = { x: 0, y: 1, z: 0 };
  /** Czy właśnie się osuwa. */
  sliding = false;

  /** Usypane od nowa. */
  reset(): void {
    Object.assign(this.normal, { x: 0, y: 1, z: 0 });
    this.sliding = false;
  }

  /** `up`: pion świata w układzie kubka; `pouring`: płatki lecą przez krawędź; `shake` 0..1 rozluźnia stok. */
  update(dt: number, up: Vec3, pouring: boolean, shake: number): void {
    const n = this.normal;
    const angle = Math.acos(Math.min(1, Math.max(-1, n.x * up.x + n.y * up.y + n.z * up.z)));
    const holds = REPOSE * (1 - 0.6 * shake);
    if (angle > holds + (pouring ? 0 : STEEP * (1 - shake))) this.sliding = true;
    const goal = holds - (pouring ? 0 : SETTLED);
    if (angle <= goal) this.sliding = false;
    if (!this.sliding) return;
    const t = Math.min(AVALANCHE * dt, angle - goal) / angle;
    const s = Math.max(1e-4, Math.sin(angle));
    const a = Math.sin((1 - t) * angle) / s, b = Math.sin(t * angle) / s;
    const x = n.x * a + up.x * b, y = n.y * a + up.y * b, z = n.z * a + up.z * b;
    const size = Math.hypot(x, y, z) || 1;
    Object.assign(n, { x: x / size, y: y / size, z: z / size });
  }
}
const NEAR = 0.2; // promienia: sąsiedztwo, w którym liczy się ścisk
const RISE = 0.2; // s: tyle odsłania się płatek spod spodu

export interface Flake {
  x: number;
  z: number;
  /** Najdalej od osi, gdzie jego brzeg nie przebija blachy. */
  readonly rim: number;
  /** Drobny, układa się przy ściance. */
  readonly edge: boolean;
  /** Przylgnął do blachy nad karmą: nie zjeżdża i wypada dopiero na końcu. */
  readonly stuck: boolean;
  /** Leży na wierzchu; `false`: czeka w zapasie albo jest już w drodze przez krawędź (`leaving`). */
  on: boolean;
  leaving: boolean;
  /** 0..1: na ile odsłonił się spod innych albo (`dropped`) spadł na wierzch przy napełnianiu. */
  bare: number;
  dropped: boolean;
}

export class Pile {
  readonly flakes: readonly Flake[];
  /** Ile ich leży na wierzchu. */
  lying = 0;
  private clock = 0;
  private readonly random: () => number;

  /** `rims`: jak daleko od osi może leżeć każdy z płatków; `edge` i `stuck` mówią, które są jakie. */
  constructor(rims: readonly number[], edge: (i: number) => boolean, stuck: (i: number) => boolean, random: () => number = Math.random) {
    this.random = random;
    this.flakes = rims.map((rim, i) => ({ x: 0, z: 0, rim, edge: edge(i), stuck: stuck(i), on: false, leaving: false, bare: 1, dropped: false }));
  }

  /**
   * Wierzch zsuwa się ku wylewowi `lip` (kierunek na brzegu), gdy wypada `rate` płatków na sekundę. Płatki
   * nie płyną równo: raz rusza jedna grupa, raz druga, a sąsiednie na chwilę się trzymają.
   */
  slide(dt: number, rate: number, lip: Point): void {
    this.clock += dt;
    // Szeroki pas zsuwający się ku brzegowi; połowa stoi, więc reszta idzie dwa razy szybciej.
    const pace = Math.min(FASTEST, (3 * rate) / Math.max(60, this.lying)) * dt;
    for (const f of this.flakes) {
      if (!f.on) continue;
      f.bare = Math.min(1, f.bare + dt / RISE);
      if (rate <= 0 || f.stuck) continue;
      if (Math.sin(f.x * 6 + 2.5 * Math.sin(f.z * 5 + this.clock * 7) + this.clock * 17) < 0) continue;
      const x = lip.x * f.rim - f.x, z = lip.z * f.rim - f.z;
      const far = Math.max(1e-3, Math.sqrt(x * x + z * z));
      const step = Math.min(pace, far);
      f.x += (0.7 * lip.x + (0.3 * x) / far) * step;
      f.z += (0.7 * lip.z + (0.3 * z) / far) * step;
      const out = Math.sqrt(f.x * f.x + f.z * f.z) / f.rim;
      if (out <= 1) continue;
      f.x /= out;
      f.z /= out;
    }
  }

  /**
   * Skąd zjechały górne płatki, tam odsłaniają się następne, a w ścisku górne przykrywają dolne: tych nie widać,
   * więc to one pokazują się w pustym miejscu. Wołane, gdy karma się rusza.
   */
  spread(): void {
    const all = this.flakes.filter((f) => f.on && !f.stuck && f.bare === 1);
    if (all.length < 20) return;
    const usual = this.lying * NEAR ** 2;
    for (let n = 0; n < 14; n++) {
      let buried: Flake | null = null;
      let most = 1.3 * usual;
      for (let k = 0; k < 8; k++) {
        const f = all[Math.floor(this.random() * all.length)]!;
        if (f.bare < 1) continue;
        let near = 0;
        for (const o of all) if ((o.x - f.x) ** 2 + (o.z - f.z) ** 2 < NEAR ** 2) near++;
        if (near <= most) continue;
        most = near;
        buried = f;
      }
      if (!buried) continue;
      const { x, z } = buried;
      if (this.uncover(buried, null) < 2.5 / this.lying) Object.assign(buried, { x, z });
      else Object.assign(buried, { bare: 0, dropped: false });
    }
  }

  /** Zabiera z wierzchu `n` płatków leżących najbliżej wylewu i zwraca ich numery; przylepione idą ostatnie. */
  take(n: number, lip: Point): number[] {
    if (n <= 0) return [];
    const far = (f: Flake) => (1 - f.x * lip.x - f.z * lip.z) ** 2 + (0.5 * (f.x * lip.z - f.z * lip.x)) ** 2 + (f.stuck ? 100 : 0);
    const out: { f: Flake; i: number; d: number }[] = [];
    this.flakes.forEach((f, i) => { if (f.on) out.push({ f, i, d: far(f) }); });
    out.sort((a, b) => a.d - b.d).splice(n);
    for (const { f } of out) {
      f.on = false;
      f.leaving = true;
    }
    this.lying -= out.length;
    return out.map(({ i }) => i);
  }

  /** Płatek wyleciał z kubka: jego miejsce w zapasie jest wolne. */
  gone(i: number): void {
    this.flakes[i]!.leaving = false;
  }

  /**
   * Na wierzchu leży tyle, ile może przy `count` w kubku: w puste miejsca odsłaniają się płatki spod spodu.
   * `lip`: wylew, przy którym nic się nie odsłania (tam płatki dopiero zjeżdżają); bez niego płatki dosypują się z góry.
   */
  settle(count: number, lip: Point | null): void {
    const wanted = Math.min(TOP, count);
    for (let i = this.flakes.length - 1; i >= 0 && this.lying > wanted; i--) {
      const f = this.flakes[i]!;
      if (!f.on) continue;
      f.on = false;
      this.lying--;
    }
    for (let i = 0; i < this.flakes.length && this.lying < wanted; i++) {
      const f = this.flakes[i]!;
      if (f.on || f.leaving || (f.stuck && wanted < 150)) continue;
      this.uncover(f, lip);
      f.on = true;
      f.bare = 0;
      f.dropped = lip === null;
      this.lying++;
    }
  }

  /** Kładzie płatek w najbardziej pustym z kilku losowych miejsc; zwraca kwadrat odległości do sąsiada. */
  private uncover(f: Flake, lip: Point | null): number {
    let best = -1;
    for (let k = 0; k < 10; k++) {
      const r = f.rim * (f.stuck || f.edge ? 0.88 + 0.12 * this.random() : Math.sqrt(this.random()));
      const a = this.random() * Math.PI * 2;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const last = lip !== null && (x - lip.x) ** 2 + (z - lip.z) ** 2 < 0.36 ? 0.01 : 1;
      let room = 4 * last;
      for (const o of this.flakes) {
        if (!o.on) continue;
        const d = ((o.x - x) ** 2 + (o.z - z) ** 2) * last;
        if (d < room && (room = d) <= best) break; // gorsze od już znalezionego
      }
      if (room <= best) continue;
      best = room;
      f.x = x;
      f.z = z;
    }
    return best;
  }
}
