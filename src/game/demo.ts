// Tryb demonstracyjny: po chwili bezczynności ziarno wpada samo i pokazuje, co robić.
export const DEMO_AFTER = 20;
export const DEMO_EVERY = 7;

export class Demo {
  private idle = 0;

  /** Wołać przy każdym działaniu dziecka. */
  touch(): void {
    this.idle = 0;
  }

  /** true, gdy w tej klatce trzeba rzucić pokazowe ziarno. */
  update(dt: number): boolean {
    this.idle += dt;
    if (this.idle < DEMO_AFTER) return false;
    this.idle -= DEMO_EVERY;
    return true;
  }
}
