// Jak liść opada: pięć torów, każdy z losowymi szczegółami. Miejsce i chwila dotknięcia wody są znane od początku,
// więc każdy tor kończy się dokładnie tam, gdzie liść ma upaść.
// Pochylenie to dwa kąty: `leanX` opuszcza brzeg +x, `leanZ` brzeg +z.

/** Tor -> jak często się trafia. */
const ODDS = [
  ['sway', 32], // kołysze się na boki jak wahadło
  ['glide', 22], // długie ślizgi tam i z powrotem, na końcu lekko się podrywa
  ['spiral', 18], // schodzi po spirali, pochylony do środka
  ['tumble', 16], // koziołkuje i szybko znosi go w bok
  ['spin', 12], // kręci się w miejscu jak śmigiełko
] as const;
export type Track = (typeof ODDS)[number][0];
export const TRACKS: readonly Track[] = ODDS.map(([track]) => track);

export interface LeafPath {
  track: Track;
  /** Wiatr 0..1: opada szybciej i ukosem, szarpany; `blow`: o ile w bok na metr wysokości, ku -x. */
  wind: number;
  blow: number;
  top: number;
  /** Średnie opadanie (m/s) i o jaką część waha się w rytmie ruchu. */
  speed: number;
  surge: number;
  /** Rytm (rad/s), jego początek, zasięg (m) i kierunek na wodzie. */
  beat: number;
  phase: number;
  reach: number;
  way: number;
  /** Największe pochylenie (rad), obrót w poziomie (rad/s) i liczba koziołków. */
  lean: number;
  spin: number;
  flips: number;
  /** Dotknięcie wody: kiedy (s) i jak daleko od środka toru. */
  lands: number;
  end: { x: number; z: number };
}

export interface LeafPose { height: number; x: number; z: number; turn: number; leanX: number; leanZ: number }

const height = (p: LeafPath, age: number) => {
  const wave = (t: number) => Math.sin(2 * (p.beat * t + p.phase));
  // Najszybciej opada w środku wahnięcia, a na jego końcach prawie staje.
  return p.top - p.speed * age - (p.speed * p.surge / (2 * p.beat)) * (wave(age) - wave(0));
};

/** Koziołki wygasają nad wodą, a ostatni kończy się wierzchem do góry. */
const tumbled = (h: number) => (h > 0 ? (h * h) / (h + 0.3) : 0);

/** Położenie względem miejsca upadku, obrót i pochylenie po `age` sekundach. */
export function leafAt(p: LeafPath, age: number): LeafPose {
  const h = height(p, age);
  const calm = Math.min(1, Math.max(0, h / 0.35));
  const lean = p.lean * calm;
  const cos = Math.cos(p.way);
  const sin = Math.sin(p.way);
  const beat = p.beat * age + p.phase;
  const turn = p.spin * age;
  // Z wiatrem leci po skosie, z prawej do lewej, szarpany w górę i w dół stawu.
  const pose = { height: h, x: p.blow * h - p.end.x, z: 0.12 * p.wind * calm * Math.sin(beat * 1.3) - p.end.z, turn, leanX: 0, leanZ: 0 };
  if (p.track === 'spiral') {
    const side = Math.sign(p.spin);
    const wide = p.reach * (0.7 + 0.5 * (h / p.top));
    const at = beat * side;
    pose.x += Math.cos(at) * wide;
    pose.z += Math.sin(at) * wide;
    const bank = lean * (1 + 0.25 * Math.sin(beat * 2.3));
    pose.leanX = -Math.cos(at) * bank;
    pose.leanZ = -Math.sin(at) * bank;
  } else if (p.track === 'tumble') {
    pose.x -= cos * p.reach * h;
    pose.z -= sin * p.reach * h;
    const roll = p.flips * Math.PI * 2 * (tumbled(h) / tumbled(p.top));
    const wobble = lean * Math.sin(beat);
    if (Math.abs(cos) > Math.abs(sin)) { pose.leanX = roll * Math.sign(cos); pose.leanZ = wobble; }
    else { pose.leanZ = roll * Math.sign(sin); pose.leanX = wobble; }
  } else if (p.track === 'spin') {
    // Jeden brzeg jest stale niżej i krąży razem z liściem.
    pose.x += Math.cos(turn) * p.reach;
    pose.z += Math.sin(turn) * p.reach;
    pose.leanX = Math.cos(turn) * lean;
    pose.leanZ = Math.sin(turn) * lean;
  } else {
    // Wahnięcia nie są równe; przedni brzeg opada w locie, a tuż przed zawróceniem się unosi.
    const side = Math.sin(beat) * p.reach * (1 + 0.3 * Math.sin(beat * 0.31 + p.way));
    const drop = Math.cos(beat + 0.55) * lean;
    const wobble = 0.22 * calm * Math.sin(beat * 0.73 + p.way * 3);
    pose.x += cos * side;
    pose.z += sin * side;
    pose.leanX = cos * drop - sin * wobble;
    pose.leanZ = sin * drop + cos * wobble;
  }
  // Wiatr stawia liść na sztorc i nim trzepocze.
  if (p.track !== 'tumble') {
    pose.leanX += p.wind * calm * (0.55 + 0.35 * Math.sin(beat * 2.1));
    pose.leanZ += p.wind * calm * 0.3 * Math.sin(beat * 1.7 + 1);
  }
  return pose;
}

