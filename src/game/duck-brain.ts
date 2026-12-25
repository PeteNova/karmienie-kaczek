// Zachowanie kaczki: pływanie (czasem zaciekawienie wiaderkiem) -> zauważenie -> podpłynięcie -> jedzenie -> radość.
// Jedną kępkę dziobie; rozsypane płatki zbiera z powierzchni, płynąc powoli z dziobem na wodzie.
import type { Food, Grain } from './food.ts';
import type { Back, Carrier, Spot } from './perch.ts';
import { POND, swimmable, type Point } from './pond.ts';
import { Route } from './route.ts';

export type DuckState = 'swim' | 'curious' | 'notice' | 'approach' | 'eat' | 'skim' | 'happy' | 'shake';

const BILL_REACH = 0.56;
/** Z tej odległości przygląda się kaczka, której ziarno zajęła inna. */
const WATCH_DISTANCE = 1.35;
/** Kęs (s): dziób schodzi na wodę, skubie, łapie kępkę, zaczyna się unosić, głowa jest w górze, koniec przełykania. */
const EAT = { touch: 0.4, bite: 0.7, rise: 0.85, up: 1.3, end: 1.75 };
const NEXT_BITE = 0.6; // m od dzioba: po taki płatek sięga od razu, bez podnoszenia głowy
const BITE = 24; // ziaren na raz, żeby po dużym wysypie starczyło dla innych
const HAPPY_TIME = 0.9;
const PATIENCE = 2; // s: potem zjada to, co ma pod dziobem, zamiast czekać na swój płatek
/** Od tylu płatków na grzbiecie kaczka je strzepuje. */
export const ITCH = 12;
/** Do `least` płatków tylko się otrząsa, od `sure` zawsze macha skrzydłami; pomiędzy losuje, a szansa na machanie rośnie. */
export const FLAP_LOAD = { least: 24, sure: 120 };
export const flapChance = (flakes: number): number => smooth((flakes - FLAP_LOAD.least) / (FLAP_LOAD.sure - FLAP_LOAD.least));
/** Skrzydła są wyłączone, dopóki nie powstanie ruchoma kaczka (osobny projekt); zostaje samo trzęsienie tułowiem. */
export const WINGS: boolean = false;
export const FLAP_TIME = 2.7; // s: trzęsienie tułowiem, potem stanięcie dęba i machanie skrzydłami
export const SHAKE_TIME = WINGS ? FLAP_TIME : 1;
const SHAKE_REST = 4; // s: przy ciągłym sypaniu nie trzęsie się bez przerwy
/** Zbieranie z powierzchni: dziób leży na wodzie i przeczesuje ją na boki. */
const SKIM_SPEED = 0.2; // m/s
const UNDER = 0.32; // bliżej środka kaczki płatek jest pod piersią
// Chwytanie to osobne kłapnięcia: otwarty dziób wciąga płatki z bliska, zamykając się, połyka je.
const PECKS = 4.5; // kłapnięć na sekundę
const SHUT = 0.65; // w tej części kłapnięcia dziób się zamyka
const SUCK = 0.11; // m: z tej odległości od czubka płatek płynie do dzioba
const SUCK_SPEED = 0.55; // m/s
const GRAB = 0.055; // m: tyle wokół czubka łapie przy zamknięciu
const MOUTHFUL = 8; // płatków na jedno kłapnięcie
/** Od szyi cofniętej do wyciągniętej: odległość dzioba przed środkiem kaczki. */
export const NECK = { near: 0.44, far: 0.68 };
const DAB_FAR = 0.49; // m: najdalsze sięgnięcie przy kęsie
const NECK_SPEED = 0.45; // m/s
const SIDE_REACH = 0.18; // tyle w bok odchyla samą głowę; dalej obraca się cała
const SIDE_SPEED = 0.8; // m/s
const BACK_SPEED = 0.12; // m/s: cofanie od płatka tuż pod dziobem
const MORSEL_TIME = 0.45; // co tyle sekund wybiera następny płatek, po który sięga
const SKIM_SWEEP = 0.09; // m: przeczesywanie w każdą stronę wokół płatka
const SKIM_PACE = 0.9; // przeczesań tam i z powrotem na sekundę
const SKIM_CROWD = 5; // od tylu płatków obok siebie kaczka zbiera zamiast dziobać
const SKIM_SEEK = 1.1; // dalej płatków nie szuka bez podpłynięcia
const SKIM_GIVE_UP = 2.5; // s bez kęsa
// Prędkości prawdziwej krzyżówki: spokojnie ok. 0,3 m/s, do karmy ok. 0,7 m/s.
const STROLL = 0.25; // m/s
const HURRY = 0.7; // m/s
/** Kaczka rozpędza się i wytraca prędkość jak ciało w wodzie, a nie skokiem; tak samo skręca. */
const ACCELERATION = 1.3; // m/s²
const BRAKING = 1.6; // m/s²
const MAX_TURN = 2.4; // rad/s
const TURN_EASE = 7; // 1/s

