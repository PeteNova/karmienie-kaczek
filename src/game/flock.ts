// Stado: o każdą kępkę ściga się do trzech najbliższych kaczek (która pierwsza, ta lepsza), reszta się przygląda.
import { gapBetween } from './bump.ts';
import { CHARACTERS } from './character.ts';
import { Curiosity } from './curiosity.ts';
import { DuckBrain, WING_ROOM } from './duck-brain.ts';
import type { Food, Grain } from './food.ts';
import { BODY, type Point } from './pond.ts';

export const MIN_DISTANCE = 0.87;
const CLUSTER = 0.35;
const RIVALS = 3; // tyle kaczek naraz sięga po tę samą kępkę; więcej się wokół niej nie zmieści
const ELBOW = 0.92; // rywalki przy tej samej kępce odsuwają się dopiero z tak bliska (× MIN_DISTANCE)
const TOUCH = 0.68; // m: bliżej kadłuby by się przenikały, więc odsuwają się obie, także przy jedzeniu
const LOOK_AHEAD = 0.8; // na tyle sekund naprzód
const PUSH = 0.75; // prędkość rozchodzenia się przy pełnym nałożeniu, m/s
const SKIN = 0.02; // m: tyle wody zostaje między dotykającymi się kaczkami
const PASSES = 6; // tyle razy na klatkę sprawdza się zetknięcia: odsunięta może trafić na następną
/** Karma na cudzym grzbiecie kusi tylko od czasu do czasu: co tyle sekund jedną kaczkę, na parę dziobnięć. */
const TREAT = { first: 4, from: 14, to: 38, pecks: 3 };
const STARTS: Point[] = [
  { x: 0, z: -1.7 }, { x: 1.7, z: -0.8 }, { x: -1.1, z: 0.3 }, { x: 0.9, z: 0.4 }, { x: 0.1, z: -0.5 },
];

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);

export class Flock {
  /** Kaczki na wodzie; liczbę zmienia rodzic. */
  ducks: DuckBrain[];
  private readonly all: DuckBrain[];
  private readonly curiosity: Curiosity;
  private readonly random: () => number;
  private untilTreat = TREAT.first; // s z karmą na czyimś grzbiecie

  constructor(random: () => number = Math.random) {
    this.random = random;
    this.all = STARTS.map((start, i) => {
      const duck = new DuckBrain(start, random);
      duck.character = CHARACTERS[i % CHARACTERS.length]!;
      duck.heading = random() * Math.PI * 2;
      // Nie wszystkie reagują w tej samej chwili; rezerwująca reaguje najszybciej.
      duck.noticeTime = 0.04 + random() * 0.16;
      return duck;
    });
    this.ducks = this.all;
    this.curiosity = new Curiosity(this.all, random);
  }

  setCount(count: number): void {
    this.ducks = this.all.slice(0, Math.max(1, count));
    for (const duck of this.all) {
      duck.claim = null;
      duck.treat = 0;
    }
  }

  get eaten(): number {
    return this.ducks.reduce((sum, d) => sum + d.eaten, 0);
  }

  /** `bucket` to miejsce na wodzie, nad którym ktoś trzyma wiaderko. */
  update(dt: number, food: Food, bucket: Point | null = null): void {
    this.curiosity.update(dt, this.ducks, bucket, food.pellets.length > 0);
    this.tempt(dt, food);
    this.assign(food);
    for (const duck of this.ducks) {
      if (duck.claim && duck.state === 'approach') food.approach(duck.claim, duck.position, dt);
      duck.watching = !duck.claim;
      duck.company = this.ducks.length > 1;
      duck.served = false;
      duck.room = Infinity;
      for (const other of this.ducks) if (other !== duck) duck.room = Math.min(duck.room, distance(duck.position, other.position));
    }
    for (const { claim, position } of this.ducks) {
      const on = claim?.perch && this.ducks.find((d) => d === claim.perch!.on);
      if (on && distance(on.position, position) < 1.6) on.served = true;
    }
    for (let i = 0; i < this.ducks.length; i++) {
      const a = this.ducks[i]!;
      for (let j = i + 1; j < this.ducks.length; j++) {
        const b = this.ducks[j]!;
        if (distance(a.position, b.position) > 2.8) continue;
        const { gap, x, z } = gapBetween(a, b);
        a.passBy(b, gap, x, z);
        b.passBy(a, gap, -x, -z);
      }
    }
    for (const duck of this.ducks) duck.update(dt, food);
    this.separate(dt);
    this.collide();
  }

