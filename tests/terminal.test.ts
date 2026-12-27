import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  clipAnsi,
  command,
  createMenuState,
  DEFAULT_SETTINGS,
  formatStatus,
  GRAPHICS_OPTIONS,
  MENU_ITEMS,
  renderMenuLines,
  stepMenu,
  stripAnsi,
  syncMenuSettings,
} from '../scripts/terminal.mjs';

test('chodzenie strzałkami po menu głównym i podliście nie wysyła żadnych zmian', () => {
  let state = createMenuState({ url: 'http://localhost:4200/' });
  for (let i = 0; i < MENU_ITEMS.length + 2; i++) {
    const res = stepMenu(state, 'down');
    assert.equal(res.patch, null);
    assert.equal(res.quit, false);
    state = res.state;
  }
  assert.equal(state.cursor, 2);
  const back = stepMenu(state, 'up');
  assert.equal(back.patch, null);
  assert.equal(back.state.cursor, 1);
  assert.deepEqual(back.state.settings, DEFAULT_SETTINGS);
});

test('podlista grafiki: Enter zapisuje wybrany tryb, a Esc cofa bez zmian', () => {
  let state = createMenuState();
  assert.equal(state.settings.graphics, 'auto30');

  // Wejście w podlistę Grafika ustawia kursor na aktualnym trybie (auto30 -> indeks 1).
  let res = stepMenu(state, 'return');
  assert.equal(res.patch, null);
  assert.equal(res.state.view, 'graphics');
  assert.equal(res.state.subCursor, 1);
  state = res.state;

  // Przejście w dół na „0” (Najwyższa) i wycofanie klawiszem Esc nie zmienia grafiki.
  state = stepMenu(state, 'down').state;
  assert.equal(GRAPHICS_OPTIONS[state.subCursor]?.value, '0');
  const cancelled = stepMenu(state, 'escape');
  assert.equal(cancelled.patch, null);
  assert.equal(cancelled.state.view, 'main');
  assert.equal(cancelled.state.settings.graphics, 'auto30');

  // Ponowne wejście, wybór „2” (Średnia) i zatwierdzenie klawiszem Enter wysyła patch.
  state = stepMenu(cancelled.state, 'return').state;
  state = stepMenu(state, 'down').state; // 0
  state = stepMenu(state, 'down').state; // 1
  state = stepMenu(state, 'down').state; // 2
  res = stepMenu(state, 'return');
  assert.deepEqual(res.patch, { graphics: '2' });
  assert.equal(res.state.view, 'main');
  assert.equal(res.state.settings.graphics, '2');
});

test('edycja głośności i liczby kaczek: strzałki zmieniają roboczo, Enter zapisuje, Esc cofa, a raport z gry nie nadpisuje edycji', () => {
  let state = createMenuState();
  // Pozycja 1: Liczba kaczek (domyślnie 5, zakres 1..5).
  state = stepMenu(state, 'down').state;
  assert.equal(MENU_ITEMS[state.cursor]?.id, 'ducks');
  state = stepMenu(state, 'return').state;
  assert.equal(state.view, 'edit');
  assert.equal(state.editKey, 'ducks');
  assert.equal(state.draftValue, 5);

  // W prawo powyżej 5 nie wychodzi; w lewo zmienia tylko wartość roboczą bez wysyłania.
  assert.equal(stepMenu(state, 'right').state.draftValue, 5);
  let step = stepMenu(state, 'left');
  assert.equal(step.patch, null);
  state = stepMenu(step.state, 'left').state;
  assert.equal(state.draftValue, 3);
  assert.equal(state.settings.ducks, 5);

  // Raport /__status z przeglądarki podczas otwartej edycji nie nadpisuje edytowanego pola ducks, ale aktualizuje inne pola.
  state = syncMenuSettings(state, { ...state.settings, ducks: 2, ambient: false });
  assert.equal(state.draftValue, 3);
  assert.equal(state.settings.ducks, 5);
  assert.equal(state.settings.ambient, false);

  // Esc anuluje edycję i zachowuje poprzednią wartość (5).
  const aborted = stepMenu(state, 'escape');
  assert.equal(aborted.patch, null);
  assert.equal(aborted.state.view, 'main');
  assert.equal(aborted.state.settings.ducks, 5);

  // Pozycja 2: Głośność (domyślnie 70%, krok 5%, zakres 0..100%).
  state = stepMenu(aborted.state, 'down').state;
  assert.equal(MENU_ITEMS[state.cursor]?.id, 'volume');
  state = stepMenu(state, 'return').state;
  assert.equal(state.draftValue, 70);
  state = stepMenu(state, 'left').state;
  state = stepMenu(state, 'down').state;
  assert.equal(state.draftValue, 60);

  const saved = stepMenu(state, 'return');
  assert.deepEqual(saved.patch, { volume: 0.6 });
  assert.equal(saved.state.view, 'main');
  assert.equal(saved.state.settings.volume, 0.6);
});

