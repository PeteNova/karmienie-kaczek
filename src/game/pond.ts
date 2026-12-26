// Woda w płaszczyźnie XZ (metry). Kamera patrzy w stronę -Z. Karmić można wszędzie, gdzie widać wodę.
export interface Point { x: number; z: number }
export interface Circle extends Point { r: number }

/** Tu kaczki kręcą się bez karmy; rx zwęża się w wąskim oknie (ustawia main.ts). */
export const POND = { cx: 0, cz: -0.75, rx: 2.8, rz: 1.65 };

/** Położenie kamery przed obrotem i punkt, wokół którego się obraca (używa ich też view.ts). */
export const CAMERA = { y: 2, z: 3.5, pivot: -0.75 };
/** Kadr (ustawia main.ts): obrót, pochylenie, tangens połowy kąta widzenia w poziomie i oko przed obrotem. */
export const VIEW = { yaw: 0, pitch: 0.506, tanHalf: 0.829, y: CAMERA.y, z: CAMERA.z };
/** Najbliższe i najdalsze miejsce karmienia (przed obrotem). */
export const REACH = { near: 1.8, far: -10 };
/** Przeszkody (ustawia main.ts): kamienie i kępy trawy oraz gałęzie. */
export const OBSTACLES: { solid: Circle[]; twigs: Circle[]; blocked?: (x: number, z: number) => boolean } = { solid: [], twigs: [] };

/** Punkt przechodzi na najbliższą wodę widoczną na ekranie. */
export function clampToView(p: Point, margin = 0.35): Point {
  if (!Number.isFinite(p.x) || !Number.isFinite(p.z)) return { x: POND.cx, z: POND.cz };
  const c = Math.cos(VIEW.yaw);
  const s = Math.sin(VIEW.yaw);
  const dz = p.z - CAMERA.pivot;
  // Układ kamery: liczymy tak, jakby nie była obrócona.
  const z = Math.min(REACH.near, Math.max(REACH.far, p.x * s + dz * c + CAMERA.pivot));
  const depth = (VIEW.z - z) * Math.cos(VIEW.pitch) + VIEW.y * Math.sin(VIEW.pitch);
  const half = Math.max(0.3, depth * VIEW.tanHalf - margin);
  const x = Math.min(half, Math.max(-half, p.x * c - dz * s));
  const back = z - CAMERA.pivot;
  return { x: x * c + back * s, z: -x * s + back * c + CAMERA.pivot };
}

/** Wypycha punkt z przeszkód. */
export function keepOut(p: Point, circles: readonly Circle[], margin: number): Point {
  let { x, z } = p;
  for (const o of circles) {
    const dx = x - o.x;
    const dz = z - o.z;
    const reach = o.r + margin;
    if (dx * dx + dz * dz >= reach * reach) continue; // większość jest daleko, a liczy się to dla każdego płatka
    const d = Math.sqrt(dx * dx + dz * dz);
    const depth = reach - d;
    const nx = d > 0.001 ? dx / d : 1;
    const nz = d > 0.001 ? dz / d : 0;
    x += nx * depth;
    z += nz * depth;
  }
  return { x, z };
}

/** Celowanie na wodzie tuż przy obrysie przeszkody. */
export function aim(p: Point): Point {
  const seen = clampToView(p);
  const blocked = OBSTACLES.blocked;
  if (!blocked?.(seen.x, seen.z)) return seen;
  for (let ring = 1; ring <= 120; ring++) {
    for (let k = 0; k < 24; k++) {
      const a = k * Math.PI / 12;
      const at = clampToView({ x: seen.x + Math.cos(a) * ring * 0.02, z: seen.z + Math.sin(a) * ring * 0.02 });
      if (!blocked(at.x, at.z)) return at;
    }
  }
  return seen;
}

/** Sprawdź całą drogę po tafli, żeby płatek nie przeskoczył cienkiej gałązki. */
export function driftTo(from: Point, to: Point): Point {
  const blocked = OBSTACLES.blocked;
  if (!blocked) return to;
  const dx = to.x - from.x, dz = to.z - from.z;
  const steps = Math.ceil(Math.hypot(dx, dz) * 100);
  for (let i = 1; i <= steps; i++) {
    if (blocked(from.x + dx * i / steps, from.z + dz * i / steps)) {
      return { x: from.x + dx * (i - 1) / steps, z: from.z + dz * (i - 1) / steps };
    }
  }
  return to;
}

/** Kaczka to trzy kółka wzdłuż ciała: pierś z głową, tułów i ogon. */
export const BODY = { ends: 0.27, r: 0.2 };

/**
 * Gdzie może być kaczka. Z `heading` pilnuje całego ciała, bez niego tylko punktu. Nie zależy od
 * kadru, więc obrót widoku nie przestawia stada.
 */
export function swimmable(p: Point, heading?: number): Point {
  let x = Math.min(14, Math.max(-14, p.x));
  let z = Math.min(2.2, Math.max(REACH.far - 1, p.z));
  const parts = heading === undefined ? [0] : [0, BODY.ends, -BODY.ends];
  const fx = Math.sin(heading ?? 0);
  const fz = Math.cos(heading ?? 0);
  const margin = heading === undefined ? 0.3 : BODY.r;
  // Zwykle nic jej nie dotyka i wystarcza jedno przejście.
  for (let pass = 0, pushed = true; pass < 3 && pushed; pass++) {
    pushed = false;
    for (const along of parts) {
      const part = { x: x + fx * along, z: z + fz * along };
      const free = keepOut(keepOut(part, OBSTACLES.twigs, margin), OBSTACLES.solid, margin);
      if (free.x === part.x && free.z === part.z) continue;
      pushed = true;
      x += free.x - part.x;
      z += free.z - part.z;
    }
  }
  return { x, z };
}

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** 0..1: łagodna niecka na środku stawu, o tyle głębiej niż płycizna (rzeźbi ją terrain.ts). */
export const bowl = (x: number, z: number) => 1 - smooth(0.4, 1, Math.hypot(x / 2.6, (z + 1.3) / 2.2));

/** Czy jest dość wody, żeby kaczka stanęła w niej pionowo dziobem w dół (w głębi stawu zawsze). */
export const canDive = (p: Point) => bowl(p.x, p.z) > 0.7 || p.z < -3.6;
