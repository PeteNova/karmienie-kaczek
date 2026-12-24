// Odporność na dziecko: bez przewijania, powiększania i menu; pełny ekran po pierwszym dotknięciu.
import type { Settings } from './settings.ts';

export function setupGuard(settings: Settings, onActivity: () => void): void {
  const block = (e: Event) => e.preventDefault();
  for (const type of ['contextmenu', 'dragstart', 'selectstart', 'dblclick', 'auxclick', 'gesturestart', 'gesturechange']) {
    addEventListener(type, block);
  }
  addEventListener('wheel', block, { passive: false });
  addEventListener('touchmove', (e) => {
    // Suwak w ustawieniach musi dać się przeciągać.
    if (!(e.target instanceof HTMLInputElement)) e.preventDefault();
  }, { passive: false });
  addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && ['+', '-', '=', '0', 's', 'p', 'f', 'd'].includes(e.key)) e.preventDefault();
  });

  // Po wyjściu z pełnego ekranu gra sama do niego nie wraca (do odświeżenia strony).
  let left = false;
  addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement) left = true;
  });

  let wakeLock: { released: boolean } | null = null;
  const activity = (e: Event) => {
    onActivity();
    // Esc wychodzi z pełnego ekranu od razu; wraca do niego dopiero następne kliknięcie albo klawisz.
    if (e instanceof KeyboardEvent && e.key === 'Escape') {
      if (document.fullscreenElement) void document.exitFullscreen();
      // Pełnego ekranu włączonego klawiszem F11 strona nie może wyłączyć.
      else if (matchMedia('(display-mode: fullscreen)').matches) hint('Z pełnego ekranu wychodzi klawisz F11');
      return;
    }
    // Pełnego ekranu przeglądarka udziela tylko w obsłudze działania użytkownika.
    if (!settings.fullscreen) left = false;
    if (settings.fullscreen && !left && !document.fullscreenElement && navigator.userActivation?.isActive) {
      document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {});
    }
    if (!wakeLock || wakeLock.released) {
      navigator.wakeLock?.request('screen').then((lock) => { wakeLock = lock; }).catch(() => {});
    }
  };
  for (const type of ['pointerdown', 'pointerup', 'keydown']) addEventListener(type, activity, true);
}

/** Krótki napis dla rodzica na dole ekranu. */
function hint(text: string): void {
  const note = document.createElement('div');
  note.textContent = text;
  note.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:10;padding:10px 18px;'
    + 'border-radius:999px;background:#000c;color:#fff;font:600 18px system-ui;pointer-events:none';
  document.body.append(note);
  setTimeout(() => note.remove(), 3000);
}
