// Zachowanie kaczki: pływanie (czasem zaciekawienie wiaderkiem) -> zauważenie -> podpłynięcie -> jedzenie -> radość.
// Jedną kępkę dziobie; rozsypane płatki zbiera z powierzchni, płynąc powoli z dziobem na wodzie.
import { gapBetween, type Outline } from './bump.ts';
import { CHARACTERS, type Character } from './character.ts';
import type { Food, Grain } from './food.ts';
import type { Back, Carrier, Spot } from './perch.ts';
import { canDive, BODY, POND, swimmable, type Point } from './pond.ts';
import { Route } from './route.ts';

export type Reaction = 'shake' | 'flap' | 'preen' | 'dive';
export type DuckState = 'swim' | 'curious' | 'notice' | 'approach' | 'eat' | 'peck' | 'retreat' | 'skim' | 'happy' | 'shake';

const BILL_REACH = 0.56;
/** Z tej odległości przygląda się kaczka, której ziarno zajęła inna. */
const WATCH_DISTANCE = 1.35;
/** Kęs (s): dziób schodzi na wodę, skubie, łapie kępkę, zaczyna się unosić, głowa jest w górze, koniec przełykania. */
const EAT = { touch: 0.4, bite: 0.7, rise: 0.85, up: 1.3, end: 1.75 };
const NEXT_BITE = 0.6; // m od dzioba: po taki płatek sięga od razu, bez podnoszenia głowy
const BITE = 72; // ziaren na raz, żeby po dużym wysypie starczyło dla innych
const HAPPY_TIME = 0.9;
const PATIENCE = 2; // s: potem zjada to, co ma pod dziobem, zamiast czekać na swój płatek
/**
 * Dziobnięcie w płatek na cudzym grzbiecie: jeden szybki ruch w upatrzone miejsce. W trakcie nie da się go już
 * poprawić, więc gdy tamta kaczka akurat odpłynie, dziób trafia obok.
 */
export const PECK = { strike: 0.22, hold: 0.05, end: 0.5 }; // s: dziób na płatku, zaczyna się unosić, koniec
/**
 * Dwa sposoby, każdy z własnym zasięgiem (m przed środkiem kaczki): zwykle dziobie z góry, a czasem kładzie dziób
 * płasko jak na wodzie; wtedy musi przekręcić głowę prawie na bok, żeby chwycić płatek z obu stron.
 */
export const PECK_REACH = { above: { near: 0.41, far: 0.53 }, flat: { near: 0.5, far: 0.575 } };
const PECK_ASIDE = 0.13; // m: najdalej tyle w bok
const FLAT_CHANCE = 0.2;
const FLAT_PACE = 1.3; // chwyt z boku trwa tyle razy dłużej
const EITHER_AFTER = 0.5; // s przy samym płatku: potem dziobie tak, jak się da
const CATCH = 0.02; // m: tyle od czubka dzioba może leżeć płatek
const PINCH = 2; // tyle płatków naraz mieści czubek dzioba
const STRAY = 0.05; // m: gdy płatek tak bardzo ucieka, widzi to i przerywa
const POISED = 0.35; // na ile opuszcza głowę już w drodze, żeby dziobnąć od razu
const NOSE = 0.1; // m: tak skraca się jej przód (BODY.ends), gdy szyja jest nad cudzym grzbietem
const FLANK = 0.52; // m: bliżej środka tamtej nie podpłynie
const CHASES = 2; // tyle razy goni uciekający płatek
const REACH_FOR = 4.5; // s: dłużej nie próbuje
const RETREAT = 0.8; // s
/** Ta, z której wyjadają, stoi, ale co chwilę kawałek odpływa. */
const STILL = { from: 2, to: 7 }; // s
const STIR = { from: 0.7, to: 1.8 }; // s
/** Tyle miejsca (m) potrzeba, żeby otworzyć skrzydła i nikogo nimi nie dotknąć. */
export const WING_ROOM = 1.12;
/** Do strzepywania karmy wystarcza mniej: machającej inne ustępują z drogi (liczy stado). */
export const SHRUG_ROOM = 0.75;
/** Od tylu płatków na grzbiecie kaczka najpierw próbuje się otrząsnąć. */
export const ITCH = 5;
/** Gdy po lekkim otrząśnięciu zostaje co najmniej tyle płatków, wstaje lekko do pionu i macha skrzydłami. */
export const STILL_ITCHY = 4;
/** Przy większym zasypaniu od `least` czasem od razu macha, od `sure` zawsze. */
export const FLAP_LOAD = { least: 16, sure: 90 };
export const flapChance = (flakes: number): number => smooth((flakes - FLAP_LOAD.least) / (FLAP_LOAD.sure - FLAP_LOAD.least));
/** Skrzydła są wyłączone, dopóki nie powstanie ruchoma kaczka (osobny projekt); zostaje samo trzęsienie tułowiem. */
export const WINGS: boolean = false;
export const FLAP_TIME = 2.7; // s: trzęsienie tułowiem, potem stanięcie dęba i machanie skrzydłami
export const SHAKE_TIME = WINGS ? FLAP_TIME : 1;
const SHAKE_REST = 1.5; // s: przy ciągłym sypaniu nie trzęsie się bez przerwy
/** Zbieranie z powierzchni: dziób leży na wodzie i przeczesuje ją na boki. */
const SKIM_SPEED = 0.2; // m/s
const UNDER = 0.32; // bliżej środka kaczki płatek jest pod piersią
// Chwytanie to osobne kłapnięcia: otwarty dziób wciąga płatki z bliska, zamykając się, połyka je.
const PECKS = 4.5; // kłapnięć na sekundę
const SHUT = 0.65; // w tej części kłapnięcia dziób się zamyka
const SUCK = 0.11; // m: z tej odległości od czubka płatek płynie do dzioba
const SUCK_SPEED = 0.55; // m/s
const GRAB = 0.055; // m: tyle wokół czubka łapie przy zamknięciu
const MOUTHFUL = 24; // płatków na jedno kłapnięcie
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
/** Zryw: przez kilka sekund szybciej, niż krzyżówka umie płynąć długo (ok. 0,7 m/s); głowa pracuje wtedy w przód i w tył. */
export const DASH = 0.88; // m/s
const DASH_FOR = { from: 2.5, to: 4.5 }; // s
const DASH_EVERY = { from: 16, to: 38 }; // s
const DASH_ROOM = 1.6; // m: bliżej celu nie warto się rozpędzać
/** Co tyle sekund losuje nową prędkość pływania z zakresu swojego usposobienia i płynnie do niej dochodzi. */
const NEW_PACE = { from: 3, to: 10 };
const PACE_EASE = 0.7; // 1/s
const LOAF = { chance: 0.4, from: 1.5, to: 5 }; // po dopłynięciu czasem tylko dryfuje (s)
/** Kaczka rozpędza się i wytraca prędkość jak ciało w wodzie, a nie skokiem; tak samo skręca. */
const ACCELERATION = 1.05; // m/s²
const BRAKING = 1.25; // m/s²
const MAX_TURN = 2.05; // rad/s
const TURN_EASE = 5.2; // 1/s

