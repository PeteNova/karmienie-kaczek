// Płycizna pod kępami trawy w lewym przednim rogu: dno podchodzi tuż pod taflę, żeby trawa miała z czego rosnąć.
import type { Circle } from '../game/pond.ts';

/** Owale: środek i półosie (metry). Tylko po tej stronie głazu, po której rośnie trawa. */
const MOUNDS = [
  { x: -2.4, z: 1.62, rx: 0.68, rz: 0.6 },
  { x: -1.98, z: 1.72, rx: 0.46, rz: 0.46 }, // między kępą a głazem
  { x: -2.52, z: 1.26, rx: 0.5, rz: 0.42 },
  { x: -2.18, z: 2.1, rx: 0.56, rz: 0.52 }, // sam dolny róg kadru
  { x: -3.3, z: 1.55, rx: 0.9, rz: 0.85 },
];
/** Tyle poniżej tafli (y = 0) leży wierzch płycizny. */
const TOP = -0.045;
const FOOT = -0.46; // tu znika w dnie
const ROCK_BED = -0.16; // dno wokół lewego głazu

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Wysokość płycizny w tym miejscu (-Infinity poza nią). */
export function bank(x: number, z: number): number {
  let d = Infinity;
  for (const m of MOUNDS) d = Math.min(d, Math.hypot((x - m.x) / m.rx, (z - m.z) / m.rz));
  d += 0.1 * Math.sin(x * 9 + z * 6) * Math.sin(z * 11 - x * 4);
  // Kończy się pod głazem: po jego drugiej stronie zostaje głębia jak dotąd.
  d = Math.max(d, 0.62 + (x + 1.88 - 0.18 * smooth(1.82, 2.08, z)) * 1.4);
  if (d >= 1.45) return -Infinity;
  return TOP - (TOP - FOOT) * smooth(0.6, 1.45, d);
}

/** Środek lewego głazu; od niego liczą się dno wokół, cień i mech. */
export const LEFT_ROCK = { x: -1.635, z: 1.649 };

/**
 * Cień lewego głazu na dnie (0..1), wspólny dla terenu i kamyków: obrys głazu przeciągnięty od słońca,
 * w lewo i ku kamerze, żeby nie chował się cały za samym głazem, plus słabszy styk pod przednią krawędzią.
 */
export const ROCK_SHADOW_GLSL = /* glsl */ `
float rockShadow(vec2 p) {
  vec2 from = p - vec2(${LEFT_ROCK.x}, ${LEFT_ROCK.z});
  vec2 away = vec2(-0.3, 0.34);
  float along = clamp(dot(from, away) / dot(away, away), 0.0, 1.0);
  float thrown = (1.0 - smoothstep(0.36, 0.52, length(from - away * along))) * (1.0 - smoothstep(-0.1, 0.22, from.x));
  float contact = (1.0 - smoothstep(0.4, 0.6, length(from))) * smoothstep(0.0, 0.2, from.y);
  return max(thrown, contact);
}`;

/** Dno po wszystkich podniesieniach: płycizna pod kępą, wyrównanie wokół lewego głazu i łagodny stok ku dolnej krawędzi. */
export function raised(x: number, z: number): number {
  // Wokół głazu dno lekko się podnosi, żeby nie stał w dołku, ale widać jeszcze jego podwodną część i cień.
  const around = ROCK_BED - (ROCK_BED - FOOT) * smooth(0.45, 1.2, Math.hypot(x - LEFT_ROCK.x, z - LEFT_ROCK.z));
  // Przy samej dolnej krawędzi kadru dno wychodzi stopniowo ku tafli.
  const edge = FOOT + (TOP - 0.02 - FOOT) * smooth(1.6, 2.2, z);
  return Math.max(bank(x, z), around, edge);
}

/** Za spadem dna perspektywa zmniejsza liście, więc od linii lewego głazu w głąb są większe niż na pierwszym planie. */
export const leafGrow = (z: number) => 1 + 0.3 * (1 - smooth(1.5, 2.1, z));

/** Kółka tam, gdzie jest za płytko na kaczkę. */
export const BANK_CIRCLES: Circle[] = [];
for (let x = -4.3; x <= -1.4; x += 0.14) {
  for (let z = 0.6; z <= 2.6; z += 0.14) if (bank(x, z) > -0.12) BANK_CIRCLES.push({ x, z, r: 0.1 });
}
