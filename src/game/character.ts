// Każda kaczka ma własne usposobienie, żeby stado nie poruszało się jak jedna: żywsza częściej macha i szybciej
// pływa, spokojna długo dryfuje, a pedantka głównie czyści pióra. Kolejność jak w Flock.
import type { RiggedIdle } from './idle.ts';

export interface Character {
  /** Przerwy między ruchami w miejscu (1 = zwykłe). */
  pause: number;
  /** Szybkość samych ruchów. */
  tempo: number;
  /** Prędkość skręcania i chęć do pływania zamiast dryfowania. */
  stroll: number;
  /** Zakres (m/s), z którego co kilka sekund losuje prędkość spokojnego pływania. */
  speeds: { from: number; to: number };
  /** Ile sił wkłada w machanie: powyżej 0 więcej uderzeń, poniżej mniej. */
  vigor: number;
  /** Jak często zrywa się do szybkiego pływania (1 = zwykle). */
  dash: number;
  /** Jak chętnie robi dany ruch względem zwykłej częstości. */
  odds: Partial<Record<RiggedIdle, number>>;
}

export const CHARACTERS: readonly Character[] = [
  // żywa
  { pause: 0.85, tempo: 1.08, stroll: 1.15, speeds: { from: 0.22, to: 0.52 }, vigor: 0.5, dash: 1.5, odds: { stretch: 1.25, spread: 0.8, shake: 1.5, preen: 0.7 } },
  { pause: 1, tempo: 0.97, stroll: 1, speeds: { from: 0.16, to: 0.42 }, vigor: 0, dash: 1.1, odds: {} },
  // spokojna
  { pause: 1.35, tempo: 0.9, stroll: 0.78, speeds: { from: 0.1, to: 0.28 }, vigor: -0.5, dash: 0.5, odds: { dive: 1.8, quack: 0.6, spread: 1.6 } },
  { pause: 0.8, tempo: 1.05, stroll: 1.12, speeds: { from: 0.2, to: 0.48 }, vigor: 0, dash: 1.3, odds: {} },
  // pedantka i gaduła
  { pause: 1.05, tempo: 1, stroll: 0.95, speeds: { from: 0.14, to: 0.38 }, vigor: 0, dash: 0.9, odds: { preen: 1.7, quack: 2.2, stretch: 0.8 } },
];

/** Pilnuje, żeby dwie kaczki nie zaczynały tego samego ruchu prawie naraz. */
export class Turns {
  private readonly last = new Map<string, number>();
  private readonly gap: number;

  constructor(gap = 3.5) {
    this.gap = gap;
  }

  /** Czy można teraz zacząć ten ruch; jeśli tak, zapamiętuje go. */
  take(move: string, now: number, gap = this.gap): boolean {
    if (now - (this.last.get(move) ?? -Infinity) < gap) return false;
    this.last.set(move, now);
    return true;
  }
}
