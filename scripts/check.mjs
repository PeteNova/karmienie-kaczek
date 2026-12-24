// Bramka i pomiary w Chrome/Edge bez okna (CDP, bez dodatkowych pakietów).
// Wymaga działającego serwera deweloperskiego: npm run dev
// Użycie: node scripts/check.mjs [folder-na-zrzuty]
// OFFLINE=1: tylko wersja produkcyjna (najpierw npm run build): instalacja i start bez serwera.
// FUZZ=1: tylko bramka etapu 4 (2 minuty losowego wejścia i ustawienia rodzica).
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const URL_ = process.env.GAME_URL ?? 'http://localhost:5173/';
const OUT = process.argv[2] ?? 'shots';
const browser = [
  process.env.CHROME,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find((p) => p && existsSync(p));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let port = 9333;
let child;
let profile;
let socket;
let id = 0;
const waiting = new Map();
const errors = [];
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const n = ++id;
  const timer = setTimeout(() => reject(new Error(`limit czasu: ${method} ${params.expression ?? ''}`)), 30000);
  waiting.set(n, { resolve: (v) => { clearTimeout(timer); resolve(v); }, reject: (e) => { clearTimeout(timer); reject(e); } });
  socket.send(JSON.stringify({ id: n, method, params }));
});
const run = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description);
  return r.result.value;
};

async function connect() {
  for (let i = 0; i < 100; i++) {
    try {
      const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      const page = pages.find((p) => p.type === 'page');
      socket = new WebSocket(page.webSocketDebuggerUrl);
      await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
      socket.onmessage = ({ data }) => {
        const m = JSON.parse(data);
        if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description);
        if (m.method === 'Runtime.consoleAPICalled' && /Context (Lost|Restored)/.test(m.params.args[0]?.value ?? '')) errors.push(m.params.args[0].value);
        if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
        const w = waiting.get(m.id);
        if (!w) return;
        waiting.delete(m.id);
        if (m.error) w.reject(new Error(m.error.message));
        else w.resolve(m.result);
      };
      return;
    } catch {
      await sleep(200);
    }
  }
  throw new Error('brak połączenia z przeglądarką');
}

async function open() {
  port += 1; // nowy port: poprzednia przeglądarka może jeszcze go trzymać
  profile = mkdtempSync(join(tmpdir(), 'kaczki-'));
  child = spawn(browser, [
    '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
    '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu', '--no-first-run', 'about:blank',
  ], { stdio: 'ignore' });
  await connect();
  await send('Page.enable');
  await send('Runtime.enable');
}

async function close() {
  socket?.close();
  waiting.clear();
  if (child && child.exitCode === null) {
    const gone = new Promise((r) => child.once('exit', r));
    child.kill();
    await Promise.race([gone, sleep(5000)]);
  }
  await sleep(500);
  try { rmSync(profile, { recursive: true, force: true, maxRetries: 5 }); } catch { /* profil jeszcze zajęty */ }
}

let retries = 0;
/** Świeża przeglądarka na scenariusz; zawieszenie powtarzamy raz i wypisujemy. */
async function scenario(label, body) {
  for (let attempt = 1; ; attempt++) {
    try {
      await open();
      return await body();
    } catch (e) {
      if (attempt > 1) throw e;
      retries++;
      console.log(`POWTÓRKA (${label}): ${e.message}`);
    } finally {
      await close();
    }
  }
}

async function load(width, height) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  const start = Date.now();
  await send('Page.navigate', { url: URL_ });
  await sleep(500);
  while (Date.now() - start < 90000) {
    if (await run('!!window.game && window.game.frames() > 10')) {
      console.log(`  wczytanie: ${((Date.now() - start) / 1000).toFixed(1)} s`);
      return;
    }
    await sleep(200);
  }
  const state = await run(`JSON.stringify({ gra: !!window.game, klatki: window.game?.frames(),
    pliki: performance.getEntriesByType('resource').filter(r => r.name.includes('/assets/')).map(r => [r.name.split('/').pop(), Math.round(r.responseEnd)]) })`);
  throw new Error(`gra się nie wczytała w 90 s: ${state}`);
}

async function shot(name) {
  const { data } = await send('Page.captureScreenshot', { format: 'jpeg', quality: 90 });
  writeFileSync(join(OUT, `${name}.jpg`), Buffer.from(data, 'base64'));
}

const mouse = (type, x, y, extra = {}) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1, ...extra });
/** Tyle trzeba przytrzymać pełny kubek, żeby się z niego wysypało. */
const HOLD = 1600;
const key = async (code, keyName, vk) => {
  await send('Input.dispatchKeyEvent', { type: 'keyDown', code, key: keyName, windowsVirtualKeyCode: vk });
  await sleep(HOLD);
  await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: keyName, windowsVirtualKeyCode: vk });
};

