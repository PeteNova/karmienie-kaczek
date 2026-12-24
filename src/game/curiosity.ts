// Ciekawość wobec wiaderka, gdy nie ma jeszcze karmy. Wzorzec z obserwacji ptaków wodnych: osobniki
// różnią się śmiałością, śmiały płynie pierwszy, ostrożniejsze ruszają dopiero, widząc jego ruch,
// trzymają się dalej, a gdy nic nie spada, tracą zainteresowanie. Czasy i odległości są dobrane na oko.
import type { DuckBrain } from './duck-brain.ts';
import { swimmable, type Point } from './pond.ts';

/** Role od najśmielszej: kiedy rusza, jak szybko płynie i jak blisko podpływa. Reszta stada nie reaguje. */
const ROLES = [
  { after: 0.6, speed: 1.1, distance: 0.85 },
  { after: 2.4, speed: 0.45, distance: 1.3 },
  { after: 4, speed: 0.38, distance: 1.7 },
  { after: 7.5, speed: 0.28, distance: 2.2 },
];
const PATIENCE = 12; // po tylu sekundach bez karmy kaczka odpuszcza
const REST = 18; // i przez tyle nie wraca
const GRACE = 1.5; // wiaderko znika na chwilę, a kaczka jeszcze czeka

interface Mind {
  duck: DuckBrain;
  boldness: number;
  role: number;
  angle: number;
  waited: number;
  rest: number;
}

export class Curiosity {
  private readonly minds: Mind[];
  private readonly random: () => number;
  private present = 0;
  private gone = 0;
  private last: Point | null = null;

  constructor(ducks: readonly DuckBrain[], random: () => number = Math.random) {
    this.random = random;
    this.minds = ducks.map((duck) => ({ duck, boldness: random(), role: -1, angle: 0, waited: 0, rest: 0 }));
  }

  update(dt: number, ducks: readonly DuckBrain[], bucket: Point | null, fed: boolean): void {
    for (const mind of this.minds) mind.rest = Math.max(0, mind.rest - dt);
    if (bucket && !fed) {
      this.last = { ...bucket };
      this.gone = 0;
    } else {
      this.gone += dt;
    }
    if (fed || this.gone > GRACE || !this.last) {
      this.present = 0;
      for (const mind of this.minds) this.drop(mind);
      return;
    }
    if (this.present === 0) this.cast(ducks, this.last);
    this.present += dt;

    for (const mind of this.minds) {
      const role = ROLES[mind.role];
      if (!role || !ducks.includes(mind.duck) || this.present < role.after) continue;
      const spot = swimmable({
        x: this.last.x + Math.cos(mind.angle) * role.distance,
        z: this.last.z + Math.sin(mind.angle) * role.distance,
      });
      mind.duck.interest = { spot, look: this.last, speed: role.speed };
      mind.waited += dt;
      if (mind.waited > PATIENCE) {
        mind.rest = REST;
        this.drop(mind);
      }
    }
  }

  /** Rozdaje role: śmiałość kaczki z odrobiną przypadku, żeby nie zawsze płynęła ta sama. */
  private cast(ducks: readonly DuckBrain[], bucket: Point): void {
    this.minds
      .filter((m) => m.rest === 0 && ducks.includes(m.duck))
      .map((mind) => ({ mind, keen: mind.boldness + this.random() * 0.4 }))
      .sort((a, b) => b.keen - a.keen)
      .forEach(({ mind }, role) => {
        mind.role = role;
        mind.waited = 0;
        // Zatrzymuje się po tej stronie, z której przypłynęła.
        const { x, z } = mind.duck.position;
        mind.angle = Math.atan2(z - bucket.z, x - bucket.x);
      });
  }

  private drop(mind: Mind): void {
    mind.role = -1;
    mind.duck.interest = null;
  }
}
