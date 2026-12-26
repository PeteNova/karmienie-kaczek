// Co samica z ruchomymi skrzydłami robi, gdy nic jej nie zajmuje: co jakiś czas podrywa się i macha skrzydłami,
// a czyszczenie pod uniesionym skrzydłem jest rzadkie, bo trwa długo (6 s na stronę) i zasłaniało machanie.

/** Ruch -> jak często się trafia. `stretch`: podrywa się i macha (czasem potem dziobie plecy), `under`: czyści pod skrzydłem, `spread`: prostuje jedno skrzydło. */
const ODDS = [['stretch', 3], ['preen', 2], ['spread', 1.6], ['under', 1], ['quack', 1], ['dive', 1], ['shake', 1]] as const;
export type RiggedIdle = (typeof ODDS)[number][0];
/** Po tylu innych ruchach z rzędu na pewno macha. */
const LONGEST_WAIT = 3;
/** Jak często po machaniu dziobie jeszcze plecy. */
export const BACK_AFTER = 0.5;
/** Przerwa od początku jednego ruchu do następnego (s). */
export const PAUSE = { from: 9, to: 16 };
/** Tyle innych ruchów dzieli dwa czyszczenia pod skrzydłem. */
const UNDER_GAP = 3;
/** Jak często czyści od razu także pod drugim skrzydłem. */
export const BOTH_SIDES = 0.25;

/** Jak długo (s) przytrzymuje rozprostowane skrzydło. */
export const SPREAD_HOLD = { from: 0.25, to: 1.5 };

export class IdleChoice {
  private sinceFlap = Infinity; // pierwszy ruch po wejściu do gry to zawsze machanie
  private sinceUnder = 0;
  private readonly random: () => number;
  private readonly taste: Partial<Record<RiggedIdle, number>>;

  /** `taste`: jak chętnie robi dany ruch względem zwykłej częstości (usposobienie, character.ts). */
  constructor(random: () => number = Math.random, taste: Partial<Record<RiggedIdle, number>> = {}) {
    this.random = random;
    this.taste = taste;
  }

  next(): RiggedIdle {
    const open = ODDS.filter(([name]) => name !== 'under' || this.sinceUnder >= UNDER_GAP)
      .map(([name, odds]) => [name, odds * (this.taste[name] ?? 1)] as const);
    let at = this.random() * open.reduce((sum, [, odds]) => sum + odds, 0);
    const picked = this.sinceFlap >= LONGEST_WAIT ? 'stretch' : open.find(([, odds]) => (at -= odds) < 0)?.[0] ?? 'stretch';
    this.sinceFlap = picked === 'stretch' ? 0 : this.sinceFlap + 1;
    this.sinceUnder = picked === 'under' ? 0 : this.sinceUnder + 1;
    return picked;
  }
}