const smooth = (v: number) => {
  const t = Math.max(0, Math.min(1, v));
  return t * t * (3 - 2 * t);
};

export class DuckBrain implements Carrier {
  back: Back | null = null;
  readonly tilt = { pitch: 0, roll: 0 };
  gesture: 'shake' | 'preen' | null = null;
  head: Spot | null = null;
  state: DuckState = 'swim';
  stateTime = 0;
  position: Point;
  heading = 0.6; // obrót wokół Y; 0 = przodem do kamery (+Z)
  speed = 0;
  /** Prędkość obrotu (rad/s); dodatnia = w lewo kaczki. */
  spin = 0;
  private cruise = 0; // prędkość, do której dąży
  private wantedSpin = 0;
  /** Sekundy, przez które nurkuje w miejscu (ustawia widok kaczki). */
  tipping = 0;
  /** Sekundy, przez które stoi w miejscu i czyści pióra (ustawia widok kaczki). */
  resting = 0;
  /** Sekundy, przez które macha skrzydłami: nic jej wtedy nie odrywa (ustawia widok kaczki). */
  flapping = 0;
  /** Czy tym razem strzepuje karmę machaniem, a nie samym otrząśnięciem; potrafi to tylko kaczka z ruchomymi skrzydłami. */
  vigorous = false;
  /** Ile trwa otrzepywanie; kaczka z ruchomymi skrzydłami macha dłużej (ustawia widok kaczki). */
  shakeTime = SHAKE_TIME;
  /** Płynne schodzenie innym z drogi (liczy stado). */
  readonly drift = { x: 0, z: 0 };
  eaten = 0;
  /** -1..1: faza przeczesywania na boki. */
  sweep = 0;
  /** Gdzie przed sobą jest teraz dziób przy zbieraniu (widok wyciąga i cofa szyję). */
  reach = BILL_REACH;
  /** I ile w bok (w lewo dodatnio). */
  side = 0;
  private morsel: Grain | null = null;
  private depth = 1;
  private won = false; // czy z tego kęsa coś jej przypadło
  private choose = 0; // za ile sekund następny płatek
  private peck = 0; // 0..1: faza kłapnięcia
  /** 0..1: jak szeroko dziób jest otwarty przy zbieraniu. */
  gape = 0;
  /** Gdzie widok naprawdę ma czubek dzioba i czy dotyka nim wody; bez widoku (testy) liczy się z szyi. */
  bill: { x: number; z: number; wet: boolean } | null = null;
  /** 0..1: na ile głowa jest opuszczona do kęsa. */
  dab = 0;
  private hungry = 0; // s od ostatniego kęsa przy zbieraniu
  noticeTime = 0.15;
  /** Ziarno przydzielone przez stado; samotna kaczka bierze najbliższe. */
  claim: Grain | null = null;
  /** Ustawiane przez stado: ta kaczka tylko się przygląda. */
  watching = false;
  /** Ustawiane przez ciekawość: dokąd podpłynąć i na co patrzeć. */
  interest: { spot: Point; look: Point; speed: number } | null = null;
  private wander: Point;
  private readonly route = new Route(); // droga dookoła kamieni i gałęzi
  private food: Grain | null = null;
  private patience: number | null = null; // s do otrzepania; null = nic jej nie uwiera
  private rested = 0; // s do chwili, gdy może otrzepać się znowu
  private readonly random: () => number;