// Jedno przytrzymanie na tryb; (x, y) w ułamkach ekranu, także poza stawem.
const MODES = {
  dotyk: async (w, h) => {
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: w * 0.7, y: h * 0.6 }] });
    await sleep(HOLD);
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  },
  rysik: async (w, h) => {
    await mouse('mousePressed', w * 0.3, h * 0.65, { pointerType: 'pen', force: 0.8 });
    await sleep(HOLD);
    await mouse('mouseReleased', w * 0.3, h * 0.65, { pointerType: 'pen' });
  },
  mysz_przy_krawedzi: async (w) => {
    await mouse('mousePressed', w * 0.9, 5);
    await sleep(HOLD);
    await mouse('mouseReleased', w * 0.9, 5);
  },
  klawisz_litera: () => key('KeyK', 'k', 75),
  spacja: () => key('Space', ' ', 32),
  strzalki_i_spacja: async () => {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'ArrowRight', key: 'ArrowRight', windowsVirtualKeyCode: 39 });
    await sleep(600);
    await send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'ArrowRight', key: 'ArrowRight', windowsVirtualKeyCode: 39 });
    await key('Space', ' ', 32);
  },
};

const fps = () => run(`(async () => { const a = game.frames(), t = performance.now();
  await new Promise(r => setTimeout(r, 5000));
  return +((game.frames() - a) / (performance.now() - t) * 1000).toFixed(1); })()`);

/** Losowe klawisze, kliknięcia, przeciąganie, wiele palców, kółko, rogi ekranu. */
async function fuzz(seconds) {
  const w = 1366, h = 768, end = Date.now() + seconds * 1000;
  const rand = (n) => Math.floor(Math.random() * n);
  const point = () => ({ x: rand(w), y: rand(h) });
  const keys = [['KeyA', 'a', 65], ['Space', ' ', 32], ['Enter', 'Enter', 13], ['ArrowLeft', 'ArrowLeft', 37],
    ['ArrowUp', 'ArrowUp', 38], ['Escape', 'Escape', 27], ['Tab', 'Tab', 9], ['Digit0', '0', 48], ['Backspace', 'Backspace', 8]];
  let actions = 0;
  while (Date.now() < end) {
    const kind = rand(6);
    const { x, y } = point();
    if (kind === 0) {
      for (let i = rand(6); i >= 0; i--) {
        const [code, keyName, vk] = keys[rand(keys.length)];
        await send('Input.dispatchKeyEvent', { type: 'keyDown', code, key: keyName, windowsVirtualKeyCode: vk, modifiers: rand(8) === 0 ? 2 : 0 });
        if (rand(5)) await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: keyName, windowsVirtualKeyCode: vk });
      }
    } else if (kind === 1) {
      const button = ['left', 'right', 'middle'][rand(3)];
      await mouse('mousePressed', x, y, { button, clickCount: 1 + rand(2) });
      for (let i = 0; i < rand(8); i++) await mouse('mouseMoved', rand(w), rand(h), { button, buttons: 1 });
      await mouse('mouseReleased', x, y, { button });
    } else if (kind === 2) {
      const touchPoints = Array.from({ length: 1 + rand(5) }, (_, id) => ({ ...point(), id }));
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints });
      await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: touchPoints.map((p) => ({ ...point(), id: p.id })) });
      await send('Input.dispatchTouchEvent', { type: rand(5) ? 'touchEnd' : 'touchCancel', touchPoints: [] });
    } else if (kind === 3) {
      await mouse('mouseWheel', x, y, { deltaX: rand(400) - 200, deltaY: rand(800) - 400, modifiers: rand(2) ? 2 : 0 });
    } else if (kind === 4) {
      await mouse('mousePressed', w - 1 - rand(100), rand(100));
      await sleep(rand(20) === 0 ? 3200 : rand(200));
      await mouse('mouseReleased', w - 20, 20);
    } else {
      await mouse('mousePressed', x, y, { pointerType: 'pen', force: Math.random() });
      await mouse('mouseReleased', x, y, { pointerType: 'pen' });
    }
    actions++;
    await sleep(rand(120));
  }
  return actions;
}

async function gate4() {
  await load(1366, 768);
  // Róg przytrzymany 3 s otwiera ustawienia.
  await mouse('mousePressed', 1340, 20);
  await sleep(3300);
  await mouse('mouseReleased', 1340, 20);
  const opened = await run('game.panel.open()');
  await shot('ustawienia');
  await run(`document.querySelector('#parent button').click()`);
  const before = await run('game.flock.eaten');
  const actions = await fuzz(120);
  await run(`document.getElementById('parent').close()`);
  await sleep(3000);
  const frames = await run('game.frames()');
  await sleep(1000);
  const alive = (await run('game.frames()')) - frames;
  const eaten = await run('game.flock.eaten');
  await MODES.spacja();
  await sleep(4000);
  const after = await run('game.flock.eaten');
  const state = await run(`JSON.stringify({ dzwiek: game.sound.state, pliki: game.sound.loaded, ziarna: game.food.pellets.length,
    przewiniecie: scrollX + scrollY, skala: visualViewport.scale, pelnyEkran: !!document.fullscreenElement })`);
  console.log(`ustawienia z rogu: ${opened} | akcje: ${actions} | zjedzone: ${eaten - before} | klatki w 1 s: ${alive} | karmi po teście: ${after > eaten} | ${state}`);
  return opened && alive > 10 && after > eaten && JSON.parse(state).pliki === 9;
}