/** Losuje tor z wysokości `top`; `wind` 0 = spokojnie, 1 = środek podmuchu. */
export function leafPath(random: () => number, top: number, wind = 0): LeafPath {
  const between = (a: number, b: number) => a + (b - a) * random();
  // W podmuchu liście głównie koziołkują i wirują, a spokojnych wahnięć prawie nie ma.
  const odds = ODDS.map(([track, usual]) => [track, track === 'tumble' || track === 'spin' ? usual * (1 + 3 * wind) : usual * (1 - 0.75 * wind)] as const);
  let left = random() * odds.reduce((sum, [, part]) => sum + part, 0);
  const track = (odds.find(([, part]) => (left -= part) < 0) ?? ODDS[0])[0];
  const hand = random() < 0.5 ? -1 : 1;
  const shapes: Record<Track, () => Partial<LeafPath>> = {
    sway: () => ({ speed: between(0.32, 0.46), surge: between(0.4, 0.7), beat: between(2.2, 3.4), reach: between(0.1, 0.24), lean: between(0.6, 0.9), spin: between(-0.7, 0.7) }),
    glide: () => ({ speed: between(0.3, 0.4), surge: between(0.9, 1.15), beat: between(1.3, 1.9), reach: between(0.26, 0.48), lean: between(0.5, 0.75), spin: between(-0.35, 0.35) }),
    spiral: () => { const beat = between(1.8, 3.2); return { speed: between(0.34, 0.48), beat, reach: between(0.12, 0.28), lean: between(0.35, 0.65), spin: hand * beat }; },
    tumble: () => ({ speed: between(0.5, 0.7), beat: between(2, 3), reach: between(0.2, 0.55), lean: between(0.1, 0.35), spin: between(-0.3, 0.3), flips: 2 + Math.floor(random() * 4),
      way: Math.floor(random() * 4) * (Math.PI / 2) + between(-0.4, 0.4) }),
    spin: () => ({ speed: between(0.42, 0.58), reach: between(0.02, 0.05), lean: between(0.3, 0.6), spin: hand * between(4.5, 8) }),
  };
  const path: LeafPath = {
    track, top, wind, blow: 0, surge: 0, beat: 1, phase: between(0, Math.PI * 2), way: between(0, Math.PI * 2), flips: 0,
    speed: 0, reach: 0, lean: 0, spin: 0, ...shapes[track](), lands: 0, end: { x: 0, z: 0 },
  };
  if (wind > 0) {
    path.speed = Math.min(1.5, path.speed * (1 + between(1.2, 1.9) * wind));
    path.beat *= 1 + 1.1 * wind;
    path.reach *= 1 - 0.5 * wind;
    path.spin *= 1 + 0.6 * wind;
    path.blow = wind * between(0.9, 1.7);
    if (track === 'tumble') {
      path.flips += Math.round(2 * wind);
      path.way = Math.PI + between(-0.4, 0.4); // koziołkuje z wiatrem
    }
  }
  // Pierwsza chwila na poziomie wody (ślizg może się lekko podrywać, więc krok po kroku).
  let t = 0;
  while (height(path, t) > 0) t += 0.01;
  path.lands = t;
  const { x, z } = leafAt(path, t);
  path.end = { x, z };
  return path;
}

/** Przejście z tafli pod wodę (s) i dalsze opadanie na dno (m/s). */
const DIVE = 1.4;
const SINK = 0.055;

/** Jak bardzo nasiąknięty liść już się zanurzył (0..1) po `t` sekundach tonięcia. */
export const diveAt = (t: number) => {
  const part = Math.min(1, Math.max(0, t / DIVE));
  return part * part * (3 - 2 * part);
};

/**
 * Wysokość tonącego liścia. Zaczyna tam, gdzie pływał (`rise`), łagodnie chowa pod taflę także wygięte brzegi (`tall`),
 * a potem opada równo, aż do `floor`.
 */
export function sinkHeight(t: number, rise: number, tall: number, floor: number): number {
  const way = SINK * (t - 1.6 * (1 - Math.exp(-t / 1.6)));
  return Math.max(floor, rise - (rise + 0.006 + tall) * diveAt(t) - way);
}

/** Wygięcie liścia: wzdłuż x i z, skręcenie i fala na końcu; część liści jest prawie płaska, część mocno zwinięta. */
export function leafCurl(random: () => number, strength = 1): [number, number, number, number] {
  const between = (a: number, b: number) => a + (b - a) * random();
  const strong = random() < 0.5;
  const bend = strength * (strong ? between(0.45, 1) : between(0.05, 0.25));
  // Suche liście zwijają się przeważnie brzegami do góry.
  const up = random() < 0.8 ? 1 : -0.6;
  return [bend * between(0.5, 1) * up, bend * between(-0.3, 0.7), bend * between(-0.7, 0.7), strong ? bend * between(-0.9, 0.9) : 0];
}