  constructor(start: Point = { x: -0.8, z: -0.7 }, random: () => number = Math.random) {
    this.position = { ...start };
    this.wander = { ...start };
    this.random = random;
  }

  private set(state: DuckState): void {
    this.state = state;
    this.stateTime = 0;
  }

  private nearest(food: Food, claimed = true): Grain | null {
    if (claimed && this.claim?.alive && food.open(this.claim, this)) return this.claim;
    let best: Grain | null = null;
    let bestDistance = Infinity;
    for (const p of food.pellets) {
      if (!food.open(p, this)) continue;
      const d = Math.hypot(p.target.x - this.position.x, p.target.z - this.position.z);
      if (d < bestDistance) [best, bestDistance] = [p, d];
    }
    return best;
  }

  update(dt: number, food: Food): void {
    this.stateTime += dt;
    this.wantedSpin = 0;
    this.dab = 0;
    if (this.food && !this.food.alive) this.food = null;

    this.flapping = Math.max(0, this.flapping - dt);
    const free = this.flapping === 0;
    if (free && this.state === 'swim' && this.interest) this.set('curious');
    else if (this.state === 'curious' && !this.interest) this.set('swim');
    if (free && (this.state === 'swim' || this.state === 'curious') && food.hasFor(this)) this.set('notice');
    this.feel(dt, food);

    switch (this.state) {
      case 'swim': {
        this.resting -= dt;
        if ((this.tipping -= dt) > 0 || this.resting > 0) { this.cruise = 0; break; }
        let way = this.route.towards(this.position, this.wander);
        if (!way || Math.hypot(this.wander.x - this.position.x, this.wander.z - this.position.z) < 0.25) {
          const a = this.random() * Math.PI * 2;
          const r = Math.sqrt(this.random()) * 0.6;
          // Cel odsunięty od przeszkód, żeby dało się do niego dopłynąć.
          this.wander = swimmable({ x: POND.cx + Math.cos(a) * POND.rx * r, z: POND.cz + Math.sin(a) * POND.rz * r });
          way = this.route.towards(this.position, this.wander) ?? this.wander;
        }
        // Z dalekiej wody wraca żwawiej, żeby nie zniknęła na długo.
        const away = Math.hypot((this.position.x - POND.cx) / POND.rx, (this.position.z - POND.cz) / POND.rz);
        // Przy omijaniu skręca żwawiej.
        this.turnTowards(way, way === this.wander ? 1.2 : 3);
        this.cruise = Math.min(HURRY, STROLL + Math.max(0, away - 1) * 0.4);
        break;
      }
      case 'curious': {
        const { spot, look, speed } = this.interest!;
        const distance = Math.hypot(spot.x - this.position.x, spot.z - this.position.z);
        // Dopłynęła: stoi i przygląda się. Rusza znów dopiero, gdy wiaderko wyraźnie się odsunie.
        const way = distance > (this.cruise > 0 ? 0.15 : 0.4) ? this.route.towards(this.position, spot) : null;
        if (way) {
          this.turnTowards(way, 2.5);
          this.cruise = Math.min(speed, 0.1 + distance);
        } else {
          this.cruise = 0;
          this.turnTowards(look, 2);
        }
        break;
      }
      case 'notice': {
        this.cruise = 0;
        this.food = this.nearest(food);
        if (!this.food) { this.set('swim'); break; }
        this.turnTowards(this.food.target, 8);
        if (this.stateTime >= this.noticeTime) this.set('approach');
        break;
      }
      case 'approach': {
        this.food = this.nearest(food);
        if (!this.food) { this.set('swim'); break; }
        // Kaczki potrafią zagrodzić sobie drogę; wtedy każda bierze to, czego dosięga.
        let waiting = this.watching;
        if (this.stateTime > PATIENCE) {
          const close = this.nearest(food, false);
          if (close?.landed && Math.hypot(close.target.x - this.position.x, close.target.z - this.position.z) <= BILL_REACH) {
            this.food = close;
            waiting = false;
          }
        }
        const t = this.food.target;
        const distance = Math.hypot(t.x - this.position.x, t.z - this.position.z);
        // Płatek na grzbiecie sąsiadki: tylko się obraca i sięga.
        if (this.food.perch) {
          this.cruise = 0;
          if (this.turnTowards(t, 5) && !waiting) this.set('eat');
          break;
        }
        const reach = waiting ? WATCH_DISTANCE : BILL_REACH;
        const way = distance <= reach ? t : this.route.towards(this.position, t, reach * 0.8);
        // Bliżej się nie da (karma za przeszkodą): stoi i patrzy.
        if (!way) { this.cruise = 0; this.turnTowards(t, 5); break; }
        const aligned = this.turnTowards(way, 5);
        if (!waiting && way === t && aligned && distance <= reach && this.food.landed) {
          // Tuż pod piersią dzioba płasko nie położy: tam dziobie.
          if (distance > UNDER && this.crowd(food, t) >= SKIM_CROWD) {
            this.bill = null;
            this.reach = BILL_REACH;
            this.side = 0;
            this.startSkim();
          } else this.set('eat');
          break;
        }
        // Kaczka nie krąży wokół bliskiego ziarna: najpierw się obraca, potem płynie.
        // Przed celem zwalnia, żeby dopłynąć dziobem do ziarna, a nie przejechać po nim.
        const left = way === t ? distance - reach * 0.8 : distance;
        this.cruise = left > 0 && (aligned || distance > 0.6) ? Math.min(aligned ? HURRY : STROLL, 0.15 + left * 0.9) : 0;
        break;
      }
      case 'eat': {
        this.cruise = 0;
        const t = this.stateTime;
        // Płatek na grzbiecie sąsiadki leży wyżej, więc głowa schodzi tylko do połowy.
        if (t <= dt) {
          this.depth = this.food?.perch ? 0.5 : 1;
          this.won = false;
        }
        this.dab = this.depth * smooth(t / EAT.touch) * (1 - smooth((t - EAT.rise) / (EAT.up - EAT.rise)));
        if (this.food) this.aim(food, this.food, dt);
        if (t < EAT.bite) break;
        if (this.food) {
          // Zjada całą kępkę w zasięgu dzioba.
          const { x, z } = this.food.target;
          let bite = 0;
          for (let i = food.pellets.length - 1; i >= 0 && bite < BITE; i--) {
            const p = food.pellets[i]!;
            if (!(p.landed || (p.perch && p.perch.on !== this)) || Math.hypot(p.target.x - x, p.target.z - z) >= 0.22) continue;
            food.remove(p);
            bite++;
          }
          this.eaten += bite;
          this.food = null;
          this.won = bite > 0;
        }
        // Obok leżą następne: głowa zostaje przy wodzie i zbiera dalej, zamiast pochylać się do każdego osobno.
        // Tak samo, gdy kępkę sprzed dzioba porwała inna.
        if (this.depth === 1 && t < EAT.rise && this.within(food, NEXT_BITE)) { this.startSkim(); break; }
        // Przełyka spokojnie dopiero, gdy nic już nie czeka.
        if (t >= (food.hasFor(this) ? EAT.up : EAT.end)) this.set(food.hasFor(this) ? 'notice' : this.won ? 'happy' : 'swim');
        break;
      }
      case 'skim': {
        this.skim(dt, food);
        break;
      }
      case 'happy': {
        this.cruise = 0;
        if (food.hasFor(this)) this.set('notice');
        else if (this.stateTime >= HAPPY_TIME) this.set('swim');
        break;
      }
      case 'shake': {
        this.cruise = 0;
        if (this.stateTime < this.shakeTime) break;
        this.rested = SHAKE_REST;
        this.patience = null;
        this.set(food.hasFor(this) ? 'notice' : 'swim');
        break;
      }
    }
    this.spin += (this.wantedSpin - this.spin) * Math.min(1, TURN_EASE * dt);
    this.heading += this.spin * dt;
    this.speed += Math.max(-BRAKING * dt, Math.min(ACCELERATION * dt, this.cruise - this.speed));
    // Także w miejscu: obracając się, kaczka nie wsuwa dzioba ani ogona w gałąź.
    const step = this.speed * dt;
    this.position = swimmable({ x: this.position.x + Math.sin(this.heading) * step, z: this.position.z + Math.cos(this.heading) * step }, this.heading);
  }