/** Wczytuje zbudowaną grę, wyłącza serwer i wczytuje jeszcze raz z pamięci przeglądarki. */
async function offline() {
  const url = 'http://localhost:4173/';
  const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', '4173', '--strictPort'], { stdio: 'ignore' });
  const ready = async () => {
    for (let i = 0; i < 150; i++) {
      if (await run(`document.documentElement.dataset.ready === '1'`).catch(() => false)) return true;
      await sleep(200);
    }
    return false;
  };
  try {
    for (let i = 0; i < 50 && !(await fetch(url).then((r) => r.ok, () => false)); i++) await sleep(200);
    await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url });
    const start = Date.now();
    const online = await ready();
    console.log(`pierwsze wczytanie wersji produkcyjnej: ${((Date.now() - start) / 1000).toFixed(1)} s`);
    await run('navigator.serviceWorker.ready.then(() => true)');
    const cached = await run(`(async () => { let n = 0; for (const k of await caches.keys()) n += (await (await caches.open(k)).keys()).length; return n; })()`);
    const gone = new Promise((r) => server.once('exit', r));
    server.kill();
    await gone;
    const down = await fetch(url).then(() => false, () => true);
    await run(`delete document.documentElement.dataset.ready`);
    await send('Page.reload');
    await sleep(1000);
    const works = await ready();
    await MODES.spacja();
    await sleep(1500);
    await shot('offline');
    console.log(`online: ${online} | w pamięci: ${cached} plików | serwer wyłączony: ${down} | start offline: ${works}`);
    return online && down && works;
  } finally {
    server.kill();
  }
}

const SIZES = [[1366, 768], [1920, 1080], [768, 1024]];
try {
  mkdirSync(OUT, { recursive: true });
  let failed = false;
  let gpu = '';
  if (process.env.OFFLINE) {
    await scenario('offline', async () => { failed = !(await offline()); });
  }
  if (process.env.FUZZ) {
    await scenario('etap 4', async () => { failed = !(await gate4()); });
  }
  if (process.env.SHOT_ONLY) {
    await scenario('podgląd', async () => {
      await load(1366, 768);
      await sleep(1500);
      await shot('podglad');
      console.log('trójkąty:', await run('game.renderer.info.render.triangles'), 'wywołania:', await run('game.renderer.info.render.calls'));
    });
  }
  for (const [name, act] of process.env.SHOT_ONLY || process.env.FUZZ || process.env.OFFLINE ? [] : Object.entries(MODES)) {
    await scenario(name, async () => {
      await load(1366, 768);
      const start = Date.now();
      await act(1366, 768);
      const reacted = await run('game.food.pellets.length + game.flock.eaten > 0');
      // Najdalsza woda jest ok. 11 m od kaczek, a płyną najwyżej 0,7 m/s.
      while (Date.now() - start < 25000 && !(await run('game.flock.eaten > 0'))) await sleep(100);
      const eaten = await run('game.flock.eaten');
      failed ||= !reacted || !eaten;
      console.log(`${name}: reakcja=${reacted} zjedzone=${eaten} po ${((Date.now() - start) / 1000).toFixed(1)} s`);
    });
  }
  for (const [w, h] of process.env.SHOT_ONLY || process.env.FUZZ || process.env.OFFLINE ? [] : SIZES) {
    await scenario(`${w}x${h}`, async () => {
      await load(w, h);
      await sleep(2000);
      await shot(`scena_${w}x${h}`);
      console.log(`${w}x${h}: ${await fps()} kl./s`);
      await MODES.dotyk(w, h);
      await sleep(250);
      await shot(`rzut_${w}x${h}`);
      for (let i = 0; i < 80 && !(await run(`game.flock.ducks.some(d => d.state === 'eat')`)); i++) await sleep(50);
      await sleep(150);
      await shot(`je_${w}x${h}`);
      await sleep(2500);
      await shot(`po_${w}x${h}`);
      gpu = await run(`(() => { const g = game.renderer.getContext(); return g.getParameter(g.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL); })()`);
    });
  }
  if (gpu) console.log('GPU:', gpu);
  console.log('powtórki:', retries, '| błędy:', errors.length ? errors : 'brak');
  process.exitCode = failed || errors.length ? 1 : 0;
} catch (e) {
  console.error('BŁĄD:', e.message);
  console.error('konsola:', errors.map((x) => String(x).slice(0, 150)).slice(0, 8));
  process.exitCode = 1;
}
process.exit();
