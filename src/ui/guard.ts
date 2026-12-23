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

  let wakeLock: { released: boolean } | null = null;
  const activity = () => {
    onActivity();
    // Pełnego ekranu przeglądarka udziela tylko w obsłudze działania użytkownika.
    if (settings.fullscreen && !document.fullscreenElement && navigator.userActivation?.isActive) {
      document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })
        // Gdzie się da, Esc trzeba przytrzymać, żeby wyjść.
        .then(() => (navigator as { keyboard?: { lock?: (keys: string[]) => Promise<void> } }).keyboard?.lock?.(['Escape']))
        .catch(() => {});
    }
    if (!wakeLock || wakeLock.released) {
      navigator.wakeLock?.request('screen').then((lock) => { wakeLock = lock; }).catch(() => {});
    }
  };
  for (const type of ['pointerdown', 'pointerup', 'keydown']) addEventListener(type, activity, true);
}
