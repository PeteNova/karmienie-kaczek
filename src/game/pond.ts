// Pole zabawy na wodzie w płaszczyźnie XZ (metry). Kamera patrzy w stronę -Z.
export interface Point { x: number; z: number }

/** rx zwęża się w wąskim oknie (ustawia main.ts). */
export const POND = { cx: 0, cz: -0.75, rx: 2.8, rz: 1.65 };

/** Wspomaganie celowania: punkt poza stawem przechodzi na najbliższą wodę przy brzegu. */
export function clampToPond(p: Point, margin = 0.3): Point {
  const rx = POND.rx - margin;
  const rz = POND.rz - margin;
  const dx = p.x - POND.cx;
  const dz = p.z - POND.cz;
  const d = Math.hypot(dx / rx, dz / rz);
  if (!Number.isFinite(d)) return { x: POND.cx, z: POND.cz };
  return d <= 1 ? { x: p.x, z: p.z } : { x: POND.cx + dx / d, z: POND.cz + dz / d };
}
