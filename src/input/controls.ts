// Dotyk, rysik, mysz i klawiatura kończą się tym samym: kubek nad wodą, przytrzymany, coraz mocniej się
// przechyla; puszczony prostuje się.
import { clampToView, type Point } from '../game/pond.ts';

export interface ControlsHost {
  /** Ktoś właśnie karmi (wyłącza pokaz). */
  active(): void;
  nearDucks(): Point;
  showTarget(place: Point | null): void;
  /** Obrót widoku o tyle pikseli przeciągnięcia w poziomie i w pionie. */
  rotate(across: number, down: number): void;
  /** Czy otwarte są ustawienia: wtedy klawisze nie karmią. */
  paused(): boolean;
}

const PALM_SIZE = 90;
const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
};
const IGNORED = new Set(['Tab', 'Escape', 'Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'CapsLock', 'ContextMenu']);

/** Kubek z karmą. */
export interface Cursor {
  follow(x: number, y: number, fresh?: boolean): void;
  place(at: Point): void;
  release(): void;
  press(strength: number): void;
  lift(): void;
}

export function setupControls(surface: HTMLElement, cursor: Cursor, host: ControlsHost): (dt: number) => void {
  const pointers = new Set<number>(); // wciśnięte; kubek idzie za ostatnim
  let lead = -1;
  const held = new Set<string>();
  const arrows = new Set<string>();
  let target: Point | null = null;
  let targetIdle = 0;
  let penTime = -Infinity;
  // Prawy przycisk: przeciąganie obraca widok. Myszą karmi tylko lewy.
  let turning: { x: number; y: number } | null = null;
  const touches = new Map<number, { x: number; y: number }>();

  /** Mocniej przyciśnięty rysik przechyla szybciej. */
  const strength = (e: PointerEvent) => (e.pointerType === 'pen' ? 0.7 + 0.6 * e.pressure : 1);
  const isPalm = (e: PointerEvent) =>
    e.pointerType === 'touch' && (e.width > PALM_SIZE || e.height > PALM_SIZE || performance.now() - penTime < 500);
  /** Nic już nie jest wciśnięte: kubek się prostuje. */
  const letGo = () => {
    if (!pointers.size && !held.size) cursor.lift();
  };

  surface.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (e.pointerType === 'pen') penTime = performance.now();
    if (isPalm(e) || host.paused()) return;
    if (e.pointerType === 'mouse' && e.button === 2) {
      cursor.follow(e.clientX, e.clientY);
      turning = { x: e.clientX, y: e.clientY };
      return;
    }
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.pointerType === 'touch') touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    pointers.add(e.pointerId);
    lead = e.pointerId;
    host.active();
    cursor.follow(e.clientX, e.clientY, e.pointerType !== 'mouse');
    cursor.press(strength(e));
  });
  surface.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'pen') penTime = performance.now();
    if (turning && e.pointerType === 'mouse') {
      host.rotate(e.clientX - turning.x, e.clientY - turning.y);
      turning = { x: e.clientX, y: e.clientY };
    }
    // Dwa przesuwane palce też obracają widok.
    const before = touches.get(e.pointerId);
    if (before !== undefined) {
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.size === 2) {
        host.rotate((e.clientX - before.x) / 2, (e.clientY - before.y) / 2);
        return;
      }
    }
    // Mysz prowadzi kubek także bez wciśniętego przycisku; palec i rysik tylko dotykając.
    if (pointers.size ? e.pointerId !== lead : e.pointerType !== 'mouse') return;
    cursor.follow(e.clientX, e.clientY);
    if (pointers.size && e.pointerType === 'pen') cursor.press(strength(e));
  });
  const release = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button === 2) turning = null;
    touches.delete(e.pointerId);
    if (!pointers.delete(e.pointerId)) return;
    if (lead === e.pointerId) lead = pointers.values().next().value ?? -1;
    letGo();
    if (e.pointerType !== 'mouse' && !pointers.size) cursor.release();
  };
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
  // Mysz poza oknem: kubek znika (chyba że ktoś go trzyma).
  document.documentElement.addEventListener('mouseleave', () => {
    if (!pointers.size) cursor.release();
  });
  surface.addEventListener('contextmenu', (e) => e.preventDefault());
  surface.addEventListener('wheel', (e) => {
    if (e.ctrlKey || host.paused()) return;
    // Kółko obraca w bok, z Shiftem pochyla (przeglądarka zamienia wtedy oś kółka na poziomą).
    if (e.shiftKey) host.rotate(0, -(e.deltaY || e.deltaX) * 0.6);
    else host.rotate(-(e.deltaX || e.deltaY) * 0.6, 0);
  }, { passive: true });

  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || IGNORED.has(e.key) || /^F\d+$/.test(e.key)) return;
    if (host.paused()) return;
    e.preventDefault();
    if (!pointers.size) cursor.release();
    if (e.code in ARROWS) {
      if (!target) target = clampToView(host.nearDucks());
      arrows.add(e.code);
      targetIdle = 0;
      host.showTarget(target);
      return;
    }
    const code = e.code || e.key;
    if (e.repeat || held.has(code)) return;
    held.add(code);
    host.active();
    if (pointers.size) return;
    // Spacja sypie w znacznik, inne klawisze przy którejś kaczce.
    cursor.place(code === 'Space' && target ? target : host.nearDucks());
    cursor.press(1);
  });
  window.addEventListener('keyup', (e) => {
    arrows.delete(e.code);
    if (held.delete(e.code || e.key)) letGo();
  });
  const forget = () => {
    arrows.clear();
    held.clear();
    pointers.clear();
    touches.clear();
    turning = null;
    cursor.lift();
    cursor.release();
  };
  window.addEventListener('blur', forget);

  return (dt) => {
    // Ustawienia otwarte w trakcie sypania: kubek się prostuje.
    if ((pointers.size || held.size) && host.paused()) forget();
    if (!target) return;
    for (const code of arrows) {
      const [dx, dz] = ARROWS[code];
      target = clampToView({ x: target.x + dx * 1.4 * dt, z: target.z + dz * 1.4 * dt });
      host.showTarget(target);
    }
    if (target && held.has('Space') && !pointers.size) {
      cursor.place(target);
      targetIdle = 0;
    }
    targetIdle = arrows.size ? 0 : targetIdle + dt;
    if (targetIdle > 8) {
      target = null;
      host.showTarget(null);
    }
  };
}