  /** Co jakiś czas jedną z kaczek, które nic ważnego nie robią, kusi płatek leżący na najbliższym cudzym grzbiecie. */
  private tempt(dt: number, food: Food): void {
    if (!food.carried || this.ducks.some((d) => d.treat > 0) || (this.untilTreat -= dt) > 0) return;
    let eager: DuckBrain | null = null;
    let best: Grain | null = null;
    let shortest = Infinity;
    for (const duck of this.ducks) {
      if (!duck.idle) continue;
      duck.treat = 1; // na próbę: czy mogłaby
      for (const grain of food.pellets) {
        if (!grain.perch || !food.open(grain, duck) || this.ducks.some((d) => d === grain.perch!.on && d.flapping > 0)) continue;
        const d = distance(duck.position, grain.target);
        if (d < shortest) [eager, best, shortest] = [duck, grain, d];
      }
      duck.treat = 0;
    }
    if (!eager || !best) { this.untilTreat = 1; return; }
    this.untilTreat = TREAT.from + this.random() * (TREAT.to - TREAT.from);
    eager.tempt(best, 1 + Math.floor(this.random() * TREAT.pecks));
  }

  private assign(food: Food): void {
    for (const duck of this.ducks) {
      if (duck.claim && (!duck.claim.alive || !food.open(duck.claim, duck))) duck.claim = null;
    }
    // Zachłannie od najkrótszej drogi: najbliższa wolna kaczka rusza po ziarno. Bez tworzenia tablic,
    // bo ziaren bywa kilkaset.
    for (;;) {
      let hungry: DuckBrain | null = null;
      let best: Grain | null = null;
      let shortest = Infinity;
      for (const duck of this.ducks) {
        if (duck.claim) continue;
        for (const grain of food.pellets) {
          if (!food.open(grain, duck)) continue;
          const d = distance(duck.position, grain.target);
          if (d >= shortest || this.taken(grain)) continue;
          [hungry, best, shortest] = [duck, grain, d];
        }
      }
      if (!hungry) return;
      hungry.claim = best;
    }
  }

  private taken(grain: Grain): boolean {
    let rivals = 0;
    for (const d of this.ducks) if (d.claim && distance(d.claim.target, grain.target) < CLUSTER) rivals++;
    return rivals >= RIVALS;
  }

