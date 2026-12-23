// Zrzut strony z serwera deweloperskiego w Chrome bez okna.
// Użycie: node scripts/shot.mjs <ścieżka> <plik.jpg> [szerokość] [wysokość]; wynik to także błędy konsoli.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [path, file, width = 1366, height = 768] = process.argv.slice(2);
const browser = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find((p) => p && existsSync(p));
const profile = mkdtempSync(join(tmpdir(), 'kaczki-'));
const child = spawn(browser, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
  '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu', '--no-first-run', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const port = await new Promise((resolve) => {
  let text = '';
  child.stderr.on('data', (d) => { text += d; const m = /ws:\/\/127\.0\.0\.1:(\d+)/.exec(text); if (m) resolve(m[1]); });
});
const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const socket = new WebSocket(pages.find((p) => p.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => { socket.onopen = r; });
let id = 0;
const waiting = new Map();
const send = (method, params = {}) => new Promise((r) => { waiting.set(++id, r); socket.send(JSON.stringify({ id, method, params })); });
socket.onmessage = ({ data }) => {
  const m = JSON.parse(data);
  if (m.method === 'Runtime.exceptionThrown') console.log('BŁĄD', m.params.exceptionDetails.exception?.description);
  if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning', 'info'].includes(m.params.type)) console.log(m.params.type, m.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 1500));
  waiting.get(m.id)?.(m.result);
};
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: +width, height: +height, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: (process.env.GAME_URL ?? 'http://localhost:5173') + path });
const start = Date.now();
let ready = false;
while (!ready && Date.now() - start < 40000) {
  await new Promise((r) => setTimeout(r, 200));
  ready = (await send('Runtime.evaluate', { expression: `document.documentElement.dataset.ready === '1'` })).result?.value;
}
await new Promise((r) => setTimeout(r, 400));
const { data } = await send('Page.captureScreenshot', { format: 'jpeg', quality: 92 });
writeFileSync(file, Buffer.from(data, 'base64'));
console.log(file, ready ? 'gotowe' : 'STRONA NIE BYŁA GOTOWA');
socket.close();
child.kill();
await new Promise((r) => setTimeout(r, 400));
try { rmSync(profile, { recursive: true, force: true, maxRetries: 3 }); } catch { /* profil zajęty */ }
process.exit(ready ? 0 : 1);
