// Tylko przy uruchomieniu przez konsolę Windows. Korzystamy z tych samych pól
// i obsługi zapisu co ustawienia rodzica, również w starszych wydaniach.
(() => {
  const panel = document.getElementById('parent');
  if (!panel) return;
  const events = new EventSource('/__ustawienia');
  const pending = {};
  const apply = () => {
    if (!document.documentElement.dataset.ready || !Object.keys(pending).length) return;
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem('kaczki-ustawienia') || '{}') ?? {}; } catch {}
    const defaults = { ducks: 5, volume: 0.7, graphics: 'auto30', ambient: true, demo: false, fullscreen: false };
    for (const field of panel.querySelectorAll('input[name], select[name]')) {
      const key = field.name;
      const value = pending[key] ?? saved[key] ?? defaults[key];
      if (value === undefined) continue;
      if (field.type === 'checkbox') field.checked = value;
      else field.value = String(value);
    }
    panel.dispatchEvent(new Event('input', { bubbles: true }));
    for (const key of Object.keys(pending)) delete pending[key];
  };
  events.onmessage = event => {
    Object.assign(pending, JSON.parse(event.data));
    apply();
  };
  new MutationObserver((_, observer) => {
    if (!document.documentElement.dataset.ready) return;
    observer.disconnect();
    apply();
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-ready'] });
  addEventListener('pagehide', () => events.close(), { once: true });
})();