  /** Gdy na grzbiecie zbierze się więcej karmy, po chwili staje i ją strzepuje; nie przerywa kęsa ani nurka. */
  private feel(dt: number, food: Food): void {
    this.rested -= dt;
    if (this.state === 'shake') return;
    const load = food.countOn(this);
    if (load < ITCH) this.patience = null;
    else if (this.patience === null) this.patience = 0.4 + this.random() * 1.2;
    else {
      this.patience = Math.max(0, this.patience - dt);
      if (!this.patience && this.rested <= 0 && this.state !== 'eat' && this.tipping <= 0) {
        this.vigorous = this.random() < flapChance(load);
        this.set('shake');
      }
    }
  }

  /** Szyja sięga po kępkę, a płatki tuż przy dziobie spływają do niego. */
  private aim(food: Food, grain: Grain, dt: number): void {
    const dx = grain.target.x - this.position.x;
    const dz = grain.target.z - this.position.z;
    const fx = Math.sin(this.heading);
    const fz = Math.cos(this.heading);
    const along = dx * fx + dz * fz;
    // Dalej dziób leży płasko i pod wodę weszłaby z nim głowa; resztę drogi płatek dopływa sam.
    this.reach = Math.max(NECK.near, Math.min(DAB_FAR, along));
    this.side = Math.max(-SIDE_REACH, Math.min(SIDE_REACH, dx * fz - dz * fx));
    // Od kępki tuż pod piersią odsuwa się, zamiast sięgać pod siebie.
    if (!grain.perch && along < NECK.near) this.cruise = -BACK_SPEED;
    if (this.stateTime < EAT.touch || !this.bill?.wet) return;
    const { x, z } = grain.target;
    for (const p of food.pellets) {
      if (p.landed && Math.hypot(p.target.x - x, p.target.z - z) < 0.22) food.tug(p, this.bill, (SUCK_SPEED / 2) * dt);
    }
  }

