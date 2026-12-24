// Rzeczy pływające nie przenikają się: nakładające się koła rozsuwają się po równo (płaszczyzna XZ).

/** Koło w tablicy: `places[i * 4]` i `[i * 4 + 1]` to środek. Zwraca true, gdy coś jeszcze się nakładało. */
export function spread(places: Float32Array, radius: ArrayLike<number>, bodies: readonly number[]): boolean {
  // Sortowanie po x: porównuje się tylko sąsiadów, a nie każdy liść z każdym.
  const sorted = [...bodies].sort((a, b) => places[a * 4]! - places[b * 4]!);
  let widest = 0;
  for (const i of sorted) widest = Math.max(widest, radius[i]!);
  let touched = false;
  for (let a = 0; a < sorted.length; a++) {
    const i = sorted[a]!;
    for (let b = a + 1; b < sorted.length; b++) {
      const j = sorted[b]!;
      let dx = places[j * 4]! - places[i * 4]!;
      if (dx > radius[i]! + widest) break;
      let dz = places[j * 4 + 1]! - places[i * 4 + 1]!;
      const min = radius[i]! + radius[j]!;
      let d = Math.hypot(dx, dz);
      if (d >= min - 0.001) continue;
      if (d < 0.001) [dx, dz, d] = [0.001, 0, 0.001];
      const half = (min - d) / (2 * d);
      places[i * 4] -= dx * half;
      places[i * 4 + 1] -= dz * half;
      places[j * 4] += dx * half;
      places[j * 4 + 1] += dz * half;
      touched = true;
    }
  }
  return touched;
}

/** Grubość „piętra”: tyle wyżej leży liść na liściu, żeby zwinięte brzegi się nie przecinały. */
export const LAYER = 0.022;

/**
 * Wysokość, na której koło `i` kładzie się na tym, co pod nim: 0 na gołej wodzie, inaczej piętro nad
 * najwyższym z nakrywanych. `rise` to wysokości pozostałych.
 */
export function restOn(places: Float32Array, radius: ArrayLike<number>, rise: ArrayLike<number>, i: number, below: Iterable<number>): number {
  let height = 0;
  for (const j of below) {
    const d = Math.hypot(places[j * 4]! - places[i * 4]!, places[j * 4 + 1]! - places[i * 4 + 1]!);
    if (d < radius[i]! + radius[j]!) height = Math.max(height, rise[j]! + LAYER);
  }
  return height;
}