const smooth = (v: number) => {
  const t = Math.max(0, Math.min(1, v));
  return t * t * (3 - 2 * t);
};

export class DuckBrain implements Carrier {
  back: Back | null = null;
  outline: Outline | null = null;
  readonly tilt = { pitch: 0, roll: 0 };
  /** Na ile kadłub wyszedł z wody przy podrywaniu się (0 = pływa, 1 = nad taflą); ustawia widok kaczki. */
  lift = 0;
  gesture: 'shake' | 'flap' | 'preen' | null = null;
  head: Spot | null = null;
  state: DuckState = 'swim';
  stateTime = 0;
  position: Point;
  heading = 0.6; // obrót wokół Y; 0 = przodem do kamery (+Z)
  speed = 0;
  /** Prędkość obrotu (rad/s); dodatnia = w lewo kaczki. */
  spin = 0;
  readonly moved = { x: 0, z: 0 };
  private readonly was: Point;
  private cruise = 0; // prędkość, do której dąży
  private wantedSpin = 0;
  /** Sekundy, przez które nurkuje w miejscu (ustawia widok kaczki). */
  tipping = 0;
  /** Sekundy, przez które stoi w miejscu i czyści pióra (ustawia widok kaczki). */
  resting = 0;
  /** s swobodnego odpływania w tył po machaniu skrzydłami: nie wiosłuje i nie skręca, niesie ją pęd. */
  adrift = 0;
  /** Sekundy, przez które macha skrzydłami: nic jej wtedy nie odrywa (ustawia widok kaczki). */
  flapping = 0;
  /** Czy tym razem strzepuje karmę machaniem, a nie samym otrząśnięciem; potrafi to tylko kaczka z ruchomymi skrzydłami. */
  vigorous = false;
  /** Czym pozbywa się karmy w stanie `shake`: otrząśnięcie, machanie, wyskubywanie z piór albo zanurzenie. */
  reaction: Reaction = 'shake';
  private again = false; // to już druga próba z rzędu
  /** Ile trwa otrzepywanie; kaczka z ruchomymi skrzydłami macha dłużej (ustawia widok kaczki). */
  shakeTime = SHAKE_TIME;
  /** Płynne schodzenie innym z drogi (liczy stado) i delikatny skręt omijający. */
  readonly drift = { x: 0, z: 0 };
  steer = 0;
  private passing = 0;
  private safeSpeed = DASH;
  private glide = { x: 0, z: 0 };
  eaten = 0;
  /** -1..1: faza przeczesywania na boki. */
  sweep = 0;
  /** Gdzie przed sobą jest teraz dziób przy zbieraniu (widok wyciąga i cofa szyję). */
  reach = BILL_REACH;
  /** I ile w bok (w lewo dodatnio). */
  side = 0;
  private morsel: Grain | null = null;
  private won = false; // czy z tego kęsa coś jej przypadło
  private choose = 0; // za ile sekund następny płatek
  private peck = 0; // 0..1: faza kłapnięcia
  /** 0..1: jak szeroko dziób jest otwarty przy zbieraniu. */
  gape = 0;
  /** Gdzie widok naprawdę ma czubek dzioba i czy dotyka nim wody; bez widoku (testy) liczy się z szyi. */
  bill: { x: number; z: number; wet: boolean } | null = null;
  /** 0..1: na ile głowa jest opuszczona do kęsa. */
  dab = 0;
  /** Ile razy może jeszcze dziobnąć w karmę na cudzym grzbiecie; 0 = nie ma na nią ochoty. */
  treat = 0;
  /** Kaczka, przy której grzbiecie stoi z wyciągniętą szyją, i dokąd sięga wtedy jej własny przód. */
  beside: Carrier | null = null;
  front = BODY.ends;
  /** Punkt w świecie, w który celuje czubek dzioba przy cudzym grzbiecie, i na ile głowa już tam jest (0..1). */
  jab: Spot | null = null;
  poise = 0;
  /** Czy sięga dziobem położonym płasko, z głową przekręconą na bok. */
  flat = false;
  private readonly aimed: Spot = { x: 0, y: 0, z: 0 };
  private poiseFrom = 0;
  private struck = false;
  private chases = 0;
  private close = 0; // s przy samym płatku
  private still = 1; // s do odpłynięcia, gdy wyjadają jej z grzbietu
  private stir = 1;
  private hungry = 0; // s od ostatniego kęsa przy zbieraniu
  noticeTime = 0.15;
  /** Usposobienie (character.ts); nadaje je stado. */
  character: Character = CHARACTERS[1]!;
  /** Ziarno przydzielone przez stado; samotna kaczka bierze najbliższe. */
  claim: Grain | null = null;
  /** Ustawiane przez stado: ta kaczka tylko się przygląda. */
  watching = false;
  /** Ustawiane przez stado: inna podpływa po karmę z jej grzbietu albo ją wyjada. */
  served = false;
  /** Ustawiane przez stado: jak daleko jest najbliższa inna kaczka (m, od środka do środka). */
  room = Infinity;
  /** Ustawiane przez ciekawość: dokąd podpłynąć i na co patrzeć. */
  interest: { spot: Point; look: Point; speed: number } | null = null;
  private wander: Point;
  private readonly route = new Route(); // droga dookoła kamieni i gałęzi
  private food: Grain | null = null;
  private dashFor = 0; // s do końca zrywu
  private untilDash: number;
  private loaf = 0; // s dryfowania
  private pace = STROLL; // m/s: bieżąca prędkość spokojnego pływania
  private wantedPace = STROLL;
  private samePace = 0; // s do następnego losowania
  /** Zajęta ruchem w miejscu, np. czyszczeniem piór (ustawia widok kaczki): nie zrywa się wtedy do pływania. */
  busy = false;
  private patience: number | null = null; // s do otrzepania; null = nic jej nie uwiera
  private rested = 0; // s do chwili, gdy może otrzepać się znowu
  private escalate = 0; // s po nieudanym lekkim otrząśnięciu, zanim wstanie i zamacha skrzydłami
  private peckWait = 0; // krótka przerwa po przerwanym dziobnięciu, żeby głowa nie drgała
  private readonly random: () => number;

