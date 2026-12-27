// Tylko przy uruchomieniu przez konsolę Windows. Korzystamy z tych samych pól
// i obsługi zapisu co ustawienia rodzica, również w starszych wydaniach.
(() => {
  const panel = document.getElementById('parent');
  if (!panel) return;
  const events = new EventSource('/__ustawienia');
  const pending = {};
  let ackRev = 0;
  let panelSynced = false;
  let applying = false;

  const GRAPHICS = ['auto60', 'auto30', '0', '1', '2', '3', '4'];
  const defaults = { ducks: 5, volume: 0.7, graphics: 'auto30', ambient: true, demo: false, fullscreen: false };
  const readSaved = () => {
    try { return JSON.parse(localStorage.getItem('kaczki-ustawienia') || '{}') ?? {}; } catch { return {}; }
  };
  const controlVal = (key) => {
    if (!panelSynced && !panel.open) return undefined;
    const field = panel.querySelector(`[name="${key}"]`);
    if (!field) return undefined;
    if (field.type === 'checkbox') return field.checked;
    if (field.type === 'range' || key === 'ducks' || key === 'volume') return Number(field.value);
    return field.value;
  };
  const clampNum = (v, min, max, fb) => {
    const n = typeof v === 'number' ? v : (typeof v === 'string' && v !== '' ? Number(v) : NaN);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fb;
  };
  const flag = (v, fb) => (typeof v === 'boolean' ? v : fb);

  const readSettings = () => {
    const saved = readSaved();
    const pick = (k) => pending[k] ?? saved[k] ?? controlVal(k) ?? defaults[k];
    const rawGfx = String(pick('graphics'));
    return {
      graphics: GRAPHICS.includes(rawGfx) ? rawGfx : defaults.graphics,
      ducks: Math.round(clampNum(pick('ducks'), 1, 5, defaults.ducks)),
      volume: Math.round(clampNum(pick('volume'), 0, 1, defaults.volume) * 100) / 100,
      ambient: flag(pick('ambient'), defaults.ambient),
      demo: flag(pick('demo'), defaults.demo),
      fullscreen: flag(pick('fullscreen'), defaults.fullscreen),
    };
  };

  const labelFor = (val) => {
    const select = panel.querySelector('select[name="graphics"]');
    const option = select ? [...select.options].find((o) => o.value === val) : null;
    return option?.textContent?.trim() ?? '';
  };

  let currentFps = 0;
  let lastSentAt = 0;
  let inFlight = false;
  let queued = null;
  const sent = { fps: -1, width: -1, height: -1, graphics: '', state: '', settingsJson: '', ackRev: -1 };

  const dts = [];
  let sum = 0;
  let prev = 0;
  let prevWidth = 0;
  let prevHeight = 0;
  let prevGraphics = readSettings().graphics;
  const resetFps = (clearValue = true) => {
    dts.length = 0;
    sum = 0;
    if (clearValue) {
      prev = 0;
      currentFps = 0;
    }
  };

  const sendPayload = (payload) => {
    if (inFlight) { queued = payload; return; }
    inFlight = true;
    fetch('/__status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => {}).finally(() => {
      inFlight = false;
      if (queued) {
        const next = queued;
        queued = null;
        sendPayload(next);
      }
    });
  };

  const report = (immediate = false) => {
    const ready = !!document.documentElement.dataset.ready;
    const state = !ready ? 'loading' : (document.visibilityState === 'hidden' ? 'hidden' : 'live');
    const canvas = document.querySelector('canvas');
    const width = canvas?.width ?? 0;
    const height = canvas?.height ?? 0;
    const settings = readSettings();
    const { graphics } = settings;
    const label = labelFor(graphics);
    const settingsJson = JSON.stringify(settings);

    if (width !== prevWidth || height !== prevHeight || graphics !== prevGraphics) {
      prevWidth = width;
      prevHeight = height;
      prevGraphics = graphics;
      // Nowe próbki FPS mierzymy już dla nowej rozdzielczości/ustawienia, bez kasowania poprzedniego wyniku na ułamek sekundy.
      resetFps(false);
      immediate = true;
    }

    const fps = state === 'live' ? currentFps : 0;
    const metaChanged = width !== sent.width || height !== sent.height
      || graphics !== sent.graphics || state !== sent.state
      || settingsJson !== sent.settingsJson || ackRev !== sent.ackRev;
    const fpsChanged = fps !== sent.fps;
    if (!metaChanged && !fpsChanged) return;

    const now = performance.now();
    // Zmiany ustawień, rozdzielczości i stanu wysyłamy w tej samej chwili; dynamiczne zmiany FPS do 20 razy na sekundę.
    if (!immediate && !metaChanged && now - lastSentAt < 50) return;

    sent.fps = fps;
    sent.width = width;
    sent.height = height;
    sent.graphics = graphics;
    sent.state = state;
    sent.settingsJson = settingsJson;
    sent.ackRev = ackRev;
    lastSentAt = now;
    sendPayload({ state, fps, width, height, graphics, label, settings, ackRev });
  };

  const apply = () => {
    if (!document.documentElement.dataset.ready || !Object.keys(pending).length) return;
    const saved = readSaved();
    applying = true;
    try {
      for (const field of panel.querySelectorAll('input[name], select[name]')) {
        const key = field.name;
        const value = pending[key] ?? saved[key] ?? defaults[key];
        if (value === undefined) continue;
        if (field.type === 'checkbox') field.checked = Boolean(value);
        else field.value = String(value);
      }
      panelSynced = true;
      for (const key of Object.keys(pending)) delete pending[key];
      panel.dispatchEvent(new Event('input', { bubbles: true }));
    } finally {
      applying = false;
    }
    report(true);
  };

  events.onopen = () => report(true);
  events.onmessage = (event) => {
    const data = JSON.parse(event.data);
    if (typeof data.__rev === 'number') ackRev = data.__rev;
    delete data.__rev;
    Object.assign(pending, data);
    if (document.documentElement.dataset.ready) apply();
    else report(true);
  };
  panel.addEventListener('input', () => {
    panelSynced = true;
    if (!applying) queueMicrotask(() => report(true));
  });
  addEventListener('storage', () => report(true));
  addEventListener('resize', () => queueMicrotask(() => report(true)));
  document.addEventListener('visibilitychange', () => {
    resetFps(true);
    report(true);
  });

  let raf = 0;
  const WINDOW = 0.35; // kroczące okno 0,35 s: odświeża wynik płynnie z klatki na klatkę przy każdej zmianie
  const MIN_FRAMES = 4;
  const tick = (now) => {
    raf = requestAnimationFrame(tick);
    if (!document.documentElement.dataset.ready || document.visibilityState === 'hidden') return;
    if (!prev) { prev = now; report(true); return; }
    const dt = (now - prev) / 1000;
    prev = now;
    if (dt <= 0 || dt > 0.5) { resetFps(true); return; }
    dts.push(dt);
    sum += dt;
    while (dts.length > MIN_FRAMES && sum - dts[0] >= WINDOW) sum -= dts.shift();
    if (dts.length >= MIN_FRAMES) currentFps = Math.round(dts.length / sum);
    report(false);
  };
  raf = requestAnimationFrame(tick);
  report(true);

  new MutationObserver((_, observer) => {
    if (!document.documentElement.dataset.ready) return;
    observer.disconnect();
    apply();
    report(true);
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-ready'] });
  addEventListener('pagehide', () => {
    cancelAnimationFrame(raf);
    events.close();
  }, { once: true });
})();