  private startSkim(): void {
    this.peck = this.hungry = this.choose = 0;
    this.morsel = null;
    this.set('skim');
  }

  /** Czy przed kaczką, najwyżej tyle metrów od dzioba, pływa jeszcze jakiś płatek. */
  private within(food: Food, range: number): boolean {
    const x = this.position.x + Math.sin(this.heading) * BILL_REACH;
    const z = this.position.z + Math.cos(this.heading) * BILL_REACH;
    return food.pellets.some((p) => p.landed && Math.hypot(p.target.x - x, p.target.z - z) < range
      && Math.hypot(p.target.x - this.position.x, p.target.z - this.position.z) > UNDER);
  }

  private crowd(food: Food, at: Point): number {
    let n = 0;
    for (const p of food.pellets) if (p.landed && Math.hypot(p.target.x - at.x, p.target.z - at.z) < 0.35) n++;
    return n;
  }

  /**
   * Zbiera rozsypane płatki, trafiając w wybrany całym ciałem: szyja wyciąga się albo cofa, głowa
   * odchyla w bok, tułów obraca w jego stronę, a kaczka podpływa do dalekiego i cofa się od zbyt bliskiego.
   */
  private skim(dt: number, food: Food): void {
    this.sweep = Math.sin(this.stateTime * Math.PI * 2 * SKIM_PACE);
    this.hungry += dt;
    const fx = Math.sin(this.heading);
    const fz = Math.cos(this.heading);
    /** Ile płatek jest przed kaczką i ile w lewo od niej (tak jak obrót głowy). */
    const ahead = (p: Grain) => (p.target.x - this.position.x) * fx + (p.target.z - this.position.z) * fz;
    const left = (p: Grain) => (p.target.x - this.position.x) * fz - (p.target.z - this.position.z) * fx;
    const under = (p: Grain) => Math.hypot(p.target.x - this.position.x, p.target.z - this.position.z) <= UNDER;

    this.choose -= dt;
    if (this.choose <= 0 || !this.morsel?.alive) {
      // Los wśród płatków przed sobą (każdy z równą szansą, bez tworzenia listy); gdy tam pusto, najbliższy.
      let picked: Grain | null = null;
      let close: Grain | null = null;
      let choices = 0;
      let nearest = SKIM_SEEK;
      for (const p of food.pellets) {
        if (!p.landed || under(p)) continue;
        const along = ahead(p);
        if (along > UNDER && along < NECK.far + 0.02 && Math.abs(left(p)) < 0.3 && this.random() * ++choices < 1) picked = p;
        const d = Math.hypot(along - BILL_REACH, left(p));
        if (d < nearest) [close, nearest] = [p, d];
      }
      this.morsel = picked ?? close;
      this.choose = MORSEL_TIME;
    }
    const morsel = this.morsel?.alive && !under(this.morsel) ? this.morsel : null;
    if (!morsel) this.choose = Math.min(this.choose, 0);
    if (this.hungry > SKIM_GIVE_UP || (!morsel && this.hungry > 0.6)) {
      this.cruise = 0;
      this.set(food.hasFor(this) ? 'notice' : 'happy');
      return;
    }

    // Dziób: szyja po płatek, do tego przeczesywanie na boki.
    const along = morsel ? ahead(morsel) : BILL_REACH;
    const wanted = Math.max(NECK.near, Math.min(NECK.far, along));
    const aside = Math.max(-SIDE_REACH, Math.min(SIDE_REACH, morsel ? left(morsel) : 0)) + this.sweep * SKIM_SWEEP;
    this.reach += Math.max(-NECK_SPEED * dt, Math.min(NECK_SPEED * dt, wanted - this.reach));
    this.side += Math.max(-SIDE_SPEED * dt, Math.min(SIDE_SPEED * dt, aside - this.side));

    this.bite(dt, food, this.bill ?? {
      x: this.position.x + fx * this.reach + fz * this.side,
      z: this.position.z + fz * this.reach - fx * this.side,
      wet: true,
    });

    // Reszta ciała.
    if (!morsel) { this.cruise = 0; return; }
    const aligned = this.turnTowards(morsel.target, 2.5);
    // W zasięgu szyi stoi i pracuje szyją; płynie dopiero po to, czego nie dosięga.
    this.cruise = along < NECK.near ? -BACK_SPEED : along > NECK.far ? (aligned ? SKIM_SPEED : 0.03) : 0.02;
  }

