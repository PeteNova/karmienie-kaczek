import { createInterface, emitKeypressEvents } from 'node:readline';

const help = `
  kaczki 1..5                 glosnosc 0..100
  natura tak/nie              pokaz tak/nie
  ekran tak/nie               grafika auto30/auto60/0..4
  status                      pomoc
  koniec

Przykład: kaczki 3
Grafika 0 oznacza najwyższą jakość. Pełny ekran jest domyślnie wyłączony (po „ekran tak” włączy się po kliknięciu w grę).`;

export const GRAPHICS_OPTIONS = [
  { value: 'auto60', label: 'Dopasuj do 60 kl./s' },
  { value: 'auto30', label: 'Dopasuj do 30 kl./s' },
  { value: '0', label: 'Najwyższa' },
  { value: '1', label: 'Wysoka' },
  { value: '2', label: 'Średnia' },
  { value: '3', label: 'Niska' },
  { value: '4', label: 'Najniższa' },
];

export const GRAPHICS_LABELS = Object.fromEntries(GRAPHICS_OPTIONS.map((o) => [o.value, o.label]));

export const DEFAULT_SETTINGS = {
  graphics: 'auto30',
  ducks: 5,
  volume: 0.7,
  ambient: true,
  demo: false,
  fullscreen: false,
};

export const MENU_ITEMS = [
  { id: 'graphics', label: 'Grafika', kind: 'submenu' },
  { id: 'ducks', label: 'Liczba kaczek', kind: 'number', min: 1, max: 5, step: 1 },
  { id: 'volume', label: 'Głośność', kind: 'percent', min: 0, max: 100, step: 5 },
  { id: 'ambient', label: 'Odgłosy natury', kind: 'toggle' },
  { id: 'demo', label: 'Pokaz po 20 s bezczynności', kind: 'toggle' },
  { id: 'fullscreen', label: 'Pełny ekran', kind: 'toggle' },
  { id: 'quit', label: 'Zakończ grę', kind: 'action' },
];