  constructor(start: Point = { x: -0.8, z: -0.7 }, random: () => number = Math.random) {
    this.position = { ...start };
    this.was = { ...start };
    this.wander = { ...start };
    this.random = random;
    this.untilDash = 5 + random() * 20;
  }

  /** Czy właśnie płynie zrywem. */
  get dashing(): boolean {
    return this.dashFor > 0;
  }

  private between({ from, to }: { from: number; to: number }): number {
    return from + (to - from) * this.random();
  }

  /** Nie robi nic, od czego nie mogłaby się oderwać. */
  get idle(): boolean {
    return (this.state === 'swim' || this.state === 'curious' || this.state === 'happy') && this.flapping <= 0 && this.tipping <= 0;
  }

  /** Nachodzi ją ochota na płatek z cudzego grzbietu: rusza od razu. */
  tempt(grain: Grain, pecks: number): void {
    this.treat = pecks;
    this.claim = this.food = grain;
    this.chases = 0;
    this.flat = this.random() < FLAT_CHANCE;
    this.set('approach');
  }

  /** Miejsce w stawie do `far` (0..1) od środka; w spokojnym pływaniu woli łagodne łuki zamiast nagłych nawrotów. */
  private somewhere(far: number, gentle = false): Point {
    let best: Point | null = null;
    let least = Infinity;
    const tries = gentle ? 3 : 1;
    for (let i = 0; i < tries; i++) {
      const a = this.random() * Math.PI * 2;
      const r = Math.sqrt(this.random()) * far;
      const spot = swimmable({ x: POND.cx + Math.cos(a) * POND.rx * r, z: POND.cz + Math.sin(a) * POND.rz * r });
      if (!gentle) return spot;
      const d = Math.hypot(spot.x - this.position.x, spot.z - this.position.z);
      if (d < 0.6 && best) continue;
      const wanted = Math.atan2(spot.x - this.position.x, spot.z - this.position.z);
      const turn = Math.abs(Math.atan2(Math.sin(wanted - this.heading), Math.cos(wanted - this.heading)));
      if (turn < least) [best, least] = [spot, turn];
    }
    return best!;
  }

