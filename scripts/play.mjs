// Uruchamia wybraną wersję gry: wydania ze znaczników gita (v1.0, v2.0...) albo bieżący folder.
// Użycie: node scripts/play.mjs [2.1 | robocza]; bez argumentu pokazuje listę.
// Każda wersja ma własny port, a tryb offline jest tu wyłączony. Przy wspólnym adresie
// przeglądarka pokazywałaby z pamięci poprzednio otwartą wersję.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { selectFromList, terminal } from './terminal.mjs';

const ROOT = resolve(import.meta.dirname, '..');
const STORE = join(ROOT, '.wersje');
const VITE = join(ROOT, 'node_modules/vite/bin/vite.js');
const WORKING = 'robocza';
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm',
  '.glb': 'model/gltf-binary', '.mp3': 'audio/mpeg', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.webp': 'image/webp', '.svg': 'image/svg+xml',
};
const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

function releases() {
  try {
    return git('tag', '--list', 'v*', '--sort=-v:refname').split(/\r?\n/).filter((t) => /^v\d+\.\d+$/.test(t));
  } catch {
    return []; // bez gita zostaje wersja z folderu
  }
}

async function choose(tags) {
  const wanted = process.argv[2];
  if (wanted) {
    const found = [WORKING, ...tags].find((v) => v === wanted || v === `v${wanted}`);
    if (!found) throw new Error(`Nie ma wersji „${wanted}”. Dostępne: ${[...tags, WORKING].join(', ')}`);
    return found;
  }
  const list = [...tags, WORKING];
  const items = list.map((v, i) => ({
    value: v,
    label: `${v === WORKING ? 'robocza (to, co jest teraz w folderze)' : v.slice(1)}${i === 0 && tags.length ? '  (najnowsza)' : ''}`,
  }));
  if (process.stdin.isTTY && process.stdout.isTTY && typeof process.stdin.setRawMode === 'function') {
    return selectFromList('Którą wersję gry uruchomić?', items);
  }
  console.log('\nKtórą wersję gry uruchomić?\n');
  items.forEach((item, i) => console.log(`  ${i + 1}. ${item.label}`));
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    for (;;) {
      const answer = (await rl.question('\nWpisz numer z listy i naciśnij Enter (sam Enter: 1): ')).trim() || '1';
      if (/^\d+$/.test(answer) && list[answer - 1]) return list[answer - 1];
      console.log('Nie ma takiego numeru.');
    }
  } finally {
    rl.close();
  }
}

const vite = (cwd, ...args) => execFileSync(process.execPath, [VITE, 'build', '--logLevel', 'error', ...args], { cwd, stdio: 'inherit' });

