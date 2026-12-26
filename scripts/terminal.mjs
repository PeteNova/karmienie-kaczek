import { createInterface } from 'node:readline';

const help = `
  kaczki 1..5                 glosnosc 0..100
  natura tak/nie              pokaz tak/nie
  ekran tak/nie               grafika auto30/auto60/0..4
  pomoc                       koniec

Przykład: kaczki 3
Grafika 0 oznacza najwyższą jakość. Pełny ekran włączy się po kliknięciu w grę.`;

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

export function terminal(server) {
  const clients = new Set();
  const changes = {};
  const send = (res, patch) => res.write('data: ' + JSON.stringify(patch) + '\n\n');
  const cli = createInterface({ input: process.stdin, output: process.stdout, prompt: 'kaczki> ' });
  const log = (message) => {
    if (cli.terminal) process.stdout.write('\r\x1b[2K');
    console.log(message);
    cli.prompt(true);
  };
  console.log(help);
  cli.prompt();
  cli.on('line', line => {
    const text = line.trim().toLowerCase();
    if (text === 'koniec') {
      cli.close();
      for (const res of clients) res.end();
      server.close();
      return;
    }
    const patch = command(text);
    if (!patch) return log(text && text !== 'pomoc' ? 'Nieznane polecenie lub wartość. Wpisz pomoc.' : help);
    Object.assign(changes, patch);
    for (const res of clients) send(res, patch);
    log(clients.size ? 'Wysłano do gry.' : 'Ustawienie czeka na połączenie z grą.');
  });
  return {
    connect(res) {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
      res.write(': kaczki\n\n');
      clients.add(res);
      if (Object.keys(changes).length) send(res, changes);
      res.on('close', () => clients.delete(res));
    },
    log,
  };
}
