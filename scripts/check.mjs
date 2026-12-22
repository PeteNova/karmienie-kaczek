// Bramka i pomiary w Chrome/Edge bez okna (CDP, bez dodatkowych pakietów).
// Wymaga działającego serwera deweloperskiego: npm run dev
// Użycie: node scripts/check.mjs [folder-na-zrzuty]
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
const key = async (code, keyName, vk) => {
  await send('Input.dispatchKeyEvent', { type: 'keyDown', code, key: keyName, windowsVirtualKeyCode: vk });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: keyName, windowsVirtualKeyCode: vk });
};

// Jedna akcja na tryb; (x, y) w ułamkach ekranu, także poza stawem.
const MODES = {
  dotyk: async (w, h) => {
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: w * 0.7, y: h * 0.6 }] });
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  },
  rysik: async (w, h) => {
    await mouse('mousePressed', w * 0.3, h * 0.65, { pointerType: 'pen', force: 0.8 });
    await mouse('mouseReleased', w * 0.3, h * 0.65, { pointerType: 'pen' });
  },
  mysz_przy_krawedzi: async (w) => {
    await mouse('mousePressed', w * 0.9, 5);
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

const SIZES = [[1366, 768], [1920, 1080], [768, 1024]];
try {
  mkdirSync(OUT, { recursive: true });
  let failed = false;
  let gpu = '';
  if (process.env.SHOT_ONLY) {
    await scenario('podgląd', async () => {
      await load(1366, 768);
      await sleep(1500);
      await shot('podglad');
      console.log('trójkąty:', await run('game.renderer.info.render.triangles'), 'wywołania:', await run('game.renderer.info.render.calls'));
    });
  }
  for (const [name, act] of process.env.SHOT_ONLY ? [] : Object.entries(MODES)) {
    await scenario(name, async () => {
      await load(1366, 768);
      const start = Date.now();
      await act(1366, 768);
      const reacted = await run('game.food.pellets.length + game.flock.eaten > 0');
      while (Date.now() - start < 12000 && !(await run('game.flock.eaten > 0'))) await sleep(100);
      const eaten = await run('game.flock.eaten');
      failed ||= !reacted || !eaten;
      console.log(`${name}: reakcja=${reacted} zjedzone=${eaten} po ${((Date.now() - start) / 1000).toFixed(1)} s`);
    });
  }
  for (const [w, h] of process.env.SHOT_ONLY ? [] : SIZES) {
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
