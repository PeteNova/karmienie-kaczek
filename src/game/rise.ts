// Podrywanie się z machaniem skrzydłami: za każdym razem trochę inne. Każde uderzenie jest szybsze i szersze od
// poprzedniego, a unoszą dopiero te powyżej progu szybkości, więc po dwóch lub trzech kaczka zostaje na wodzie,
// a po sześciu wznosi się najwyżej (każda odmiana jest osobną animacją modelu: Duck Rig, tools/wstawanie.py). Tempo dochodzi w grze.

/** Liczba uderzeń -> jak często się trafia. */
const ODDS = [[2, 1], [3, 2], [4, 3], [5, 3], [6, 2]] as const;
export type Beats = (typeof ODDS)[number][0];
export const BEATS: readonly Beats[] = ODDS.map(([beats]) => beats);

/**
 * Ile trwa siad (s klipu): im wyżej się wzniosła, tym dłużej opada na półotwartych skrzydłach.
 * Te same liczby ma model (`SITS` w Duck Rig, tools/wstawanie.py).
 */
export const SITS: Record<Beats, number> = { 2: 0.42, 3: 0.42, 4: 0.7, 5: 0.82, 6: 0.9 };
/** O tyle dłużej niż po najkrótszym siadzie składa skrzydła i trwa reszta klipu (`LONGER` w modelu). */
export const longer = (beats: Beats): number => 1.25 * (SITS[beats] - SITS[2]);

/** Jak daleko w tył (m) odpychają ją skrzydła: słabe zamachy prawie wcale, sześć mocnych wyraźnie. */
const PUSHED: Record<Beats, number> = { 2: 0.004, 3: 0.007, 4: 0.05, 5: 0.07, 6: 0.09 };

/** Jak często zaczyna i rezygnuje. Cofa się tą samą drogą, więc przerwana po zamachu machnie jeszcze raz, słabiej, i dopiero składa skrzydła. */
const QUITS = 0.2;
const QUIT_AT = [{ from: 0.22, to: 0.5 }, { from: 0.66, to: 0.76 }]; // s klipu: przy rozkładaniu skrzydeł albo po pierwszym zamachu

/** Kolejne zamachy do przodu: początek i czas (s klipu) oraz zasięg; jak `PACE` i `SWEEP` w Duck Rig, tools/wstawanie.py. */
const STROKES = [[0.17, 0.3, 0.55], [0.71, 0.25, 0.7], [1.16, 0.175, 0.95], [1.49, 0.115, 1.15], [1.725, 0.085, 1.25], [1.91, 0.07, 1.3]] as const;
const GLIDE = 0.15; // s: tak szybko powietrze i woda wytracają pęd nadany przez zamach
const STEP = 1 / 240;

/** Droga w tył w czasie klipu (0..1), osobno dla każdej liczby uderzeń. */
const TRAVEL = new Map(BEATS.map((beats) => {
  const path = [0];
  let speed = 0;
  for (let t = 0; t < 4; t += STEP) {
    for (const [start, time, reach] of STROKES.slice(0, beats)) {
      const at = (t - start) / time;
      // Powietrze odpycha z siłą rosnącą z kwadratem prędkości skrzydła, najmocniej w połowie zamachu.
      if (at > 0 && at < 1) speed += ((Math.min(reach, 1) + reach) / time) ** 2 * Math.sin(Math.PI * at) ** 2 * STEP;
    }
    speed -= (speed * STEP) / GLIDE;
    path.push(path[path.length - 1]! + speed * STEP);
  }
  const far = path[path.length - 1]!;
  return [beats, path.map((x) => x / far)] as const;
}));

/** Jaką część drogi w tył ma już za sobą w chwili `time` klipu: przy każdym zamachu zryw, między nimi zwalnia. */
export function travelled(beats: Beats, time: number): number {
  return along(TRAVEL.get(beats)!, time);
}

function along(path: readonly number[], time: number): number {
  const at = Math.min(Math.max(time, 0) / STEP, path.length - 1);
  const low = Math.floor(at);
  return path[low]! + ((path[low + 1] ?? path[low]!) - path[low]!) * (at - low);
}

/** Tułów na sprężynie: ile razy na sekundę by się kołysał i jak szybko cichnie (1 = bez odbicia). */
const SPRING = { rate: 3.6, damp: 0.32 };

/** Odrzut tułowia w czasie klipu: największy przy sześciu uderzeniach = 1, poniżej zera odbija w drugą stronę. */
const RECOIL = (() => {
  const paths = BEATS.map((beats) => {
    const w = 2 * Math.PI * SPRING.rate;
    const path = [0];
    let x = 0, v = 0;
    for (let t = 0; t < 4; t += STEP) {
      let force = 0;
      for (const [start, time, reach] of STROKES.slice(0, beats)) {
        const at = (t - start) / time;
        // Tułów czuje też bezwładność skrzydeł, nie samo powietrze, więc słabsze zamachy również nim ruszają.
        if (at > 0 && at < 1) force += ((Math.min(reach, 1) + reach) / time) ** 1.5 * Math.sin(Math.PI * at) ** 2;
      }
      v += (force - w * w * x - 2 * SPRING.damp * w * v) * STEP;
      x += v * STEP;
      path.push(x);
    }
    return [beats, path] as const;
  });
  const most = Math.max(...paths.flatMap(([, path]) => path));
  return new Map(paths.map(([beats, path]) => [beats, path.map((x) => x / most)] as const));
})();

/** Jak mocno (do 1) zamach odrzuca tułów w chwili `time` klipu; po zamachu sprężyście wraca i odbija. */
export function recoil(beats: Beats, time: number): number {
  return along(RECOIL.get(beats)!, time);
}

export interface Rise {
  beats: Beats;
  /** Szybkość odtwarzania; 1 = jak w modelu. */
  tempo: number;
  /** O ile wyżej (szybsze tempo) lub niżej (wolniejsze) niż zwykle jest w najwyższym punkcie (m). */
  extra: number;
  /** O tyle dalej siada, niż się poderwała (m): w tył i w bok, tym dalej, im mocniej machała, i za każdym razem inaczej. */
  back: number;
  side: number;
  /** Kiedy (s klipu) się rozmyśla: przerywa i składa skrzydła z powrotem; null = macha do końca. */
  quits: number | null;
}

/** Losuje następne podrywanie się; nigdy dwa razy z rzędu z tą samą liczbą uderzeń. `vigor` powyżej 0 to częściej wiele uderzeń, poniżej mało. */
export function nextRise(last: Beats | null, random: () => number = Math.random, vigor = 0): Rise {
  const open = ODDS.filter(([beats]) => beats !== last).map(([beats, odds]) => [beats, odds * Math.exp(vigor * (beats - 4))] as const);
  let at = random() * open.reduce((sum, [, odds]) => sum + odds, 0);
  const [beats] = open.find(([, odds]) => (at -= odds) < 0) ?? open[open.length - 1]!;
  const tempo = 0.92 + random() * 0.16;
  const back = PUSHED[beats] * tempo ** 2 * (0.75 + 0.5 * random());
  return { beats, tempo, extra: beats < 4 ? 0 : (tempo - 1) * 0.15, back, side: back * 0.45 * (2 * random() - 1),
    quits: random() < QUITS ? moment(random) : null };
}

function moment(random: () => number): number {
  const { from, to } = QUIT_AT[Math.floor(random() * QUIT_AT.length)]!;
  return from + (to - from) * random();
}