test('przełączniki odwracają stan po Enter, a Zakończ grę i Ctrl+C kończą pracę', () => {
  let state = createMenuState();
  // Przejście na „Odgłosy natury” (indeks 3).
  for (let i = 0; i < 3; i++) state = stepMenu(state, 'down').state;
  assert.equal(MENU_ITEMS[state.cursor]?.id, 'ambient');
  const toggled = stepMenu(state, 'return');
  assert.deepEqual(toggled.patch, { ambient: false });
  assert.equal(toggled.state.settings.ambient, false);

  // Przejście na „Zakończ grę” (ostatnia pozycja).
  state = toggled.state;
  while (MENU_ITEMS[state.cursor]?.id !== 'quit') state = stepMenu(state, 'down').state;
  const quitMenu = stepMenu(state, 'return');
  assert.equal(quitMenu.quit, true);
  assert.equal(quitMenu.patch, null);

  // Ctrl+C działa także w środku podlisty grafiki.
  const inSub = stepMenu(createMenuState(), 'return').state;
  const ctrlC = stepMenu(inSub, { name: 'c', ctrl: true }, '\u0003');
  assert.equal(ctrlC.quit, true);
});

test('wiersz 1 pokazuje plik podczas ładowania i FPS po starcie, a wąskie lub niskie okno nie zawija linii', () => {
  const loading = formatStatus({ state: 'loading', file: 'duck_male.glb', graphics: 'auto30' }, false, 80);
  assert.ok(loading.includes('wczytywanie (duck_male.glb)...') && loading.includes('auto30'), loading);

  const live = formatStatus({ state: 'live', fps: 59.7, width: 1366, height: 768, graphics: 'auto30' }, false, 80);
  assert.equal(live, 'Status: 60 kl./s | obraz 1366x768 | grafika: auto30 (Dopasuj do 30 kl./s)');

  for (const maxCols of [80, 52, 34, 20]) {
    const state = createMenuState({ url: 'http://localhost:4222/', notice: 'Wysłano do gry.' });
    const lines = renderMenuLines(
      state,
      { state: 'live', fps: 60, width: 1920, height: 1080, graphics: 'auto30' },
      { color: true, maxCols, maxRows: 24 },
    );
    for (const line of lines) {
      const plain = stripAnsi(line);
      assert.ok([...plain].length <= maxCols - 1, `za długa linia (${plain.length} >= ${maxCols}): ${plain}`);
      assert.ok(!plain.includes('\x1b'), `ucięty kod ANSI: ${JSON.stringify(line)}`);
    }
  }

  // Bardzo niskie okno (np. 6 wierszy): wiersz 1 nadal zawiera pasek FPS, a aktywna pozycja z kursorem ❯ jest widoczna.
  let lowState = createMenuState();
  for (let i = 0; i < 5; i++) lowState = stepMenu(lowState, 'down').state; // Pełny ekran
  const shortLines = renderMenuLines(
    lowState,
    { state: 'live', fps: 48, width: 1366, height: 768, graphics: 'auto30' },
    { color: false, maxCols: 70, maxRows: 6 },
  );
  assert.equal(shortLines.length, 6);
  assert.ok(shortLines[0]?.startsWith('Status: 48 kl./s'));
  assert.ok(shortLines.some((l) => l.includes('❯') && l.includes('Pełny ekran')));

  // Pomocnik clipAnsi domyka reset koloru.
  const clipped = clipAnsi('\x1b[36mBardzo długi kolorowy napis w konsoli\x1b[0m', 18);
  assert.ok(clipped.endsWith('\x1b[0m'));
  assert.equal([...stripAnsi(clipped)].length, 17);
});

test('tryb tekstowy command() nadal obsługuje polecenia dla uruchomień nieinteraktywnych', () => {
  assert.deepEqual(command('kaczki 3'), { ducks: 3 });
  assert.deepEqual(command('głośność 45'), { volume: 0.45 });
  assert.deepEqual(command('grafika auto60'), { graphics: 'auto60' });
  assert.deepEqual(command('natura nie'), { ambient: false });
  assert.deepEqual(command('pokaz tak'), { demo: true });
  assert.deepEqual(command('ekran tak'), { fullscreen: true });
  assert.equal(command('kaczki 9'), null);
});
