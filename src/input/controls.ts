// Dotyk, rysik, mysz i klawiatura kończą się tym samym: throwFood(miejsce, ilość).
import { clampToPond, type Point } from '../game/pond.ts';

export interface ControlsHost {
  throwFood(place: Point, amount: number): void;
  /** Punkt na wodzie pod wskazanym miejscem ekranu. */
  pick(clientX: number, clientY: number): Point;
  nearDucks(): Point;
  showTarget(place: Point | null): void;
  /** Obrót widoku o tyle pikseli przeciągnięcia w poziomie. */
  rotate(pixels: number): void;
  /** Czy otwarte są ustawienia: wtedy klawisze nie karmią. */
  paused(): boolean;
}

const SPRINKLE_PIXELS = 36;
const SPRINKLE_MS = 110;
const KEY_REPEAT_MS = 350;
const PALM_SIZE = 90;
const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
};
const IGNORED = new Set(['Tab', 'Escape', 'Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'CapsLock', 'ContextMenu']);

/** Wiaderko z ziarnem przy myszy. */
export interface Cursor {
  follow(x: number, y: number): void;
  release(): void;
}

export function setupControls(surface: HTMLElement, cursor: Cursor, host: ControlsHost): (dt: number) => void {
  const pointers = new Map<number, { x: number; y: number; time: number }>();
  const held = new Map<string, number>();
  const arrows = new Set<string>();
  let target: Point | null = null;
  let targetIdle = 0;
  let penTime = -Infinity;
  // Prawy przycisk: przeciąganie obraca widok, samo kliknięcie karmi jak lewy.
  let turning: { x: number; moved: number } | null = null;
  const touches = new Map<number, number>();

  const amountFor = (e: PointerEvent) => (e.pointerType === 'pen' ? 1 + Math.round(e.pressure * 6) : 3);
  const isPalm = (e: PointerEvent) =>
    e.pointerType === 'touch' && (e.width > PALM_SIZE || e.height > PALM_SIZE || performance.now() - penTime < 500);

  const moveHand = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') cursor.follow(e.clientX, e.clientY);
    else cursor.release();
  };

  surface.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    moveHand(e);
    if (e.pointerType === 'pen') penTime = performance.now();
    if (isPalm(e) || host.paused()) return;
    if (e.pointerType === 'mouse' && e.button === 2) {
      turning = { x: e.clientX, moved: 0 };
      return;
    }
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.pointerType === 'touch') touches.set(e.pointerId, e.clientX);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, time: performance.now() });
    host.throwFood(host.pick(e.clientX, e.clientY), amountFor(e));
  });
  surface.addEventListener('pointermove', (e) => {
    moveHand(e);
    if (e.pointerType === 'pen') penTime = performance.now();
    if (turning && e.pointerType === 'mouse') {
      host.rotate(e.clientX - turning.x);
      turning.moved += Math.abs(e.clientX - turning.x);
      turning.x = e.clientX;
      return;
    }
    // Dwa palce przesuwane w bok też obracają widok.
    const before = touches.get(e.pointerId);
    if (before !== undefined) {
      touches.set(e.pointerId, e.clientX);
      if (touches.size === 2) {
        host.rotate((e.clientX - before) / 2);
        return;
      }
    }
    const last = pointers.get(e.pointerId);
    if (!last) return;
    const now = performance.now();
    if (now - last.time < SPRINKLE_MS || Math.hypot(e.clientX - last.x, e.clientY - last.y) < SPRINKLE_PIXELS) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, time: now });
    host.throwFood(host.pick(e.clientX, e.clientY), Math.min(2, amountFor(e)));
  });
  const release = (e: PointerEvent) => {
    if (turning && e.pointerType === 'mouse' && e.button === 2) {
      if (turning.moved < 6 && !host.paused()) host.throwFood(host.pick(e.clientX, e.clientY), 3);
      turning = null;
    }
    pointers.delete(e.pointerId);
    touches.delete(e.pointerId);
  };
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
  // Mysz poza oknem: wiaderko znika.
  document.documentElement.addEventListener('mouseleave', () => cursor.release());
  surface.addEventListener('contextmenu', (e) => e.preventDefault());
  surface.addEventListener('wheel', (e) => {
    if (!e.ctrlKey && !host.paused()) host.rotate(-(e.deltaX || e.deltaY) * 0.6);
  }, { passive: true });

  const act = (code: string) => {
    if (code === 'Space' && target) {
      host.throwFood(target, 3);
      targetIdle = 0;
    } else {
      host.throwFood(host.nearDucks(), 3);
    }
  };

  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || IGNORED.has(e.key) || /^F\d+$/.test(e.key)) return;
    if (host.paused()) return;
    e.preventDefault();
    cursor.release();
    if (e.code in ARROWS) {
      if (!target) target = clampToPond(host.nearDucks());
      arrows.add(e.code);
      targetIdle = 0;
      host.showTarget(target);
      return;
    }
    const code = e.code || e.key;
    if (e.repeat || held.has(code)) return;
    held.set(code, performance.now());
    act(code);
  });
  window.addEventListener('keyup', (e) => {
    arrows.delete(e.code);
    held.delete(e.code || e.key);
  });
  window.addEventListener('blur', () => {
    arrows.clear();
    held.clear();
    pointers.clear();
    touches.clear();
    turning = null;
  });

  // Przytrzymany klawisz sypie równym tempem (niezależnie od liczby klawiszy).
  let lastRepeat = 0;
  return (dt) => {
    const now = performance.now();
    const first = held.entries().next().value;
    if (first && now - Math.max(first[1], lastRepeat) >= KEY_REPEAT_MS) {
      lastRepeat = now;
      act(held.has('Space') ? 'Space' : first[0]);
    }
    if (!target) return;
    for (const code of arrows) {
      const [dx, dz] = ARROWS[code];
      target = clampToPond({ x: target.x + dx * 1.4 * dt, z: target.z + dz * 1.4 * dt });
      host.showTarget(target);
    }
    targetIdle = arrows.size ? 0 : targetIdle + dt;
    if (targetIdle > 8) {
      target = null;
      host.showTarget(null);
    }
  };
}
