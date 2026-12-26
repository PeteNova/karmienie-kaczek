// Zderzenia kaczek: ciało to podłużny obrys (odcinek wzdłuż grzbietu z zaokrąglonymi bokami), a dwa obrysy
// nigdy na siebie nie wchodzą, cokolwiek kaczki akurat robią.
import { BODY, type Point } from './pond.ts';

export interface Hull { position: Point; heading: number }

/**
 * Najkrótszy odstęp między bokami dwóch kaczek (m; ujemny = wchodzą w siebie) i kierunek od `a` do `b`.
 * `frontA`, `frontB`: dokąd sięga przód; krótszy ma kaczka, która wyciąga szyję nad grzbietem drugiej.
 */
export function gapBetween(a: Hull, b: Hull, frontA: number = BODY.ends, frontB: number = BODY.ends): { gap: number; x: number; z: number } {
  const ax = Math.sin(a.heading), az = Math.cos(a.heading), bx = Math.sin(b.heading), bz = Math.cos(b.heading);
  const dx = b.position.x - a.position.x, dz = b.position.z - a.position.z;
  const E = BODY.ends;
  const onA = (v: number) => Math.min(frontA, Math.max(-E, v));
  const onB = (v: number) => Math.min(frontB, Math.max(-E, v));
  let best = Infinity, x = 1, z = 0;
  const look = (s: number, t: number) => {
    const ox = dx + bx * t - ax * s, oz = dz + bz * t - az * s;
    const d = Math.hypot(ox, oz);
    if (d < best) [best, x, z] = [d, ox, oz];
  };
  const cos = ax * bx + az * bz, da = dx * ax + dz * az, db = dx * bx + dz * bz;
  const sin2 = 1 - cos * cos;
  // Grzbiety się krzyżują albo najbliżej jest któryś z końców.
  if (sin2 > 1e-6) {
    const s = (da - db * cos) / sin2, t = (da * cos - db) / sin2;
    if (s === onA(s) && t === onB(t)) look(s, t);
  }
  for (const end of [-E, frontA]) look(end, onB(end * cos - db));
  for (const end of [-E, frontB]) look(onA(da + end * cos), end);
  // Skrzyżowane rozchodzą się wzdłuż linii środków.
  if (best < 0.02) [x, z] = [dx, dz];
  const size = Math.hypot(x, z);
  return size > 1e-6 ? { gap: best - 2 * BODY.r, x: x / size, z: z / size } : { gap: best - 2 * BODY.r, x: 1, z: 0 };
}

/** Kadłub na wysokości tafli: od kupra do piersi (m wzdłuż kaczki), bez głowy i dzioba, które są nad wodą. */
export const KEEL = { from: -0.24, to: 0.11, r: 0.2 };

function nearest(duck: Hull, p: Point): { x: number; z: number; d: number } {
  const fx = Math.sin(duck.heading), fz = Math.cos(duck.heading);
  const dx = p.x - duck.position.x, dz = p.z - duck.position.z;
  const along = Math.min(KEEL.to, Math.max(KEEL.from, dx * fx + dz * fz));
  const x = dx - fx * along, z = dz - fz * along;
  return { x, z, d: Math.sqrt(x * x + z * z) };
}

/** Jak daleko od burty jest punkt na wodzie (m; ujemnie = w kadłubie). */
export const hullGap = (duck: Hull, p: Point): number => nearest(duck, p).d - KEEL.r;

/** Punkt odsunięty od kaczki o `by` metrów. */
export function pushOut(duck: Hull, p: Point, by: number): Point {
  const { x, z, d } = nearest(duck, p);
  // Dokładnie pod grzbietem: na bok.
  if (d < 1e-4) return { x: p.x + Math.cos(duck.heading) * by, z: p.z - Math.sin(duck.heading) * by };
  return { x: p.x + (x / d) * by, z: p.z + (z / d) * by };
}
