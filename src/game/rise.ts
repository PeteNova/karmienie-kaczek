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
const PUSHED: Record<Beats, number> = { 2: 0.004, 3: 0.007, 4: 0.03, 5: 0.06, 6: 0.09 };

/** Jak często zaczyna i rezygnuje. Cofa się tą samą drogą, więc przerwana po zamachu machnie jeszcze raz, słabiej, i dopiero składa skrzydła. */
const QUITS = 0.2;
const QUIT_AT = [{ from: 0.22, to: 0.5 }, { from: 0.66, to: 0.76 }]; // s klipu: przy rozkładaniu skrzydeł albo po pierwszym zamachu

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