  /** Prędkość błądzi po zakresie usposobienia: najczęściej w okolicy środka, czasem przy krańcach. */
  private vary(dt: number): void {
    if ((this.samePace -= dt) <= 0) {
      this.samePace = this.between(NEW_PACE);
      const { from, to } = this.character.speeds;
      this.wantedPace = from + ((to - from) * (this.random() + this.random())) / 2;
    }
    this.pace += (this.wantedPace - this.pace) * Math.min(1, dt * PACE_EASE);
  }

  /** Co jakiś czas zrywa się i płynie szybko w dalsze miejsce. */
  private dash(dt: number): void {
    this.dashFor = Math.max(0, this.dashFor - dt);
    if (this.busy || (this.untilDash -= dt * this.character.dash) > 0) return;
    this.untilDash = this.between(DASH_EVERY);
    for (let i = 0; i < 6; i++) {
      const spot = this.somewhere(0.8);
      if (Math.hypot(spot.x - this.position.x, spot.z - this.position.z) < DASH_ROOM) continue;
      this.wander = spot;
      this.dashFor = this.between(DASH_FOR);
      this.loaf = 0;
      return;
    }
  }

  /** Czy jest karma dla niej; po płatki z cudzego grzbietu rusza tylko ta, której przydzieliło je stado. */
  private wants(food: Food): boolean {
    return food.loose || (!this.watching && food.hasFor(this));
  }