const ANSI_TOKEN = /(\x1b\[[0-9;]*[A-Za-z])/g;

export function stripAnsi(text) {
  return String(text).replace(ANSI_TOKEN, '');
}

/** Przycina wiersz do `maxCols - 1` widocznych znaków bez rozcinania kodów ANSI, żeby CMD nie zawijał linii. */
export function clipAnsi(text, maxCols = Infinity) {
  const str = String(text);
  if (!Number.isFinite(maxCols)) return str;
  const limit = Math.max(10, Math.floor(maxCols) - 1);
  if ([...stripAnsi(str)].length <= limit) return str;

  let visible = 0;
  let hasAnsi = false;
  let out = '';
  for (const part of str.split(ANSI_TOKEN)) {
    if (!part) continue;
    if (part.startsWith('\x1b[')) {
      hasAnsi = true;
      if (visible < limit) out += part;
      continue;
    }
    for (const ch of part) {
      if (visible >= limit) break;
      out += ch;
      visible++;
    }
    if (visible >= limit) break;
  }
  return hasAnsi ? `${out}\x1b[0m` : out;
}

let exitHooked = false;
function ensureCursorRestoreOnExit() {
  if (exitHooked) return;
  exitHooked = true;
  process.on('exit', () => {
    if (process.stdout.isTTY) process.stdout.write('\x1b[?25h\x1b[0m');
  });
}

export function command(line) {
  const [name, value, extra] = line.trim().toLowerCase().normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').replaceAll('ł', 'l').split(/\s+/);
  if (!value || extra) return null;
  if (name === 'kaczki' && /^[1-5]$/.test(value)) return { ducks: Number(value) };
  if (name === 'glosnosc' && /^(100|[0-9]{1,2})$/.test(value)) return { volume: Number(value) / 100 };
  if (name === 'grafika' && /^(auto30|auto60|[0-4])$/.test(value)) return { graphics: value };
  const flags = new Map([['natura', 'ambient'], ['pokaz', 'demo'], ['ekran', 'fullscreen']]);
  if (flags.has(name) && ['tak', 'nie'].includes(value)) return { [flags.get(name)]: value === 'tak' };
  return null;
}

export function formatStatus(info, color = false, maxCols = Infinity) {
  const limit = Number.isFinite(maxCols) ? Math.max(10, Math.floor(maxCols) - 1) : Infinity;
  if (!info) {
    const plain = 'Status: oczekiwanie na grę...'.slice(0, limit);
    return color && plain.startsWith('Status:') ? plain.replace('Status:', '\x1b[36mStatus:\x1b[0m') : plain;
  }
  const mode = info.graphics || 'auto30';
  const label = info.label || GRAPHICS_LABELS[mode] || '';
  let fps;
  if (info.state === 'waiting') fps = 'oczekiwanie na grę...';
  else if (info.state === 'loading') fps = info.file ? `wczytywanie (${info.file})...` : 'wczytywanie...';
  else if (info.state === 'hidden') fps = 'karta w tle';
  else fps = Number.isFinite(info.fps) && info.fps > 0 ? `${Math.round(info.fps)} kl./s` : 'pomiar...';

  const fullSize = info.width && info.height ? ` | obraz ${info.width}x${info.height}` : '';
  const shortSize = info.width && info.height ? ` | ${info.width}x${info.height}` : '';
  const fullGfx = label ? `${mode} (${label})` : mode;

  // Pilnujemy, żeby linia statusu nigdy nie zawinęła się na dwa wiersze w węższym oknie CMD.
  const fullPlain = `Status: ${fps}${fullSize} | grafika: ${fullGfx}`;
  if (fullPlain.length <= limit) {
    if (!color) return fullPlain;
    return `\x1b[36mStatus:\x1b[0m \x1b[33m${fps}\x1b[0m${fullSize} | grafika: \x1b[32m${fullGfx}\x1b[0m`;
  }
  const mediumPlain = `Status: ${fps}${fullSize} | grafika: ${mode}`;
  if (mediumPlain.length <= limit) {
    if (!color) return mediumPlain;
    return `\x1b[36mStatus:\x1b[0m \x1b[33m${fps}\x1b[0m${fullSize} | grafika: \x1b[32m${mode}\x1b[0m`;
  }
  const compactPlain = `Status: ${fps}${shortSize} | grafika: ${mode}`;
  if (compactPlain.length <= limit) {
    if (!color) return compactPlain;
    return `\x1b[36mStatus:\x1b[0m \x1b[33m${fps}\x1b[0m${shortSize} | grafika: \x1b[32m${mode}\x1b[0m`;
  }
  if (info.state === 'loading' && info.file) {
    const shortLoad = `Status: wczytywanie... | grafika: ${mode}`;
    if (shortLoad.length <= limit) {
      return color ? `\x1b[36mStatus:\x1b[0m \x1b[33mwczytywanie...\x1b[0m | grafika: \x1b[32m${mode}\x1b[0m` : shortLoad;
    }
  }
  const sliced = compactPlain.slice(0, limit);
  return color && sliced.startsWith('Status:') ? sliced.replace('Status:', '\x1b[36mStatus:\x1b[0m') : sliced;
}

export function sanitizeMenuSettings(raw = {}, fallback = DEFAULT_SETTINGS) {
  const d = raw && typeof raw === 'object' ? raw : {};
  const gfx = Object.hasOwn(GRAPHICS_LABELS, String(d.graphics)) ? String(d.graphics) : fallback.graphics;
  const num = (v, min, max, fb) => {
    const n = typeof v === 'number' ? v : (typeof v === 'string' && v !== '' ? Number(v) : NaN);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fb;
  };
  const flag = (v, fb) => (typeof v === 'boolean' ? v : fb);
  return {
    graphics: gfx,
    ducks: Math.round(num(d.ducks, 1, 5, fallback.ducks)),
    volume: Math.round(num(d.volume, 0, 1, fallback.volume) * 100) / 100,
    ambient: flag(d.ambient, fallback.ambient),
    demo: flag(d.demo, fallback.demo),
    fullscreen: flag(d.fullscreen, fallback.fullscreen),
  };
}

export function createMenuState(initial = {}) {
  return {
    view: 'main', // 'main' | 'graphics' | 'edit'
    cursor: 0,
    subCursor: 0,
    editKey: null,
    draftValue: null,
    settings: sanitizeMenuSettings(initial.settings),
    url: initial.url || '',
    notice: initial.notice || '',
  };
}

/** Aktualizuje ustawienia z raportu przeglądarki, chroniąc pole będące właśnie w trakcie edycji. */
export function syncMenuSettings(state, incoming) {
  if (!incoming || typeof incoming !== 'object') return state;
  const merged = sanitizeMenuSettings(incoming, state.settings);
  if (state.view === 'edit' && state.editKey) {
    merged[state.editKey] = state.settings[state.editKey];
  }
  const same = Object.keys(merged).every((k) => merged[k] === state.settings[k]);
  return same ? state : { ...state, settings: merged };
}

function normalizeKey(key, str = '') {
  if (typeof key === 'string') return key;
  if (str === '\u0003' || (key?.ctrl && key?.name === 'c')) return 'ctrl+c';
  if (key?.name === 'return' || key?.name === 'enter') return 'return';
  if (key?.name === 'escape') return 'escape';
  if (key?.name === 'up' || key?.name === 'down' || key?.name === 'left' || key?.name === 'right') return key.name;
  return '';
}

/** Czysta maszyna stanów menu: klawisz -> { state, patch, quit }. Samo chodzenie strzałkami nigdy nie zwraca patcha. */
export function stepMenu(state, key, str = '') {
  const k = normalizeKey(key, str);
  if (k === 'ctrl+c') return { state, patch: null, quit: true };

  if (state.view === 'main') {
    if (k === 'up') {
      const cursor = (state.cursor - 1 + MENU_ITEMS.length) % MENU_ITEMS.length;
      return { state: { ...state, cursor }, patch: null, quit: false };
    }
    if (k === 'down') {
      const cursor = (state.cursor + 1) % MENU_ITEMS.length;
      return { state: { ...state, cursor }, patch: null, quit: false };
    }
    if (k === 'return') {
      const item = MENU_ITEMS[state.cursor];
      if (!item) return { state, patch: null, quit: false };
      if (item.id === 'quit') return { state, patch: null, quit: true };
      if (item.kind === 'submenu') {
        const idx = Math.max(0, GRAPHICS_OPTIONS.findIndex((o) => o.value === state.settings.graphics));
        return { state: { ...state, view: 'graphics', subCursor: idx, notice: '' }, patch: null, quit: false };
      }
      if (item.kind === 'number') {
        return {
          state: { ...state, view: 'edit', editKey: item.id, draftValue: state.settings[item.id], notice: '' },
          patch: null,
          quit: false,
        };
      }
      if (item.kind === 'percent') {
        return {
          state: { ...state, view: 'edit', editKey: item.id, draftValue: Math.round(state.settings[item.id] * 100), notice: '' },
          patch: null,
          quit: false,
        };
      }
      if (item.kind === 'toggle') {
        const patch = { [item.id]: !state.settings[item.id] };
        return { state: { ...state, settings: { ...state.settings, ...patch } }, patch, quit: false };
      }
    }
    return { state, patch: null, quit: false };
  }

  if (state.view === 'graphics') {
    if (k === 'up') {
      const subCursor = (state.subCursor - 1 + GRAPHICS_OPTIONS.length) % GRAPHICS_OPTIONS.length;
      return { state: { ...state, subCursor }, patch: null, quit: false };
    }
    if (k === 'down') {
      const subCursor = (state.subCursor + 1) % GRAPHICS_OPTIONS.length;
      return { state: { ...state, subCursor }, patch: null, quit: false };
    }
    if (k === 'escape') {
      return { state: { ...state, view: 'main', notice: 'Anulowano zmianę.' }, patch: null, quit: false };
    }
    if (k === 'return') {
      const chosen = (GRAPHICS_OPTIONS[state.subCursor] ?? GRAPHICS_OPTIONS[1]).value;
      const patch = { graphics: chosen };
      return {
        state: { ...state, view: 'main', settings: { ...state.settings, graphics: chosen } },
        patch,
        quit: false,
      };
    }
    return { state, patch: null, quit: false };
  }

  if (state.view === 'edit') {
    const item = MENU_ITEMS.find((m) => m.id === state.editKey);
    if (!item) return { state: { ...state, view: 'main', editKey: null, draftValue: null }, patch: null, quit: false };
    if (k === 'left' || k === 'down') {
      const draftValue = Math.max(item.min, state.draftValue - item.step);
      return { state: { ...state, draftValue }, patch: null, quit: false };
    }
    if (k === 'right' || k === 'up') {
      const draftValue = Math.min(item.max, state.draftValue + item.step);
      return { state: { ...state, draftValue }, patch: null, quit: false };
    }
    if (k === 'escape') {
      return {
        state: { ...state, view: 'main', editKey: null, draftValue: null, notice: 'Anulowano zmianę.' },
        patch: null,
        quit: false,
      };
    }
    if (k === 'return') {
      const value = item.kind === 'percent' ? Math.round(state.draftValue) / 100 : state.draftValue;
      const patch = { [item.id]: value };
      return {
        state: { ...state, view: 'main', editKey: null, draftValue: null, settings: { ...state.settings, ...patch } },
        patch,
        quit: false,
      };
    }
  }

  return { state, patch: null, quit: false };
}

function formatMainItem(item, index, state, color, compact) {
  const s = state.settings;
  const active = index === state.cursor;
  const editing = active && state.view === 'edit' && state.editKey === item.id;
  const pointer = active ? '❯ ' : '  ';

  if (item.id === 'quit') {
    return color && active ? `\x1b[1;36m${pointer}${item.label}\x1b[0m` : `${pointer}${item.label}`;
  }

  const labelPart = compact ? `${item.label}: ` : item.label.padEnd(28);
  const head = color && active ? `\x1b[1;36m${pointer}${labelPart}\x1b[0m` : `${pointer}${labelPart}`;

  let plainVal = '';
  let colorVal = '';
  if (item.id === 'graphics') {
    const desc = GRAPHICS_LABELS[s.graphics] || '';
    plainVal = compact || !desc ? s.graphics : `${s.graphics} — ${desc}`;
    colorVal = active ? `\x1b[32m${plainVal}\x1b[0m` : plainVal;
  } else if (item.id === 'ducks') {
    plainVal = editing ? `◄ ${state.draftValue} ►` : String(s.ducks);
    colorVal = editing ? `\x1b[1;33m${plainVal}\x1b[0m` : (active ? `\x1b[32m${plainVal}\x1b[0m` : plainVal);
  } else if (item.id === 'volume') {
    plainVal = editing ? `◄ ${state.draftValue}% ►` : `${Math.round(s.volume * 100)}%`;
    colorVal = editing ? `\x1b[1;33m${plainVal}\x1b[0m` : (active ? `\x1b[32m${plainVal}\x1b[0m` : plainVal);
  } else if (item.id === 'fullscreen') {
    const yn = s.fullscreen ? 'Tak' : 'Nie';
    const note = compact ? ' (po kliknięciu)' : ' (aktywuje się po kliknięciu w grę)';
    plainVal = `${yn}${note}`;
    const ynCol = s.fullscreen ? '\x1b[32mTak\x1b[0m' : '\x1b[90mNie\x1b[0m';
    colorVal = `${ynCol}\x1b[90m${note}\x1b[0m`;
  } else if (item.kind === 'toggle') {
    const on = Boolean(s[item.id]);
    plainVal = on ? 'Tak' : 'Nie';
    colorVal = on ? '\x1b[32mTak\x1b[0m' : '\x1b[90mNie\x1b[0m';
  }

  return color ? `${head}${colorVal}` : `${head}${plainVal}`;
}

function formatGraphicsItem(option, index, state, color, compact) {
  const selected = index === state.subCursor;
  const current = option.value === state.settings.graphics;
  const pointer = selected ? '❯ ' : '  ';
  const code = compact ? option.value : option.value.padEnd(6);
  const tag = current ? '  (aktywny)' : '';
  if (!color) return `${pointer}${code} — ${option.label}${tag}`;
  if (selected) {
    return `\x1b[1;36m${pointer}${code} — ${option.label}\x1b[0m${current ? '\x1b[32m  (aktywny)\x1b[0m' : ''}`;
  }
  if (current) return `${pointer}\x1b[32m${code} — ${option.label}  (aktywny)\x1b[0m`;
  return `${pointer}${code} — ${option.label}`;
}

/** Buduje tablicę wierszy stałego ekranu CMD (wiersz 1 to zawsze pasek statusu / FPS). */
export function renderMenuLines(state, statusInfo, { color = false, maxCols = 80, maxRows = 24 } = {}) {
  const cols = Number.isFinite(maxCols) ? maxCols : 80;
  const compact = cols < 64;
  const ruleLen = Math.min(72, Math.max(10, Math.floor(cols) - 1));
  const rule = color ? `\x1b[90m${'─'.repeat(ruleLen)}\x1b[0m` : '─'.repeat(ruleLen);

  const statusLine = formatStatus(statusInfo, color, maxCols);
  const titleText = color ? '\x1b[1mDuck Feeding Simulator\x1b[0m' : 'Duck Feeding Simulator';
  const urlText = state.url ? (color ? `  •  \x1b[36m${state.url}\x1b[0m` : `  •  ${state.url}`) : '';
  const headerLine = clipAnsi(`${titleText}${urlText}`, maxCols);

  const topLine = state.view === 'graphics'
    ? clipAnsi(color ? '\x1b[1;36mWybierz tryb grafiki:\x1b[0m' : 'Wybierz tryb grafiki:', maxCols)
    : rule;

  const bodyLines = state.view === 'graphics'
    ? GRAPHICS_OPTIONS.map((opt, i) => clipAnsi(formatGraphicsItem(opt, i, state, color, compact), maxCols))
    : MENU_ITEMS.map((item, i) => clipAnsi(formatMainItem(item, i, state, color, compact), maxCols));

  let legend;
  if (state.view === 'graphics') legend = '↑/↓ wybór • Enter zatwierdź • Esc wróć';
  else if (state.view === 'edit') legend = '←/→ zmień • Enter zatwierdź • Esc anuluj';
  else legend = MENU_ITEMS[state.cursor]?.id === 'quit' ? '↑/↓ wybór • Enter zakończ' : '↑/↓ wybór • Enter zmień';

  const footerRaw = state.notice
    ? (color
      ? `\x1b[90m${legend}  |\x1b[0m  \x1b[33m${state.notice}\x1b[0m`
      : `${legend}  |  ${state.notice}`)
    : (color ? `\x1b[90m${legend}\x1b[0m` : legend);
  const footerLine = clipAnsi(footerRaw, maxCols);

  const all = [statusLine, headerLine, topLine, ...bodyLines, rule, footerLine];
  if (!Number.isFinite(maxRows) || maxRows >= all.length) return all;

  // W bardzo niskim oknie CMD wiersz 1 (FPS) zostaje na szczycie, a okno listy śledzi aktywny kursor bez przewijania ekranu.
  const rows = Math.max(1, Math.floor(maxRows));
  if (rows < 4) return all.slice(0, rows);
  const avail = rows - 2;
  const activeIdx = state.view === 'graphics' ? state.subCursor : state.cursor;
  const start = Math.max(0, Math.min(bodyLines.length - avail, activeIdx - Math.floor(avail / 2)));
  return [statusLine, ...bodyLines.slice(start, start + avail), footerLine];
}

/** Wybór pozycji z listy strzałkami ↑/↓ i klawiszem Enter (np. wybór wersji gry na starcie). */
export function selectFromList(question, items) {
  ensureCursorRestoreOnExit();
  emitKeypressEvents(process.stdin);
  let cursor = 0;

  const draw = (clearAll = false) => {
    const maxCols = process.stdout.columns || 80;
    const ruleLen = Math.min(64, Math.max(10, maxCols - 1));
    const lines = [
      clipAnsi('\x1b[1mDuck Feeding Simulator\x1b[0m', maxCols),
      clipAnsi(question, maxCols),
      clipAnsi(`\x1b[90m${'─'.repeat(ruleLen)}\x1b[0m`, maxCols),
      ...items.map((item, i) => clipAnsi(
        i === cursor ? `\x1b[1;36m❯ ${item.label}\x1b[0m` : `  ${item.label}`,
        maxCols,
      )),
      clipAnsi(`\x1b[90m${'─'.repeat(ruleLen)}\x1b[0m`, maxCols),
      clipAnsi('\x1b[90m↑/↓ wybór • Enter uruchom • Ctrl+C wyjdź\x1b[0m', maxCols),
    ];
    const maxRows = process.stdout.rows || 24;
    const visible = lines.length <= maxRows ? lines : [
      lines[0],
      lines[1],
      ...lines.slice(3, 3 + items.length).slice(
        Math.max(0, Math.min(items.length - Math.max(1, maxRows - 3), cursor - Math.floor((maxRows - 3) / 2))),
        Math.max(0, Math.min(items.length - Math.max(1, maxRows - 3), cursor - Math.floor((maxRows - 3) / 2))) + Math.max(1, maxRows - 3),
      ),
      lines.at(-1),
    ].slice(0, maxRows);
    const body = visible.map((l) => `\x1b[2K${l}`).join('\n');
    process.stdout.write(`${clearAll ? '\x1b[2J\x1b[3J' : ''}\x1b[?25l\x1b[1;1H${body}\x1b[J`);
  };

  return new Promise((resolve) => {
    const onResize = () => draw(true);
    const cleanup = () => {
      process.stdin.off('keypress', onKeypress);
      process.stdout.off('resize', onResize);
      if (process.stdin.isTTY) process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdout.write('\x1b[?25h');
    };
    const onKeypress = (str, key) => {
      const k = normalizeKey(key, str);
      if (k === 'ctrl+c') {
        cleanup();
        process.stdout.write('\n');
        process.exit(0);
      }
      if (k === 'up') {
        cursor = (cursor - 1 + items.length) % items.length;
        draw(false);
      } else if (k === 'down') {
        cursor = (cursor + 1) % items.length;
        draw(false);
      } else if (k === 'return') {
        cleanup();
        process.stdout.write('\n');
        resolve(items[cursor].value);
      }
    };

    process.stdout.on('resize', onResize);
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.on('keypress', onKeypress);
    draw(true);
  });
}

function setWindowTitle(enabled, info) {
  if (!enabled) return;
  let stateText = '';
  if (info) {
    if (info.state === 'waiting') stateText = 'oczekiwanie...';
    else if (info.state === 'loading') stateText = 'wczytywanie...';
    else if (info.state === 'hidden') stateText = 'w tle';
    else stateText = `${info.fps > 0 ? Math.round(info.fps) : '–'} kl./s`;
  }
  const text = info
    ? `Duck Feeding Simulator — ${stateText} | grafika: ${info.graphics || 'auto30'}`
    : 'Duck Feeding Simulator';
  process.stdout.write(`\x1b]0;${text}\x07`);
}

function fallbackLineTerminal(server, shared) {
  const { clients, changes, send, getLatest, setLatest, nextRev } = shared;
  const cli = createInterface({ input: process.stdin, output: process.stdout, prompt: 'kaczki> ' });
  console.log(help);
  cli.prompt();

  const log = (message) => {
    console.log(message);
    cli.prompt(true);
  };

  cli.on('line', (line) => {
    const text = line.trim().toLowerCase();
    if (text === 'koniec') {
      cli.close();
      process.stdin.pause();
      for (const res of clients) res.end();
      clients.clear();
      server.close();
      server.closeAllConnections?.();
      return;
    }
    if (text === 'status') return log(formatStatus(getLatest(), false));
    const patch = command(text);
    if (!patch) return log(text && text !== 'pomoc' ? 'Nieznane polecenie lub wartość. Wpisz pomoc.' : help);
    const rev = nextRev();
    Object.assign(changes, patch);
    if (patch.graphics) {
      const cur = getLatest();
      setLatest({
        ...(cur ?? { state: clients.size ? 'live' : 'waiting', fps: 0, width: 0, height: 0 }),
        graphics: patch.graphics,
        label: GRAPHICS_LABELS[patch.graphics] || '',
      });
    }
    for (const res of clients) send(res, { ...patch, __rev: rev });
    log(clients.size ? 'Wysłano do gry.' : 'Ustawienie czeka na połączenie z grą.');
  });

  return {
    onStatus() {},
    onLoadingFile() {},
    log,
  };
}

export function terminal(server, options = {}) {
  const clients = new Set();
  const changes = {};
  let rev = 0;
  let latest = null;
  let loadingFileName = '';
  const send = (res, patch) => res.write('data: ' + JSON.stringify(patch) + '\n\n');

  const interactive = Boolean(
    process.stdin.isTTY && process.stdout.isTTY && typeof process.stdin.setRawMode === 'function',
  );

  let controller;
  if (!interactive) {
    controller = fallbackLineTerminal(server, {
      clients,
      changes,
      send,
      getLatest: () => latest,
      setLatest: (v) => { latest = v; },
      nextRev: () => ++rev,
    });
  } else {
    ensureCursorRestoreOnExit();
    emitKeypressEvents(process.stdin);
    let menu = createMenuState({ url: options.url || '' });
    let lastStatusLine = '';
    let closed = false;

    const effectiveStatus = () => {
      const gfx = menu.settings.graphics || latest?.graphics || 'auto30';
      const label = GRAPHICS_LABELS[gfx] || latest?.label || '';
      if (latest) {
        const state = latest.state || 'live';
        return { ...latest, state, file: state === 'loading' ? loadingFileName : '', graphics: gfx, label };
      }
      if (loadingFileName) {
        return { state: 'loading', file: loadingFileName, fps: 0, width: 0, height: 0, graphics: gfx, label };
      }
      if (changes.graphics) {
        return { state: 'waiting', fps: 0, width: 0, height: 0, graphics: gfx, label };
      }
      return null;
    };

    /** Atomowa podmiana wyłącznie wiersza 1 (paska FPS / ładowania) bez dotykania menu poniżej. */
    const drawStatusOnly = () => {
      if (closed) return;
      const maxCols = process.stdout.columns || 80;
      const line = formatStatus(effectiveStatus(), true, maxCols);
      if (line === lastStatusLine) return;
      lastStatusLine = line;
      process.stdout.write(`\x1b[?25l\x1b[1;1H\x1b[2K${line}`);
    };

    const drawFull = (clearAll = false) => {
      if (closed) return;
      const maxCols = process.stdout.columns || 80;
      const maxRows = process.stdout.rows || 24;
      const lines = renderMenuLines(menu, effectiveStatus(), { color: true, maxCols, maxRows });
      lastStatusLine = lines[0] || '';
      const body = lines.map((l) => `\x1b[2K${l}`).join('\n');
      process.stdout.write(`${clearAll ? '\x1b[2J\x1b[3J' : ''}\x1b[?25l\x1b[1;1H${body}\x1b[J`);
    };

    const onResize = () => drawFull(true);

    const shutdown = () => {
      if (closed) return;
      closed = true;
      process.stdin.off('keypress', onKeypress);
      process.stdout.off('resize', onResize);
      if (process.stdin.isTTY) process.stdin.setRawMode(false);
      process.stdin.pause();
      setWindowTitle(true, null);
      process.stdout.write('\x1b[2J\x1b[1;1H\x1b[?25h\x1b[0m');
      for (const res of clients) res.end();
      clients.clear();
      server.close();
      server.closeAllConnections?.();
    };

    const onKeypress = (str, key) => {
      const result = stepMenu(menu, key, str);
      menu = result.state;
      if (result.quit) {
        shutdown();
        return;
      }
      if (result.patch) {
        rev++;
        Object.assign(changes, result.patch);
        for (const res of clients) send(res, { ...result.patch, __rev: rev });
        menu = {
          ...menu,
          notice: clients.size ? 'Wysłano do gry.' : 'Czeka na połączenie z grą.',
        };
        setWindowTitle(true, effectiveStatus());
      }
      drawFull(false);
    };

    process.stdout.on('resize', onResize);
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.on('keypress', onKeypress);
    drawFull(true);

    controller = {
      onStatus() {
        const prev = menu;
        if (latest?.settings) {
          const incoming = (latest.ackRev ?? 0) >= rev ? latest.settings : { ...latest.settings, ...changes };
          menu = syncMenuSettings(menu, incoming);
        }
        setWindowTitle(true, effectiveStatus());
        if (menu !== prev) drawFull(false);
        else drawStatusOnly();
      },
      onLoadingFile() {
        drawStatusOnly();
      },
      log(message) {
        menu = { ...menu, notice: stripAnsi(message).trim() };
        drawFull(false);
      },
    };
  }

  return {
    connect(res) {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
      res.write(': kaczki\n\n');
      clients.add(res);
      if (Object.keys(changes).length) send(res, { ...changes, __rev: rev });
      res.on('close', () => {
        clients.delete(res);
        if (!clients.size) {
          latest = null;
          loadingFileName = '';
          if (interactive) setWindowTitle(true, null);
          controller.onStatus();
        }
      });
    },
    status(info) {
      if (info?.state === 'live' || info?.state === 'hidden') loadingFileName = '';
      latest = info;
      controller.onStatus();
    },
    loadingFile(name) {
      if (!latest || latest.state === 'loading') {
        loadingFileName = name;
        controller.onLoadingFile();
      }
    },
    log: (msg) => controller.log(msg),
  };
}