  /**
   * Kaczki omijają się zawczasu i miękko: liczy się położenie za chwilę, odsuwanie zaczyna się przed
   * zetknięciem i narasta płynnie (bez skokowych popchnięć, od których kołysały się na boki).
   */
  private separate(dt: number): void {
    const weight = (d: DuckBrain) => (d.state === 'eat' || d.flapping > 0 ? 0 : d.claim || d.beside || d.state === 'skim' ? 0.3 : 1);
    const ahead = (d: DuckBrain): Point => ({
      x: d.position.x + Math.sin(d.heading) * d.speed * LOOK_AHEAD,
      z: d.position.z + Math.cos(d.heading) * d.speed * LOOK_AHEAD,
    });
    const wanted = this.ducks.map(() => ({ x: 0, z: 0 }));
    for (let i = 0; i < this.ducks.length; i++) {
      for (let j = i + 1; j < this.ducks.length; j++) {
        const a = this.ducks[i];
        const b = this.ducks[j];
        // Podpływa po karmę z grzbietu tamtej: odstępu nie trzyma, wystarczy, że się nie zetkną.
        if (a.beside === b || b.beside === a) continue;
        let wa = weight(a);
        let wb = weight(b);
        // Do tej samej kępki pierwszeństwo ma bliższa: jej nikt nie odpycha, więc nie zagrodzą sobie drogi nawzajem.
        const race = !!a.claim && !!b.claim && distance(a.claim.target, b.claim.target) < CLUSTER;
        if (race && wa && wb) {
          if (distance(a.position, a.claim!.target) <= distance(b.position, b.claim!.target)) wa = 0;
          else wb = 0;
        }
        const gap = distance(a.position, b.position);
        if (gap < TOUCH) { wa = Math.max(wa, 0.3); wb = Math.max(wb, 0.3); }
        const total = wa + wb;
        const soon = ahead(a);
        const then = ahead(b);
        const near = race ? gap : Math.min(gap, distance(soon, then));
        // Od machającej skrzydłami inne odsuwają się dalej.
        const range = a.flapping > 0 || b.flapping > 0 ? WING_ROOM * 1.2 : MIN_DISTANCE * (race ? ELBOW : 1.25);
        if (near >= range || total === 0) continue;
        const nx = gap > 0.001 ? (b.position.x - a.position.x) / gap : 1;
        const nz = gap > 0.001 ? (b.position.z - a.position.z) / gap : 0;
        const push = ((range - near) / range + Math.max(0, TOUCH - gap) * 4) * PUSH;
        const pa = (push * wa) / total;
        const pb = (push * wb) / total;
        wanted[i]!.x -= nx * pa;
        wanted[i]!.z -= nz * pa;
        wanted[j]!.x += nx * pb;
        wanted[j]!.z += nz * pb;
      }
    }
    const ease = Math.min(1, dt * 3.5);
    this.ducks.forEach((duck, i) => {
      const drift = duck.drift;
      drift.x += (wanted[i]!.x - drift.x) * ease;
      drift.z += (wanted[i]!.z - drift.z) * ease;
      if (Math.hypot(drift.x, drift.z) < 0.01) return;
      // Bokiem spycha tylko lekko, a do tego lekko skręca dziób w stronę wolnej wody, żeby nie płynąć „krabem”.
      const fx = Math.sin(duck.heading), fz = Math.cos(duck.heading);
      const left = drift.x * fz - drift.z * fx;
      duck.steer = Math.max(-0.8, Math.min(0.8, left * 1.4));
      // Hamowanie wylicza już passBy. Drugie hamowanie odpychaniem wstecz
      // potrafiło skasować cały ruch do przodu w połowie zakrętu.
      const back = Math.min(0, drift.x * fx + drift.z * fz) * Math.min(0.7, Math.max(0, duck.speed) * 5);
      duck.shove({ x: duck.position.x + (drift.x - fx * back) * dt, z: duck.position.z + (drift.z - fz * back) * dt });
    });
  }

  /** Ostatnie słowo: ciała są twarde. Które się zetkną, rozsuwają się i nie płyną dalej w siebie, cokolwiek robią. */
  private collide(): void {
    // Zajęta (je, zbiera, macha skrzydłami) ustępuje mniej.
    const give = (d: DuckBrain) => (d.state === 'eat' || d.state === 'peck' || d.state === 'skim' || d.flapping > 0 ? 0.35 : 1);
    const front = (d: DuckBrain, other: DuckBrain) => (d.beside === other ? d.front : BODY.ends);
    for (let pass = 0; pass < PASSES; pass++) {
      let touched = false;
      for (let i = 0; i < this.ducks.length; i++) {
        for (let j = i + 1; j < this.ducks.length; j++) {
          const a = this.ducks[i]!, b = this.ducks[j]!;
          if (distance(a.position, b.position) > 1.1) continue;
          const { gap, x, z } = gapBetween(a, b, front(a, b), front(b, a));
          const deep = SKIN - gap;
          if (deep <= 0.0005) continue;
          touched = true;
          const share = give(a) / (give(a) + give(b));
          a.shove({ x: a.position.x - x * deep * share, z: a.position.z - z * deep * share });
          b.shove({ x: b.position.x + x * deep * (1 - share), z: b.position.z + z * deep * (1 - share) });
        }
      }
      if (!touched) return;
    }
  }
}
