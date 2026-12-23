// Ustawienia dla rodzica: przytrzymaj prawy górny róg przez 3 s.
import { GRAPHICS } from '../game/quality.ts';
import { saveSettings, type Settings } from './settings.ts';

const CORNER = 80;
const HOLD_MS = 3000;
const AUTO_CLOSE_MS = 30000;

export function setupParentPanel(settings: Settings, apply: () => void): { open(): boolean; showFps(text: string): void } {
  const panel = document.getElementById('parent') as HTMLDialogElement;
  const input = (name: keyof Settings) => panel.querySelector<HTMLInputElement>(`[name="${name}"]`)!;
  let hold: ReturnType<typeof setTimeout> | undefined;
  let idle: ReturnType<typeof setTimeout> | undefined;
  let pointer = -1;

  const cancel = () => {
    clearTimeout(hold);
    pointer = -1;
  };
  const inCorner = (e: PointerEvent) => e.clientX > innerWidth - CORNER && e.clientY < CORNER;
  const keepOpen = () => {
    clearTimeout(idle);
    idle = setTimeout(() => panel.close(), AUTO_CLOSE_MS);
  };

  addEventListener('pointerdown', (e) => {
    if (panel.open || pointer !== -1 || !inCorner(e)) return;
    pointer = e.pointerId;
    hold = setTimeout(() => {
      for (const name of ['volume', 'ducks', 'graphics'] as const) input(name).value = String(settings[name]);
      for (const name of ['ambient', 'demo', 'fullscreen'] as const) input(name).checked = settings[name];
      panel.show();
      keepOpen();
    }, HOLD_MS);
  }, true);
  addEventListener('pointermove', (e) => {
    if (e.pointerId === pointer && !inCorner(e)) cancel();
  }, true);
  for (const type of ['pointerup', 'pointercancel'] as const) {
    addEventListener(type, (e) => {
      if (e.pointerId === pointer) cancel();
    }, true);
  }
  addEventListener('blur', cancel);

  panel.addEventListener('input', () => {
    settings.volume = Number(input('volume').value);
    settings.ducks = Number(input('ducks').value);
    settings.graphics = GRAPHICS.find((g) => g === input('graphics').value) ?? settings.graphics;
    for (const name of ['ambient', 'demo', 'fullscreen'] as const) settings[name] = input(name).checked;
    saveSettings(settings);
    apply();
    keepOpen();
  });
  panel.addEventListener('pointerdown', keepOpen);
  panel.querySelector('button')!.addEventListener('click', () => panel.close());

  const fps = panel.querySelector('output')!;
  return { open: () => panel.open, showFps: (text) => { if (fps.value !== text) fps.value = text; } };
}