  private set(state: DuckState): void {
    if (state === 'shake') this.treat = 0;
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
    for (const axis of ['x', 'z'] as const) {
      if (dt > 0) this.moved[axis] += ((this.position[axis] - this.was[axis]) / dt - this.moved[axis]) * Math.min(1, dt * 25);
      this.was[axis] = this.position[axis];
    }
    this.wantedSpin = 0;
    this.dab = 0;
    this.jab = null;
    if (this.food && !this.food.alive) this.food = null;

    this.flapping = Math.max(0, this.flapping - dt);
    this.peckWait = Math.max(0, this.peckWait - dt);
    this.adrift = Math.max(0, this.adrift - dt);
    const free = this.flapping === 0 && this.escalate <= 0 && this.adrift === 0;
    if (free && this.state === 'swim' && this.interest) this.set('curious');
    else if (this.state === 'curious' && !this.interest) this.set('swim');
    if (free && (this.state === 'swim' || this.state === 'curious') && this.wants(food)) this.set('notice');
    this.feel(dt, food);

    switch (this.state) {
      case 'swim': {
        this.resting -= dt;
        if ((this.tipping -= dt) > 0 || this.resting > 0 || this.adrift > 0 || (this.escalate > 0 && this.room > SHRUG_ROOM)) { this.cruise = 0; break; }
        // Pozwala wyjeść karmę ze swojego grzbietu: stoi.
        if (this.served) {
          if ((this.still -= dt) > 0) { this.cruise = 0; break; }
          if (this.still < -this.stir) {
            this.still = this.between(STILL);
            this.stir = this.between(STIR);
          }
          this.loaf = 0;
        }
        this.dash(dt);
        this.vary(dt);
        if ((this.loaf -= dt) > 0) { this.cruise = 0; break; }
        let way = this.route.towards(this.position, this.wander);
        if (!way || Math.hypot(this.wander.x - this.position.x, this.wander.z - this.position.z) < 0.35) {
          this.wander = this.somewhere(0.65, true);
          this.dashFor = 0;
          if (this.random() < LOAF.chance) { this.loaf = this.between(LOAF) / this.character.stroll; this.cruise = 0; break; }
          way = this.route.towards(this.position, this.wander) ?? this.wander;
        }
        // Z dalekiej wody wraca żwawiej, żeby nie zniknęła na długo.
        const away = Math.hypot((this.position.x - POND.cx) / POND.rx, (this.position.z - POND.cz) / POND.rz);
        // Przy omijaniu skręca żwawiej; prędkość spada łagodnie w ostrym skręcie zamiast skokiem.
        const face = this.aimTurn(way, way !== this.wander || this.dashing ? 2.8 : 1.15 * this.character.stroll);
        const top = this.dashing ? STROLL + (DASH - STROLL) * face : Math.min(HURRY, this.pace + Math.max(0, away - 1) * 0.4) * (0.45 + 0.55 * face);
        this.cruise = top;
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
        this.cruise = Math.max(0.1, this.speed * 0.96);
        this.food = this.nearest(food);
        if (!this.food) { this.set('swim'); break; }
        this.turnTowards(this.food.target, 5.5);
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
        if (this.food.perch) { this.alongside(food, this.food, dt); break; }
        this.treat = 0; // płatek spadł do wody
        const reach = waiting ? WATCH_DISTANCE : BILL_REACH;
        const way = distance <= reach ? t : this.route.towards(this.position, t, reach * 0.8);
        // Bliżej się nie da (karma za przeszkodą): stoi i patrzy.
        if (!way) { this.cruise = 0; this.turnTowards(t, 5); break; }
        const face = this.aimTurn(way, 4.5);
        const aligned = face > 0.72;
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
        // Kaczka nie krąży wokół bliskiego ziarna: w ostrym skręcie zwalnia płynnie, a prostując się przyspiesza.
        const left = way === t ? distance - reach * 0.8 : distance;
        const cap = (distance > 0.6 ? STROLL : 0) + (DASH - (distance > 0.6 ? STROLL : 0)) * face;
        this.cruise = left > 0 ? Math.min(cap, 0.15 + left * (left > 1 ? 0.7 : 0.55 + 0.15 / Math.max(left, 0.4))) : 0;
        break;
      }
      case 'eat': {
        this.cruise = 0;
        const t = this.stateTime;
        if (t <= dt) this.won = false;
        this.dab = smooth(t / EAT.touch) * (1 - smooth((t - EAT.rise) / (EAT.up - EAT.rise)));
        if (this.food) this.aim(food, this.food, dt);
        if (t < EAT.bite) break;
        if (this.food) {
          // Zjada całą kępkę w zasięgu dzioba.
          const { x, z } = this.food.target;
          let bite = 0;
          for (let i = food.pellets.length - 1; i >= 0 && bite < BITE; i--) {
            const p = food.pellets[i]!;
            if (!p.landed || Math.hypot(p.target.x - x, p.target.z - z) >= 0.22) continue;
            food.remove(p);
            bite++;
          }
          this.eaten += bite;
          this.food = null;
          this.won = bite > 0;
        }
        // Obok leżą następne: głowa zostaje przy wodzie i zbiera dalej, zamiast pochylać się do każdego osobno.
        // Tak samo, gdy kępkę sprzed dzioba porwała inna.
        if (t < EAT.rise && this.within(food, NEXT_BITE)) { this.startSkim(); break; }
        // Przełyka spokojnie dopiero, gdy nic już nie czeka.
        if (t >= (this.wants(food) ? EAT.up : EAT.end)) this.set(this.wants(food) ? 'notice' : this.won ? 'happy' : 'swim');
        break;
      }
      case 'peck': {
        this.peckBack(food, dt);
        break;
      }
      case 'retreat': {
        // Płatek uciekł: cofa się i daje spokój.
        this.cruise = -BACK_SPEED * 1.5;
        if (this.stateTime < RETREAT) break;
        this.treat = 0;
        this.claim = null;
        this.set('swim');
        break;
      }
      case 'skim': {
        this.skim(dt, food);
        break;
      }
      case 'happy': {
        this.cruise = 0;
        if (this.wants(food)) this.set('notice');
        else if (this.stateTime >= HAPPY_TIME) this.set('swim');
        break;
      }
      case 'shake': {
        this.cruise = 0;
        this.tipping = Math.max(0, this.tipping - dt);
        if (this.stateTime < this.shakeTime) break;
        const left = food.countOn(this);
        if (!this.vigorous && !this.again && left >= STILL_ITCHY) {
          // Nie pomogło: chwila przerwy i macha skrzydłami, a w tłoku próbuje czegoś innego.
          this.escalate = 0.35;
          this.rested = 0;
          this.patience = null;
          this.set('swim');
          break;
        }
        this.escalate = 0;
        this.vigorous = false;
        this.again = false;
        this.rested = SHAKE_REST;
        this.patience = null;
        this.set(food.hasFor(this) && this.adrift === 0 ? 'notice' : 'swim');
        break;
      }
    }
    if (!this.jab) this.poise = Math.max(0, this.poise - dt * 4);
    this.lean(dt);
    // Delikatny skręt omijający inne kaczki, żeby zakręcała wokół nich zamiast ślizgać się bokiem.
    const moving = this.adrift === 0 && (this.state === 'swim' || this.state === 'approach' || this.state === 'curious' || this.state === 'notice');
    const steering = moving ? this.steer + this.passing : 0;
    // Przy małej prędkości wystarczy spokojny obrót na wodzie.
    const turnRate = moving && !this.beside ? 0.85 + (MAX_TURN - 0.85) * smooth(Math.abs(this.speed) / 0.34) : MAX_TURN;
    const goalSpin = Math.max(-turnRate, Math.min(turnRate, this.wantedSpin + steering));
    const change = (goalSpin - this.spin) * (1 - Math.exp(-TURN_EASE * dt));
    const limit = (moving ? 4.2 : 8) * dt;
    this.spin += Math.max(-limit, Math.min(limit, change));
    this.steer = 0;
    this.passing = 0;
    this.heading += this.spin * dt;
    // Nawet przy dużym skręcie kaczka zatacza mały łuk. Może nadal
    // zatrzymać się do jedzenia, odpocząć albo cofnąć się po płatek.
    const arc = moving && !this.beside ? 0.16 * smooth(Math.abs(goalSpin) / 0.95) : 0;
    const targetSpeed = Math.min(this.safeSpeed, this.cruise < 0 ? this.cruise : Math.max(arc, this.cruise));
    this.safeSpeed = DASH;
    const delta = targetSpeed - this.speed;
    this.speed += Math.max(-BRAKING * dt, Math.min(ACCELERATION * dt, delta * (1 - Math.exp(-9 * dt))));
    // Także w miejscu: obracając się, kaczka nie wsuwa dzioba ani ogona w gałąź.
    const follow = 1 - Math.exp(-dt / (moving && !this.beside ? 0.16 : 0.045));
    this.glide.x += (Math.sin(this.heading) * this.speed - this.glide.x) * follow;
    this.glide.z += (Math.cos(this.heading) * this.speed - this.glide.z) * follow;
    this.position = swimmable({ x: this.position.x + this.glide.x * dt, z: this.position.z + this.glide.z * dt }, this.heading);
  }

