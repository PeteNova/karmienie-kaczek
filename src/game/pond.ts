// Woda w płaszczyźnie XZ (metry). Kamera patrzy w stronę -Z. Karmić można wszędzie, gdzie widać wodę.
export interface Point { x: number; z: number }
export interface Circle extends Point { r: number }

/** Tu kaczki kręcą się bez karmy; rx zwęża się w wąskim oknie (ustawia main.ts). */
export const POND = { cx: 0, cz: -0.75, rx: 2.8, rz: 1.65 };

/** Położenie kamery przed obrotem i punkt, wokół którego się obraca (używa ich też view.ts). */
export const CAMERA = { y: 2, z: 3.5, pivot: -0.75 };
/** Kadr (ustawia main.ts): obrót, pochylenie i tangens połowy kąta widzenia w poziomie. */
export const VIEW = { yaw: 0, pitch: 0.506, tanHalf: 0.829 };
/** Najbliższe i najdalsze miejsce karmienia (przed obrotem). */
export const REACH = { near: 1.8, far: -10 };
/** Przeszkody (ustawia main.ts): kamienie i kępy trawy oraz gałęzie, przez które kaczka przepłynie. */
export const OBSTACLES: { solid: Circle[]; twigs: Circle[] } = { solid: [], twigs: [] };

/** Punkt przechodzi na najbliższą wodę widoczną na ekranie. */
export function clampToView(p: Point, margin = 0.35): Point {
  if (!Number.isFinite(p.x) || !Number.isFinite(p.z)) return { x: POND.cx, z: POND.cz };
  const c = Math.cos(VIEW.yaw);
  const s = Math.sin(VIEW.yaw);
  const dz = p.z - CAMERA.pivot;
  // Układ kamery: liczymy tak, jakby nie była obrócona.
  const z = Math.min(REACH.near, Math.max(REACH.far, p.x * s + dz * c + CAMERA.pivot));
  const depth = (CAMERA.z - z) * Math.cos(VIEW.pitch) + CAMERA.y * Math.sin(VIEW.pitch);
  const half = Math.max(0.3, depth * VIEW.tanHalf - margin);
  const x = Math.min(half, Math.max(-half, p.x * c - dz * s));
  const back = z - CAMERA.pivot;
  return { x: x * c + back * s, z: -x * s + back * c + CAMERA.pivot };
}

/** Wypycha punkt z przeszkód; `slide` > 0 przesuwa go też w bok, żeby płynący obszedł kamień. */
export function keepOut(p: Point, circles: readonly Circle[], margin: number, slide = 0): Point {
  let { x, z } = p;
  for (const o of circles) {
    const dx = x - o.x;
    const dz = z - o.z;
    const d = Math.hypot(dx, dz);
    const depth = o.r + margin - d;
    if (depth <= 0) continue;
    const nx = d > 0.001 ? dx / d : 1;
    const nz = d > 0.001 ? dz / d : 0;
    x += nx * depth - nz * depth * slide;
    z += nz * depth + nx * depth * slide;
  }
  return { x, z };
}

/** Miejsce, w które leci karma: widoczna woda, z dala od kamieni, trawy i gałęzi. */
export function aim(p: Point): Point {
  const free = keepOut(keepOut(clampToView(p), OBSTACLES.twigs, 0.2), OBSTACLES.solid, 0.3);
  return clampToView(free);
}

/** Gdzie może być kaczka. Nie zależy od kadru, więc obrót widoku nie przestawia stada. */
export function swimmable(p: Point): Point {
  const x = Math.min(14, Math.max(-14, p.x));
  const z = Math.min(2.2, Math.max(REACH.far - 1, p.z));
  return keepOut({ x, z }, OBSTACLES.solid, 0.25, 0.6);
}

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** 0..1: łagodna niecka na środku stawu, o tyle głębiej niż płycizna (rzeźbi ją terrain.ts). */
export const bowl = (x: number, z: number) => 1 - smooth(0.4, 1, Math.hypot(x / 2.6, (z + 1.3) / 2.2));

/** Czy jest dość wody, żeby kaczka stanęła w niej pionowo dziobem w dół (w głębi stawu zawsze). */
export const canDive = (p: Point) => bowl(p.x, p.z) > 0.7 || p.z < -3.6;