function build(version) {
  mkdirSync(STORE, { recursive: true });
  const out = join(STORE, version);
  if (version === WORKING) {
    console.log('\nPrzygotowuję wersję roboczą...');
    vite(ROOT, '--outDir', out, '--emptyOutDir');
    return out;
  }
  // Wydanie się nie zmienia, więc budujemy je raz. Folder nosi numer commita na wypadek przesunięcia znacznika.
  const ready = `${out}-${git('rev-parse', '--short=10', `${version}^{commit}`).trim()}`;
  const done = join(ready, '.gotowe'); // powstaje na końcu, więc przerwana budowa zacznie się od nowa
  if (existsSync(done)) return ready;
  console.log(`\nPrzygotowuję wersję ${version.slice(1)} (tylko za pierwszym razem)...`);
  const source = join(STORE, `zrodlo-${version}-${process.pid}`);
  mkdirSync(source);
  try {
    const paths = git('ls-tree', '--name-only', version).split(/\r?\n/)
      .filter((p) => /^(public|src|package\.json|tsconfig\.json|vite\.config\.ts|[\w-]+\.html)$/.test(p));
    git('archive', '--format=tar', `--output=${join(source, 'gra.tar')}`, version, ...paths);
    execFileSync('tar', ['-xf', 'gra.tar'], { cwd: source });
    vite(source, '--outDir', ready, '--emptyOutDir'); // biblioteki znajduje w node_modules projektu, dwa foldery wyżej
    writeFileSync(done, '');
  } finally {
    rmSync(source, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
  return ready;
}

function serve(version, folder, port) {
  let cli;
  const server = createServer(async (req, res) => {
    const reply = (code, type, body) => res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' }).end(body);
    try {
      const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      if (path === '/__wersja') return reply(200, 'text/plain', version);
      if (path === '/__ustawienia' && cli) return cli.connect(res);
      if (path === '/__status' && req.method === 'POST' && cli) {
        let raw = '';
        for await (const chunk of req) {
          raw += chunk;
          if (raw.length > 2048) return reply(413, 'text/plain', '');
        }
        try { cli.status(JSON.parse(raw)); } catch { return reply(400, 'text/plain', ''); }
        return res.writeHead(204).end();
      }
      if (path === '/__konsola.js' && cli) return reply(200, TYPES['.js'], await readFile(join(ROOT, 'scripts', 'console-client.js')));
      if (path === '/registerSW.js') return reply(200, TYPES['.js'], '');
      const file = join(folder, path.endsWith('/') ? `${path}index.html` : path);
      if (!file.startsWith(folder + sep)) return reply(403, 'text/plain', '');
      if (cli && file === join(folder, 'index.html')) {
        const html = await readFile(file, 'utf8');
        return reply(200, TYPES['.html'], html.replace('</body>', '<script src="/__konsola.js"></script></body>'));
      }
      const body = await readFile(file);
      reply(200, TYPES[extname(file)] ?? 'application/octet-stream', body);
      if (cli && /\.(glb|webp|jpg|json|mp3)$/.test(path)) cli.loadingFile(path.split('/').pop());
    } catch {
      reply(404, 'text/plain', 'Nie ma takiego pliku');
    }
  });
  return new Promise((done, fail) => {
    server.once('error', fail);
    server.listen(port, 'localhost', () => {
      const listenPort = server.address().port;
      const url = `http://localhost:${listenPort}/`;
      const interactive = Boolean(
        process.stdin.isTTY && process.stdout.isTTY && typeof process.stdin.setRawMode === 'function',
      );
      if (!interactive) {
        console.log(`\nAdres gry: ${url}`);
        console.log('Pełny ekran jest domyślnie wyłączony (włączysz go w ustawieniach lub poleceniem „ekran tak”; Esc z niego wychodzi, a po F11 tylko F11).');
        console.log('Zamknięcie tego okna wyłącza grę.');
      }
      if (process.stdin.isTTY || process.env.KACZKI_CLI === '1') cli = terminal(server, { url });
      done(listenPort);
    });
  });
}

function open(port, quiet = false) {
  const url = `http://localhost:${port}/`;
  if (!quiet) console.log(`\nAdres gry: ${url}`);
  if (!process.env.BEZ_PRZEGLADARKI) spawn('cmd', ['/c', 'start', '', url], { stdio: 'ignore' }).unref();
}

try {
  const version = await choose(releases());
  const folder = build(version);
  const [major, minor] = version === WORKING ? [0, 0] : version.slice(1).split('.').map(Number);
  const port = 4200 + major * 10 + minor; // 2.1 -> 4221, robocza -> 4200
  let actual;
  try {
    actual = await serve(version, folder, port);
  } catch (e) {
    if (e.code !== 'EADDRINUSE') throw e;
    const running = await fetch(`http://localhost:${port}/__wersja`, { signal: AbortSignal.timeout(3000) }).then((r) => r.text()).catch(() => '');
    if (running !== version) actual = await serve(version, folder, 0); // port zajął inny program
  }
  open(actual ?? port, Boolean(actual));
  if (!actual) {
    console.log('Ta wersja już działa w innym oknie.');
    setTimeout(() => {}, 4000);
  }
} catch (e) {
  console.error(`\n${e.message}`);
  process.exitCode = 1;
}