  /** Gdy na grzbiecie zbierze się więcej karmy, najpierw się otrząsa; gdy to nie pomaga, wstaje lekko i macha skrzydłami. */
  private feel(dt: number, food: Food): void {
    this.rested -= dt;
    if (this.state === 'shake') return;
    const load = food.countOn(this);
    if (this.escalate > 0) {
      if (load < STILL_ITCHY) { this.escalate = 0; this.again = false; return; }
      this.escalate = Math.max(0, this.escalate - dt);
      if (!this.escalate && this.state !== 'eat' && this.state !== 'peck' && this.tipping <= 0) {
        this.again = true;
        this.react(this.room > SHRUG_ROOM ? 'flap' : this.quiet());
      }
      return;
    }
    // Reaguje od razu, gdy karma na niej wyląduje: tylko ułamek sekundy, i nie w pół kęsa.
    if (load < ITCH) this.patience = null;
    else if (this.patience === null) this.patience = 0.15 + this.random() * 0.3;
    else {
      this.patience = Math.max(0, this.patience - dt);
      if (!this.patience && this.rested <= 0 && this.state !== 'eat' && this.state !== 'peck' && this.tipping <= 0) {
        this.react(this.room > SHRUG_ROOM && this.random() < flapChance(load) ? 'flap' : this.quiet());
      }
    }
  }

  /** Reakcja bez skrzydeł, losowana: najczęściej otrząśnięcie, czasem skubanie piór albo zanurzenie. */
  private quiet(): Reaction {
    const roll = this.random();
    if (roll < 0.6) return 'shake';
    const ahead = { x: this.position.x + Math.sin(this.heading) * 0.45, z: this.position.z + Math.cos(this.heading) * 0.45 };
    return roll >= 0.8 && canDive(this.position) && canDive(ahead) ? 'dive' : 'preen';
  }

  private react(reaction: Reaction): void {
    this.reaction = reaction;
    this.vigorous = reaction === 'flap';
    this.set('shake');
  }

  /** Jak szybko płynie płatek razem z kaczką, na której leży (m/s). */
  private carriedBy({ target, perch }: Grain): Point {
    const { position, moved, spin } = perch!.on;
    return {
      x: moved.x + (target.z - position.z) * spin,
      z: moved.z - (target.x - position.x) * spin,
    };
  }

  /** Płatek na tym grzbiecie, w który może dziobnąć od razu: będzie w zasięgu także wtedy, gdy dziób tam dotrze. */
  private pickable(food: Food, on: Carrier, flat: boolean): Grain | null {
    if (this.peckWait > 0) return null;
    const { near, far } = PECK_REACH[flat ? 'flat' : 'above'];
    const time = PECK.strike * (flat ? FLAT_PACE : 1);
    const glide = this.speed > 0 ? (this.speed ** 2 / (2 * BRAKING)) * 0.4 : 0;
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    let best: Grain | null = null;
    let least = Infinity;
    for (const p of food.pellets) {
      if (p.perch?.on !== on) continue;
      const flow = this.carriedBy(p);
      const dx = p.target.x + flow.x * time - this.position.x;
      const dz = p.target.z + flow.z * time - this.position.z;
      const dist = Math.hypot(dx, dz);
      const along = dx * fx + dz * fz;
      const aside = Math.abs(dx * fz - dz * fx);
      // Zanim dziobnie, podpłynie jeszcze kawałek, ale na to nie liczy: tamta może ją zatrzymać.
      if (along - glide < near || dist > far || aside > PECK_ASIDE) continue;
      const effort = Math.abs(along - (near + far) / 2) + aside;
      if (effort < least) [best, least] = [p, effort];
    }
    return best;
  }

