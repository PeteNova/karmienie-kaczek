// Dziób w rytm nagrania: na każde „kwa” otwiera się szybko, a domyka trochę wolniej. Przebieg powstaje
// z głośności samego nagrania, więc nowe nagranie nie wymaga żadnych ustawień.

/** Odstęp między kolejnymi wartościami przebiegu (s). */
const STEP = 0.01;
const OPEN = 0.03; // s: jak szybko się otwiera
const CLOSE = 0.06; // s: jak szybko się domyka
const TAIL = 0.3; // s po nagraniu: dziób zdąży się zamknąć

/** Jak szeroko (0..1) dziób jest otwarty w kolejnych chwilach nagrania. */
export function opening(samples: Float32Array, rate: number): Float32Array {
  const size = Math.max(1, Math.round(rate * STEP));
  const loud: number[] = [];
  for (let at = 0; at < samples.length; at += size) {
    const end = Math.min(samples.length, at + size);
    let sum = 0;
    for (let i = at; i < end; i++) sum += samples[i]! ** 2;
    loud.push(Math.sqrt(sum / (end - at)));
  }
  const top = Math.max(1e-6, ...loud);
  const out = new Float32Array(loud.length + Math.round(TAIL / STEP));
  let open = 0;
  for (let i = 0; i < out.length; i++) {
    // Cichy szum przed głosem i między „kwa” nie otwiera dzioba.
    const t = Math.min(1, Math.max(0, ((loud[i] ?? 0) / top - 0.15) / 0.55));
    const want = t * t * (3 - 2 * t);
    open += (want - open) * (1 - Math.exp(-STEP / (want > open ? OPEN : CLOSE)));
    out[i] = open;
  }
  return out;
}

/** Bez dźwięku (przed pierwszym dotknięciem) kaczka porusza dziobem jak przy jednym „kwa”. */
const SILENT = opening(new Float32Array(36).fill(1), 100);

/** Jedno kwaknięcie: ta sama chwila dla ucha i dla dzioba. */
export class Voice {
  private time: number;
  private readonly shape: Float32Array;
  private readonly tempo: number;

  /** `delay`: po ilu sekundach dźwięk dochodzi do głośnika. */
  constructor(shape: Float32Array = SILENT, tempo = 1, delay = 0) {
    this.shape = shape;
    this.tempo = tempo;
    this.time = -delay;
  }

  /** Posuwa czas i podaje otwarcie dzioba; `null` po końcu. */
  update(dt: number): number | null {
    this.time += dt;
    const at = (Math.max(0, this.time) * this.tempo) / STEP;
    const low = Math.floor(at);
    if (low + 1 >= this.shape.length) return null;
    return this.shape[low]! + (this.shape[low + 1]! - this.shape[low]!) * (at - low);
  }
}
