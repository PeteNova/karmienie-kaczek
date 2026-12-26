import { GRAPHICS, type Graphics } from '../game/quality.ts';

export interface Settings {
  volume: number;
  ambient: boolean;
  ducks: number;
  demo: boolean;
  fullscreen: boolean;
  graphics: Graphics;
}

export const DEFAULTS: Settings = { volume: 0.7, ambient: true, ducks: 5, demo: false, fullscreen: false, graphics: 'auto30' };
const KEY = 'kaczki-ustawienia';

/** Przyjmuje dowolne dane (stare lub uszkodzone) i zwraca poprawne ustawienia. */
export function sanitize(data: unknown): Settings {
  const d = (data && typeof data === 'object' ? data : {}) as Partial<Record<keyof Settings, unknown>>;
  const flag = (value: unknown, fallback: boolean) => (typeof value === 'boolean' ? value : fallback);
  const number = (value: unknown, min: number, max: number, fallback: number) =>
    typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
  return {
    volume: number(d.volume, 0, 1, DEFAULTS.volume),
    ambient: flag(d.ambient, DEFAULTS.ambient),
    ducks: Math.round(number(d.ducks, 1, 5, DEFAULTS.ducks)),
    demo: flag(d.demo, DEFAULTS.demo),
    fullscreen: flag(d.fullscreen, DEFAULTS.fullscreen),
    graphics: GRAPHICS.find((g) => g === d.graphics) ?? DEFAULTS.graphics,
  };
}

export function loadSettings(): Settings {
  try {
    return sanitize(JSON.parse(localStorage.getItem(KEY) ?? 'null'));
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Tryb prywatny: ustawienia działają do zamknięcia karty.
  }
}