  /**
   * Podpływa do boku kaczki, na której leży karma, z głową już pochyloną, i dziobie, gdy tylko dosięgnie.
   * Za odpływającą przyspiesza, a gdy tamta napiera, cofa się.
   */
  private alongside(food: Food, grain: Grain, dt: number): void {
    const on = grain.perch!.on;
    this.beside = on;
    const hull = gapBetween(this, on, this.front, BODY.ends).gap;
    const ready = this.pickable(food, on, this.flat);
    if (ready) { this.strike(ready); return; }
    // Za uciekającym, gdy utknęła przy kadłubie albo po krótkiej chwili sięga tak, jak się da.
    if (this.chases || this.close > EITHER_AFTER || (this.front <= NOSE + 0.001 && hull < 0.03 && Math.abs(this.speed) < 0.06)) {
      const other = this.pickable(food, on, !this.flat);
      if (other) { this.flat = !this.flat; this.strike(other); return; }
    }
    const { near, far } = PECK_REACH[this.flat ? 'flat' : 'above'];
    if (this.stateTime > REACH_FOR || this.close > 2.4) { this.set('retreat'); return; }
    const { target } = grain;
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    const dx = target.x - this.position.x, dz = target.z - this.position.z;
    const distance = Math.hypot(dx, dz);
    this.close = distance < far + 0.06 ? this.close + dt : 0;
    this.poise += Math.max(-3 * dt, Math.min(3 * dt, POISED * smooth((1.1 - distance) / 0.4) - this.poise));
    this.jab = Object.assign(this.aimed, grain.from);

    const flow = this.carriedBy(grain);
    const away = flow.x * fx + flow.z * fz; // dodatnie: płatek odpływa
    const middle = (near + far) / 2;
    if (distance < PECK_REACH.flat.far + 0.05 && (hull >= 0.035 || distance <= PECK_REACH.flat.far)) {
      // Już przy nim: obraca się do niego i płynnie poprawia odległość, bez napierania na kadłub tamtej.
      const aligned = this.turnTowards(target, 5);
      let want = away + (distance - middle) * 1.8;
      if (aligned && hull < 0.035 && want > away) want = Math.max(0, away);
      if (!aligned && hull < 0.05) want = Math.min(0, want);
      this.cruise = Math.max(-BACK_SPEED * 1.5, Math.min(DASH, want));
      return;
    }
    const ax = Math.sin(on.heading), az = Math.cos(on.heading);
    const along = Math.max(-0.25, Math.min(0.15, (target.x - on.position.x) * ax + (target.z - on.position.z) * az));
    const side = (this.position.x - on.position.x) * az - (this.position.z - on.position.z) * ax < 0 ? -1 : 1;
    const out = Math.max(FLANK, side * ((target.x - on.position.x) * az - (target.z - on.position.z) * ax) + middle) * side;
    const spot = { x: on.position.x + ax * along + az * out, z: on.position.z + az * along - ax * out };
    const left = Math.hypot(spot.x - this.position.x, spot.z - this.position.z);
    const aligned = this.turnTowards(left < 0.2 ? target : this.route.towards(this.position, spot) ?? target, 5);
    this.cruise = aligned ? Math.min(DASH, Math.max(0, away) + 0.08 + left * 1.5) : 0.05;
  }

  /** Obiera płatek za cel i dziobie: tam, gdzie płatek ma być za chwilę; ruch tamtej ocenia raz lepiej, raz gorzej. */
  private strike(grain: Grain): void {
    this.claim = this.food = grain;
    const flow = this.carriedBy(grain);
    const guess = PECK.strike * (this.flat ? FLAT_PACE : 1) * (0.6 + 0.5 * this.random());
    this.aimed.x = grain.target.x + flow.x * guess;
    this.aimed.y = grain.from.y;
    this.aimed.z = grain.target.z + flow.z * guess;
    this.poiseFrom = this.poise;
    this.struck = this.won = false;
    this.jab = this.aimed;
    this.set('peck');
  }