  private bite(dt: number, food: Food, at: { x: number; z: number; wet: boolean }): void {
    const before = this.peck;
    this.peck += PECKS * dt;
    const snap = before < SHUT && this.peck >= SHUT;
    this.peck %= 1;
    this.gape = this.peck < SHUT ? Math.sin((Math.PI * this.peck) / SHUT) : 0;
    if (!at.wet) return;
    let taken = 0;
    for (let i = food.pellets.length - 1; i >= 0; i--) {
      const p = food.pellets[i]!;
      if (!p.landed) continue;
      const d = Math.hypot(p.target.x - at.x, p.target.z - at.z);
      if (snap && d < GRAB && taken < MOUTHFUL) {
        food.remove(p);
        taken++;
        this.eaten++;
        this.hungry = 0;
      } else if (this.gape > 0 && d < SUCK) food.tug(p, at, SUCK_SPEED * dt);
    }
  }

  /** Przesunięcie z zewnątrz (rozpychanie w stadzie). */
  shove(p: Point): void {
    this.position = swimmable(p, this.heading);
  }

  private turnTowards(target: Point, rate: number): boolean {
    const wanted = Math.atan2(target.x - this.position.x, target.z - this.position.z);
    const diff = Math.atan2(Math.sin(wanted - this.heading), Math.cos(wanted - this.heading));
    this.wantedSpin = Math.max(-MAX_TURN, Math.min(MAX_TURN, diff * Math.min(rate, TURN_EASE / 2)));
    return Math.abs(diff) < 0.5;
  }
}