  private peckBack(food: Food, dt: number): void {
    const t = this.stateTime / (this.flat ? FLAT_PACE : 1);
    const on = this.beside!;
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    this.jab = this.aimed;
    // Dotrzymuje tamtej kroku.
    this.cruise = Math.max(0, Math.min(DASH, on.speed * (Math.sin(on.heading) * fx + Math.cos(on.heading) * fz)));
    if (!this.struck) {
      const grain = this.food;
      if (t < PECK.strike * 0.6) {
        const flow = grain?.perch ? this.carriedBy(grain) : null;
        const left = (PECK.strike - t) * (this.flat ? FLAT_PACE : 1);
        if (!grain || !flow || Math.hypot(grain.target.x + flow.x * left - this.aimed.x, grain.target.z + flow.z * left - this.aimed.z) > STRAY) {
          this.escaped();
          return;
        }
      }
      const u = Math.min(1, t / PECK.strike);
      this.poise = this.poiseFrom + (1 - this.poiseFrom) * u * u * (2 - u);
      this.gape = u < 0.8 ? smooth(u / 0.6) : (1 - u) / 0.2;
      if (t < PECK.strike) return;
      // Kłapnięcie: łapie tylko to, co jest dokładnie pod czubkiem dzioba.
      this.struck = true;
      this.gape = 0;
      this.treat--;
      // Dalej niż sięga szyja dziób nie dojdzie.
      const dx = this.aimed.x - this.position.x;
      const dz = this.aimed.z - this.position.z;
      const reached = Math.hypot(dx, dz) <= PECK_REACH[this.flat ? 'flat' : 'above'].far + 0.005
        && Math.abs(dx * fz - dz * fx) <= PECK_ASIDE + 0.04;
      for (let i = food.pellets.length - 1, taken = 0; reached && i >= 0 && taken < PINCH; i--) {
        const p = food.pellets[i]!;
        if (p.perch?.on !== on || Math.hypot(p.target.x - this.aimed.x, p.target.z - this.aimed.z) > CATCH) continue;
        food.remove(p);
        this.eaten++;
        this.won = true;
        taken++;
      }
      return;
    }
    const up = smooth((t - PECK.strike - PECK.hold) / (PECK.end - PECK.strike - PECK.hold));
    this.poise = 1 - up * (1 - (this.treat > 0 || !this.won ? POISED : 0));
    if (t < PECK.end) return;
    if (!this.won) { this.escaped(); return; }
    this.chases = 0;
    let next: Grain | null = null;
    let nearest = Infinity;
    if (this.treat > 0) for (const p of food.pellets) {
      const d = Math.hypot(p.target.x - this.position.x, p.target.z - this.position.z);
      if (p.perch?.on === on && d < nearest && food.open(p, this)) [next, nearest] = [p, d];
    }
    this.claim = this.food = next;
    if (!next) this.treat = 0;
    this.flat = this.random() < FLAT_CHANCE;
    this.set(next ? 'approach' : 'happy');
  }

  /** Płatek ucieka albo dziób trafił obok: rusza za nim i sięga jeszcze raz albo cofa się i rezygnuje. */
  private escaped(): void {
    const keen = this.food?.perch && this.chases < CHASES && this.random() < 0.7 + 0.3 * this.character.vigor;
    if (keen) {
      this.chases++;
      this.peckWait = 0.2;
      this.treat = Math.max(1, this.treat);
      this.set('approach');
    } else this.set('retreat');
  }

  /** Nad cudzym grzbietem jest jej szyja, a nie pierś, więc może stanąć bliżej; potem odsuwa się łagodnie. */
  private lean(dt: number): void {
    const near = this.treat > 0 || this.state === 'peck';
    this.front = near ? Math.max(NOSE, this.front - dt * 0.4) : Math.min(BODY.ends, this.front + dt * 0.12);
    if (!near && this.front === BODY.ends) this.beside = null;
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
    if (along < NECK.near) this.cruise = -BACK_SPEED;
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
    const face = this.aimTurn(morsel.target, 2.2);
    // W zasięgu szyi stoi i pracuje szyją; płynie dopiero po to, czego nie dosięga.
    this.cruise = along < NECK.near ? -BACK_SPEED : along > NECK.far ? 0.03 + (SKIM_SPEED - 0.03) * face : 0.02;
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

  /** Zwolnij przed spotkaniem i omiń drugą kaczkę łukiem. Przy spotkaniu
   * na wprost obie wybierają tę samą stronę względem własnego dzioba. */
  passBy(other: DuckBrain, gap: number, x: number, z: number): void {
    if (this.beside === other || other.beside === this) return;
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    const into = fx * x + fz * z;
    if (into <= 0.1) return;
    const away = other.speed * (Math.sin(other.heading) * x + Math.cos(other.heading) * z);
    const closing = this.speed * into - away;
    const room = Math.max(0, gap - 0.025);
    const safe = Math.max(0.06, (room * 1.65 + Math.max(0, away)) / into);
    this.safeSpeed = Math.min(this.safeSpeed, safe);
    const risk = smooth(1 - room / (0.25 + 0.9 * Math.max(0, closing)));
    const side = (other.position.x - this.position.x) * fz - (other.position.z - this.position.z) * fx;
    const direction = Math.abs(side) < 0.07 ? (Math.abs(this.spin) > 0.2 ? Math.sign(this.spin) : 1) : -Math.sign(side);
    this.passing += direction * risk * into * (this.claim ? 0.85 : 1.55);
  }

  /** Skręca w stronę celu i zwraca 0..1: jak dokładnie jest już na niego ustawiona. */
  private aimTurn(target: Point, rate: number): number {
    const wanted = Math.atan2(target.x - this.position.x, target.z - this.position.z);
    const diff = Math.atan2(Math.sin(wanted - this.heading), Math.cos(wanted - this.heading));
    // Przy zawracaniu drobny ruch celu za ogonem nie odwraca rozpoczętego skrętu.
    const angle = Math.abs(diff) > 2.8 && this.spin * diff < 0 && Math.abs(this.spin) > 0.25
      ? diff - Math.sign(diff) * 2 * Math.PI : diff;
    this.wantedSpin = Math.max(-MAX_TURN, Math.min(MAX_TURN, angle * Math.min(rate, TURN_EASE / 2)));
    return smooth((1.35 - Math.abs(diff)) / 1.0);
  }

  private turnTowards(target: Point, rate: number): boolean {
    return this.aimTurn(target, rate) > 0.72;
  }
}
