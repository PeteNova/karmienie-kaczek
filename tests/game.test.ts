import * as THREE from 'three';
import { calmed, isCalm } from '../src/scene/calm.ts';
import { Drift } from '../src/game/drift.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DuckBrain, FLAP_LOAD, flapChance, ITCH } from '../src/game/duck-brain.ts';
import { Flock, MIN_DISTANCE } from '../src/game/flock.ts';
import { Demo, DEMO_AFTER, DEMO_EVERY } from '../src/game/demo.ts';
import { MIN_SCALE, Quality } from '../src/game/quality.ts';
import { DEFAULTS, sanitize } from '../src/ui/settings.ts';
import { CAPACITY, Cup, holds, MAX_FLOW, MIN_POUR, spillAngle, TAP, TILT_MAX } from '../src/game/cup.ts';
import { Food, MAX_GRAINS, MAX_SPLASHES } from '../src/game/food.ts';
import { LAYER, restOn, spread } from '../src/game/spread.ts';
import { Back } from '../src/game/perch.ts';
import { aim, BODY, canDive, clampToView, keepOut, OBSTACLES, REACH, swimmable, VIEW, type Point } from '../src/game/pond.ts';

/** Jedno ziarno puszczone z góry prosto na wskazane miejsce. */
const drop = (food: Food, at: Point) => {
  const grain = food.spawn({ x: at.x, y: 0.6, z: at.z }, { x: 0, y: 0, z: 0 });
  grain.target = aim(at); // bez losowego odpłynięcia: testy zachowania mają być powtarzalne
  return grain;
};

test('rzut poza widok ląduje na widocznej wodzie, a daleki rzut zostaje daleko', () => {
  for (const p of [{ x: 50, z: 50 }, { x: -90, z: 0 }, { x: 0, z: -100 }, { x: NaN, z: 0 }]) {
    const at = clampToView(p);
    assert.ok(at.z <= REACH.near && at.z >= REACH.far && Math.abs(at.x) < 12, JSON.stringify(at));
  }
  assert.deepEqual(clampToView({ x: 4, z: -7 }), { x: 4, z: -7 });
  // Po obrocie widoku widać inny kawałek wody.
  VIEW.yaw = 0.4;
  const turned = clampToView({ x: -6, z: -7 });
  VIEW.yaw = 0;
  assert.deepEqual(clampToView({ x: -6, z: -7 }), { x: -6, z: -7 });
  assert.ok(Number.isFinite(turned.x) && Number.isFinite(turned.z));
});

test('karma omija kamienie, a kaczka je opływa i dociera', () => {
  OBSTACLES.solid = [{ x: 1, z: -0.7, r: 0.5 }];
  const at = aim({ x: 1.05, z: -0.7 });
  assert.ok(Math.hypot(at.x - 1, at.z + 0.7) >= 0.79, JSON.stringify(at));
  assert.deepEqual(keepOut({ x: 3, z: 0 }, OBSTACLES.solid, 0.25), { x: 3, z: 0 });
  assert.ok(Math.hypot(swimmable({ x: 1.1, z: -0.7 }).x - 1, 0) > 0.5);
  const food = new Food();
  const duck = new DuckBrain({ x: -1.5, z: -0.7 });
  drop(food, { x: 3, z: -0.7 });
  for (let i = 0; i < 60 * 12 && !duck.eaten; i++) {
    food.update(1 / 60, () => {});
    duck.update(1 / 60, food);
    assert.ok(Math.hypot(duck.position.x - 1, duck.position.z + 0.7) > 0.6);
  }
  OBSTACLES.solid = [];
  assert.equal(duck.eaten, 1);
});

test('kaczka wydostaje się z kąta między kamieniami', () => {
  // Półokrąg kamieni otwarty w lewo, a karma po prawej: płynąc prosto, kaczka wpada w kieszeń.
  OBSTACLES.solid = [-1.4, -0.7, 0, 0.7, 1.4].map((a) => ({ x: 0.4 + Math.cos(a) * 0.9, z: -0.7 + Math.sin(a) * 0.9, r: 0.35 }));
  const food = new Food();
  const duck = new DuckBrain({ x: -1.8, z: -0.7 });
  drop(food, { x: 3, z: -0.7 });
  for (let i = 0; i < 60 * 12 && !duck.eaten; i++) {
    food.update(1 / 60, () => {});
    duck.update(1 / 60, food);
  }
  OBSTACLES.solid = [];
  assert.equal(duck.eaten, 1, JSON.stringify(duck.position));
});

test('kaczka opływa gałąź, nie wchodząc w nią dziobem ani ogonem', () => {
  // Gałąź w poprzek drogi, jak w scenie: rząd kółek co 0,3 m.
  OBSTACLES.twigs = [-1.5, -1.2, -0.9, -0.6, -0.3, 0].map((z) => ({ x: 0, z, r: 0.18 }));
  const food = new Food();
  const duck = new DuckBrain({ x: -1.6, z: -0.7 });
  duck.heading = Math.PI / 2;
  drop(food, { x: 1.6, z: -0.7 });
  let closest = Infinity;
  for (let i = 0; i < 60 * 20 && !duck.eaten; i++) {
    food.update(1 / 60, () => {});
    duck.update(1 / 60, food);
    for (const along of [0, BODY.ends, -BODY.ends]) {
      const x = duck.position.x + Math.sin(duck.heading) * along;
      const z = duck.position.z + Math.cos(duck.heading) * along;
      for (const o of OBSTACLES.twigs) closest = Math.min(closest, Math.hypot(x - o.x, z - o.z) - o.r);
    }
  }
  OBSTACLES.twigs = [];
  assert.equal(duck.eaten, 1, JSON.stringify(duck.position));
  assert.ok(closest > BODY.r - 0.03, `najbliżej ${closest}`);
});

test('karma przy krawędzi ekranu nie ląduje w gałęzi', () => {
  const edge = clampToView({ x: -50, z: -2 });
  OBSTACLES.twigs = [{ x: edge.x, z: edge.z, r: 0.18 }, { x: edge.x + 0.3, z: edge.z, r: 0.18 }];
  const at = aim({ x: -50, z: -2 });
  for (const o of OBSTACLES.twigs) assert.ok(Math.hypot(at.x - o.x, at.z - o.z) > 0.37, JSON.stringify(at));
  OBSTACLES.twigs = [];
});

/** Tyle sekund wystarcza, żeby dopłynąć w naturalnym tempie i zjeść. */
const patience = (d: number) => 5 + d / 0.6;

test('kaczka płynie w naturalnym tempie, rozpędza się i hamuje płynnie', () => {
  const food = new Food();
  const duck = new DuckBrain({ x: -2.5, z: -0.7 });
  drop(food, { x: 2.5, z: -0.7 });
  let fastest = 0;
  for (let i = 0; i < 60 * 20; i++) {
    const { speed, heading } = duck;
    food.update(1 / 60, () => {});
    duck.update(1 / 60, food);
    fastest = Math.max(fastest, duck.speed);
    assert.ok(Math.abs(duck.speed - speed) < 0.03, `skok prędkości: ${speed} -> ${duck.speed}`);
    assert.ok(Math.abs(duck.heading - heading) < 0.045, 'skok kierunku');
  }
  assert.ok(fastest > 0.6 && fastest <= 0.7, String(fastest));
  assert.equal(duck.eaten, 1);
});

test('jeden rzut w dowolne miejsce kończy się jedzeniem', () => {
  const places = [];
  for (let x = -8; x <= 8; x += 1) for (let z = -10; z <= 2; z += 1) places.push({ x, z });
  for (const place of places) {
    const food = new Food();
    const duck = new DuckBrain();
    drop(food, place);
    let time = 0;
    const limit = patience(Math.hypot(place.x - duck.position.x, place.z - duck.position.z));
    while (duck.eaten === 0 && time < limit) {
      food.update(1 / 60, () => {});
      duck.update(1 / 60, food);
      time += 1 / 60;
    }
    assert.equal(duck.eaten, 1, `nie zjadła: ${JSON.stringify(place)}`);
  }
});

test('zalewanie karmą nie przekracza puli, a najstarsze ziarna ustępują nowym', () => {
  const food = new Food();
  drop(food, { x: 0, z: 0 });
  for (let i = 0; i < MAX_GRAINS * 3; i++) {
    food.update(0.001, () => {});
    drop(food, { x: 0, z: 0 });
  }
  assert.equal(food.pellets.length, MAX_GRAINS);
  assert.ok(food.pellets.every((g) => g.alive) && new Set(food.pellets).size === MAX_GRAINS);
  assert.ok(food.pellets[0]!.born > 0.9);
  food.update(60, () => {});
  assert.equal(food.pellets.length, 0, 'po czasie toną');
});

test('ziarna wpadające razem robią wspólny krąg, a kręgów na krok jest najwyżej kilka', () => {
  const food = new Food(() => 0.5);
  const rings: number[] = [];
  for (let i = 0; i < 40; i++) drop(food, { x: 0, z: -0.8 });
  food.update(1, (_, grains) => rings.push(grains));
  assert.deepEqual(rings, [40]);
  rings.length = 0;
  for (let i = -5; i <= 5; i++) drop(food, { x: i * 0.5, z: -2 });
  food.update(1, (_, grains) => rings.push(grains));
  assert.equal(rings.length, MAX_SPLASHES);
});

const still = { x: 0, z: 0 };
/** Kubek pod stałym przechyłem; `amplitude` > 0 to potrząsanie (m/s). Zwraca, ile wypadło. */
const hold = (cup: Cup, tilt: number, seconds: number, amplitude = 0) => {
  let out = 0;
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    cup.tilt = tilt;
    out += cup.update(1 / 60, 1e-9, { x: amplitude * Math.sin((i / 60) * Math.PI * 8), z: 0 });
  }
  return out;
};

test('w kubku ubywa dokładnie tyle, ile wypadło', () => {
  const food = new Food();
  const cup = new Cup();
  let out = 0;
  for (let i = 0; i < 60 * 4; i++) {
    const before = cup.count;
    const n = cup.update(1 / 60, 1, { x: Math.sin(i / 3), z: 0 });
    assert.equal(before - cup.count, n);
    assert.ok(Number.isInteger(n) && n >= 0 && n <= Math.ceil(MAX_FLOW / 60));
    for (let k = 0; k < n; k++) food.spawn({ x: 0, y: 0.95, z: -0.8 }, { x: 0, y: 0, z: 0 });
    out += n;
  }
  assert.equal(out, CAPACITY);
  assert.equal(food.pellets.length, CAPACITY);
  assert.equal(cup.count, 0);
});

test('sypać zaczyna, gdy powierzchnia sięgnie krawędzi: pełny kubek przy mniejszym przechyle', () => {
  const starts = (count: number) => {
    const cup = new Cup();
    cup.count = count;
    for (let i = 0; i < 60 * 5; i++) if (cup.update(1 / 60, 1, still)) return cup.tilt;
    return Infinity;
  };
  const full = starts(CAPACITY), half = starts(CAPACITY / 2), little = starts(24);
  assert.ok(full > 0.4 && full < half && half < little && little < TILT_MAX, `${full} ${half} ${little}`);
  assert.ok(spillAngle(CAPACITY) < spillAngle(24));
  assert.ok(holds(spillAngle(200) - 0.01) >= 200 && holds(spillAngle(200) + 0.02) < 200);
});

test('nieruchomy kubek przy małym przechyle przestaje sypać, a potrząsanie zwiększa strumień', () => {
  assert.equal(hold(new Cup(), 0, 2, 1.5), 0, 'prosty kubek nie gubi ziaren nawet przy potrząsaniu');
  const cup = new Cup();
  assert.ok(hold(cup, 0.75, 3) > 0);
  assert.equal(hold(cup, 0.75, 2), 0, 'po chwili przestaje');
  const shaken = hold(cup, 0.75, 1, 1.5);
  assert.ok(shaken > 6 && shaken < 120, `małe porcje: ${shaken}`);
  const gentle = new Cup(), steep = new Cup();
  gentle.count = steep.count = 200;
  const small = hold(gentle, 0.9, 0.25, 1.5);
  const large = hold(steep, 1.6, 0.25, 1.5);
  assert.ok(large > small * 2, `${large} > ${small}`);
});

test('przy pełnym przechyle pełny kubek opróżnia się w ok. pół sekundy, nie w jednej klatce', () => {
  const cup = new Cup();
  let frames = 0;
  while (cup.count > 0 && frames < 180) {
    assert.ok(hold(cup, TILT_MAX, 1 / 60) < CAPACITY / 10);
    frames++;
  }
  assert.ok(frames > 25 && frames < 45, String(frames));
});

test('pusty kubek po puszczeniu prostuje się i po chwili sam się napełnia', () => {
  const cup = new Cup();
  for (let i = 0; i < 60 * 5; i++) cup.update(1 / 60, 1, still);
  assert.equal(cup.count, 0);
  assert.equal(cup.tilt, TILT_MAX, 'trzymany się nie napełnia');
  let time = 0;
  while (cup.count === 0 && time < 5) { cup.update(1 / 60, 0, still); time += 1 / 60; }
  assert.ok(cup.tilt < 0.2 && time > 0.7 && time < 2, `${cup.tilt} ${time}`);
  for (let i = 0; i < 60; i++) cup.update(1 / 60, 0, still);
  assert.equal(cup.count, CAPACITY);
});

const run = (flock: Flock, food: Food, seconds: number, each: () => void = () => {}) => {
  for (let i = 0; i < seconds * 60; i++) {
    food.update(1 / 60, () => {});
    flock.update(1 / 60, food);
    each();
  }
};

test('stado zjada jedno ziarno rzucone w dowolne miejsce', () => {
  for (let x = -8; x <= 8; x += 2) for (let z = -10; z <= 2; z += 2) {
    const food = new Food();
    const flock = new Flock();
    drop(food, { x, z });
    run(flock, food, patience(Math.min(...flock.ducks.map((d) => Math.hypot(x - d.position.x, z - d.position.z)))));
    assert.equal(flock.eaten, 1, `nie zjadły: ${x}, ${z}`);
  }
});

test('kaczki nie wpadają na siebie, nawet przy sypaniu w jedno miejsce', () => {
  const food = new Food();
  const flock = new Flock();
  let closest = Infinity;
  let frame = 0;
  run(flock, food, 40, () => {
    if (frame % 30 === 0 && frame < 1200) for (const dx of [-0.15, 0, 0.15]) drop(food, { x: 0.3 + dx, z: -0.8 });
    frame++;
    for (const a of flock.ducks) for (const b of flock.ducks) {
      if (a !== b) closest = Math.min(closest, Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z));
    }
  });
  assert.ok(closest > MIN_DISTANCE * 0.6, `najbliżej: ${closest.toFixed(2)} m`);
  assert.equal(food.pellets.length, 0, 'karma powinna zostać zjedzona');
});

test('przy wielu kępkach jedzą różne kaczki', () => {
  const food = new Food();
  const flock = new Flock();
  for (const place of [{ x: -2, z: -1 }, { x: 0, z: -2 }, { x: 2, z: -1 }, { x: -1, z: 0.3 }, { x: 1, z: 0.3 }]) {
    drop(food, place);
  }
  run(flock, food, 8);
  assert.ok(flock.ducks.filter((d) => d.eaten > 0).length >= 3);
});

test('pokaz rusza po bezczynności i ustaje po działaniu dziecka', () => {
  const demo = new Demo();
  assert.equal(demo.update(DEMO_AFTER - 0.1), false);
  assert.equal(demo.update(0.2), true);
  assert.equal(demo.update(DEMO_EVERY - 1), false);
  assert.equal(demo.update(1.1), true);
  demo.touch();
  assert.equal(demo.update(DEMO_EVERY), false);
});

test('uszkodzone ustawienia nie psują gry', () => {
  assert.deepEqual(sanitize(null), DEFAULTS);
  assert.deepEqual(sanitize('x'), DEFAULTS);
  assert.deepEqual(sanitize({ volume: 9, ducks: 0, ambient: 'tak' }), { ...DEFAULTS, volume: 1, ducks: 1 });
  assert.equal(sanitize({ ducks: 6 }).ducks, new Flock().ducks.length, 'dawny zapis z sześcioma kaczkami');
});

test('mniejsze stado też zjada karmę', () => {
  const food = new Food();
  const flock = new Flock();
  flock.setCount(1);
  drop(food, { x: 2, z: -1 });
  run(flock, food, 8);
  assert.equal(flock.ducks.length, 1);
  assert.equal(flock.eaten, 1);
});

const play = (quality: Quality, fps: number, seconds: number) => {
  for (let i = 0; i < seconds * fps; i++) quality.update(1 / fps);
};

test('rozdzielczość spada tylko przy wolnych klatkach, ma dolną granicę i wraca', () => {
  const quality = new Quality();
  play(quality, 60, 60);
  assert.equal(quality.scale, 1);
  quality.update(5); // powrót z uśpionej karty
  assert.equal(quality.scale, 1);
  play(quality, 20, 6);
  assert.ok(quality.scale < 1);
  play(quality, 20, 120);
  assert.equal(quality.scale, MIN_SCALE);
  assert.equal(quality.level, 0); // kaczki i odbicia zostają w komplecie
  play(quality, 60, 120);
  assert.equal(quality.scale, 1);
});

test('słaba karta dostaje co najmniej 30 kl./s i obraz się uspokaja', () => {
  // Karta, której liczba klatek zależy od liczby pikseli: przy pełnej rozdzielczości tylko `full`.
  for (const full of [6, 12, 22, 29, 40]) {
    const quality = new Quality();
    const fps = () => Math.min(60, full / quality.scale);
    let changes = 0;
    for (let t = 0; t < 120; t += 1 / fps()) if (quality.update(1 / fps()) && t > 40) changes++;
    assert.ok(fps() >= 30, `${full}: ${fps().toFixed(1)}`);
    assert.equal(changes, 0, `${full}: zmiany po ustaleniu`);
  }
});

test('grafika: dopasowanie do 60 kl./s, stały poziom i złe dane', () => {
  const quality = new Quality();
  play(quality, 45, 60);
  assert.equal(quality.scale, 1); // do 30 kl./s wystarcza
  assert.equal(quality.setMode('auto60'), true);
  play(quality, 50, 6);
  const lowered = quality.scale;
  assert.ok(lowered < 1);
  play(quality, 60, 60);
  assert.equal(quality.scale, lowered);
  assert.equal(Math.round(quality.fps), 60);
  assert.equal(quality.setMode('3'), true);
  play(quality, 15, 60);
  assert.equal(quality.level, 3); // ręczny poziom się nie zmienia
  assert.equal(quality.ratio(2_400_000), 0.5);
  assert.equal(sanitize({ graphics: 'auto60' }).graphics, 'auto60');
  assert.equal(sanitize({ graphics: '9' }).graphics, DEFAULTS.graphics);
});

test('wiaderko ciekawi tylko część stada: najśmielsza płynie pierwsza, reszta dołącza później', () => {
  let n = 0;
  const flock = new Flock(() => (n = (n * 31 + 17) % 101) / 101);
  const food = new Food();
  const bucket = { x: 0, z: 0.8 };
  const curious = () => flock.ducks.filter((d) => d.state === 'curious').length;
  const step = (seconds: number, at: { x: number; z: number } | null) => {
    for (let i = 0; i < seconds * 60; i++) flock.update(1 / 60, food, at);
  };
  step(1.5, bucket);
  assert.equal(curious(), 1);
  step(8, bucket);
  assert.equal(curious(), 4);
  step(25, bucket);
  assert.equal(curious(), 0, 'bez karmy tracą zainteresowanie');
  step(20, null);
  step(1.5, bucket);
  drop(food, bucket);
  step(0.1, bucket);
  assert.equal(curious(), 0, 'karma ważniejsza od wiaderka');
});

test('pionowe nurkowanie tylko w głębszej wodzie', () => {
  assert.ok(canDive({ x: 0, z: -1.3 }) && canDive({ x: 2, z: -6 }));
  for (const p of [{ x: 0, z: 0.8 }, { x: 2.6, z: -0.7 }, { x: -2.5, z: -1.5 }]) assert.ok(!canDive(p), JSON.stringify(p));
});

test('pływające liście rozsuwają się, zamiast się przenikać', () => {
  const places = new Float32Array(30 * 4);
  for (let i = 0; i < 30; i++) places.set([(i % 5) * 0.02, Math.floor(i / 5) * 0.02], i * 4);
  const radius = new Array(30).fill(0.08);
  const all = radius.map((_, i) => i);
  for (let pass = 0; pass < 300 && spread(places, radius, all); pass++);
  for (const i of all) for (const j of all) {
    if (i < j) assert.ok(Math.hypot(places[i * 4]! - places[j * 4]!, places[i * 4 + 1]! - places[j * 4 + 1]!) > 0.15);
  }
});

test('liść ląduje na liściu piętro wyżej, a obok na wodzie', () => {
  const places = new Float32Array([0, 0, 0, 0, 0.05, 0, 0, 0, 1, 0, 0, 0]);
  const radius = [0.08, 0.08, 0.08];
  const rise = [0, LAYER, 0];
  assert.equal(restOn(places, radius, rise, 1, [0]), LAYER);
  assert.equal(restOn(places, radius, rise, 0, [1]), 2 * LAYER);
  assert.equal(restOn(places, radius, rise, 2, [0, 1]), 0);
});

test('krąg i kaczka przesuwają liść, a woda go wyhamowuje', () => {
  const drift = new Drift(1);
  const places = new Float32Array([0.5, 0, 0, 0]);
  const still = { x: 0, z: 0 };
  drift.ripple({ x: 0, z: 0 }, 0.8);
  for (let i = 0; i < 600; i++) drift.update(1 / 60, places, [0], [], still);
  const pushed = places[0]!;
  assert.ok(pushed > 0.51 && pushed < 1, String(pushed));
  assert.ok(Math.abs(drift.velocity[0]!) < 0.001);
  drift.update(1 / 60, places, [0], [{ position: { x: pushed - 0.1, z: 0 }, heading: 0, speed: 1 }], still);
  assert.ok(places[0]! > pushed + 0.2 && places[1]! > 0);
});

test('odepchnięty liść wraca do brzegu', () => {
  const drift = new Drift(1);
  const places = new Float32Array([1, 0, 0, 0]);
  const home = new Float32Array([0, 0]);
  for (let i = 0; i < 60 * 60; i++) drift.update(1 / 60, places, [0], [], { x: 0, z: 0 }, home);
  assert.ok(Math.abs(places[0]!) < 0.05);
});

/** Płatki rozsypane równo w kole. */
const scatter = (food: Food, at: Point, radius: number, count: number) => {
  for (let i = 0; i < count; i++) {
    const r = radius * Math.sqrt((i + 0.5) / count);
    drop(food, { x: at.x + Math.cos(i * 2.4) * r, z: at.z + Math.sin(i * 2.4) * r });
  }
};

test('rozsypane płatki kaczka zbiera z powierzchni, płynąc powoli, a jedną kępkę tylko dziobie', () => {
  const food = new Food(() => 0.5);
  const duck = new DuckBrain({ x: -1.5, z: -0.7 });
  scatter(food, { x: 0.3, z: -0.7 }, 0.5, 120);
  let skimming = 0, fastest = 0;
  for (let i = 0; i < 60 * 25 && food.pellets.length; i++) {
    food.update(1 / 60, () => {});
    duck.update(1 / 60, food);
    if (duck.state !== 'skim') continue;
    skimming += 1 / 60;
    if (duck.stateTime > 1) fastest = Math.max(fastest, duck.speed);
    assert.ok(Math.abs(duck.sweep) <= 1);
  }
  assert.equal(food.pellets.length, 0, `zostało ${food.pellets.length}`);
  assert.equal(duck.eaten, 120);
  assert.ok(skimming > 2 && fastest < 0.25, `${skimming} ${fastest}`);
  const one = new Food(() => 0.5);
  const calm = new DuckBrain({ x: -1.5, z: -0.7 });
  drop(one, { x: 0.3, z: -0.7 });
  for (let i = 0; i < 60 * 8 && one.pellets.length; i++) {
    one.update(1 / 60, () => {});
    calm.update(1 / 60, one);
    assert.notEqual(calm.state, 'skim');
  }
  assert.equal(one.pellets.length, 0);
});

test('kaczki nie wybrzydzają: rozsypane szeroko płatki znikają szybko, bez pochylania się do każdego', () => {
  for (let seed = 1; seed <= 12; seed++) {
    let s = seed * 7919;
    const random = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
    const food = new Food(random);
    const flock = new Flock(random);
    for (let i = 0; i < 40; i++) food.spawn({ x: (random() - 0.5) * 3.2, y: 0.6, z: -0.7 + (random() - 0.5) * 3.2 }, { x: 0, y: 0, z: 0 });
    let dips = 0;
    let t = 0;
    for (; t < 60 * 30 && food.pellets.length; t++) {
      food.update(1 / 60, () => {}, flock.ducks);
      const before = flock.ducks.map((d) => d.state);
      flock.update(1 / 60, food);
      dips += flock.ducks.filter((d, i) => d.state === 'eat' && before[i] !== 'eat').length;
    }
    assert.equal(food.pellets.length, 0, `seed ${seed}`);
    assert.ok(dips <= 20, `seed ${seed}: ${dips} pochyleń na 40 płatków`);
  }
});

test('stado wyjada cały wysypany kubek, zanim płatki zatoną', () => {
  const food = new Food(() => 0.5);
  const flock = new Flock();
  scatter(food, { x: 0.2, z: -0.6 }, 0.6, CAPACITY);
  run(flock, food, 25);
  assert.equal(food.pellets.length, 0, `zostało ${food.pellets.length}`);
});

test('kliknięcie wyrzuca parę ziaren, a przytrzymanie sypie szybko', () => {
  const still = { x: 0, z: 0 };
  const cup = new Cup();
  // Kliknięcie: najpierw kubek się przechyla, płatki lecą dopiero z przechylonego.
  cup.update(1 / 60, 1e-9, still);
  let out = 0;
  for (let i = 0; i < 60 && !out; i++) out = cup.update(1 / 60, 0, still);
  assert.equal(out, TAP);
  assert.ok(cup.tilt >= 1, `przechył ${cup.tilt}`);
  for (let i = 0; i < 120; i++) assert.equal(cup.update(1 / 60, 0, still), 0, 'jedno kliknięcie, jedna porcja');
  assert.equal(cup.tilt, 0);
  assert.equal(cup.count, CAPACITY - TAP);
  // Prawie pusty też wysypie, tylko kładzie się mocniej.
  const low = new Cup();
  low.count = 20;
  low.update(1 / 60, 1e-9, still);
  for (let i = 0; i < 60 && low.count === 20; i++) low.update(1 / 60, 0, still);
  assert.equal(low.count, 20 - TAP);
  assert.ok(low.tilt > spillAngle(20), `przechył ${low.tilt}`);
  // Prawie prosto nie gubi nic, nawet potrząsany.
  const upright = new Cup();
  for (let i = 0; i < 6; i++) assert.equal(upright.update(1 / 60, 1, { x: i % 2 ? 3 : -3, z: 0 }), 0);
  assert.ok(upright.tilt < MIN_POUR);
  const held = new Cup();
  let time = 0;
  while (!held.update(1 / 60, 1, still) && time < 2) time += 1 / 60;
  assert.ok(time < 0.35, `pierwsze ziarna po ${time} s`);
});

/** Grzbiet jak kopuła: płaski na środku, coraz bardziej stromy ku bokom. */
const dome = () => {
  const cell = 0.03, cols = 21, rows = 37;
  const heights = new Float32Array(cols * rows).fill(-Infinity);
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const r = Math.hypot((i * cell - 0.3) / 0.22, (j * cell - 0.54) / 0.4);
    if (r < 1) heights[j * cols + i] = 0.04 + 0.1 * Math.sqrt(1 - r * r);
  }
  return new Back(-0.3, -0.54, cell, cols, rows, heights);
};

const dropFlake = (food: Food, x: number, z: number) => food.spawn({ x, y: 0.5, z }, { x: 0, y: 0, z: 0 });

const sitting = () => {
  const duck = new DuckBrain({ x: 0, z: -0.7 }, () => 0.5);
  duck.heading = 0;
  duck.back = dome();
  return duck;
};

const fall = (food: Food, ducks: DuckBrain[], seconds: number) => {
  for (let i = 0; i < seconds * 60; i++) food.update(1 / 60, () => {}, ducks);
};

test('płatek z wierzchu grzbietu leży, a ze stromego boku zsuwa się do wody', () => {
  const duck = sitting();
  const food = new Food(() => 0.5);
  const top = dropFlake(food, 0, -0.7);
  const side = dropFlake(food, 0.2, -0.7);
  fall(food, [duck], 3);
  assert.ok(top.perch && !top.landed && top.from.y > 0.1, `wierzch: ${top.from.y}`);
  assert.ok(!side.perch && side.landed, 'bok');
  fall(food, [duck], 45);
  assert.ok(top.alive, 'na kaczce płatek nie tonie');
  assert.ok(!side.alive, 'na wodzie tonie jak zwykle');
});

test('otrzepanie i nurkowanie strącają płatki do wody', () => {
  for (const shaken of [
    (duck: DuckBrain) => { duck.gesture = 'shake'; },
    (duck: DuckBrain) => { duck.tipping = 1; },
  ]) {
    const duck = sitting();
    const food = new Food(() => 0.01);
    const flake = dropFlake(food, 0.02, -0.66);
    fall(food, [duck], 1);
    assert.ok(flake.perch, 'leży');
    shaken(duck);
    fall(food, [duck], 1);
    assert.ok(!flake.perch && flake.alive, String(shaken));
  }
});

test('płatek z grzbietu znika zjedzony: wydłubany przy czyszczeniu piór albo przez inną kaczkę', () => {
  const own = sitting();
  const food = new Food(() => 0.01);
  dropFlake(food, 0, -0.7);
  fall(food, [own], 1);
  assert.ok(!food.hasFor(own), 'do własnego grzbietu kaczka nie płynie');
  own.gesture = 'preen';
  fall(food, [own], 2);
  assert.equal(food.pellets.length, 0);
  assert.equal(own.eaten, 1);

  const carrier = sitting();
  const other = new DuckBrain({ x: 0, z: 0.05 }, () => 0.5);
  other.heading = Math.PI;
  dropFlake(food, 0, -0.7);
  for (let i = 0; i < 60 * 8; i++) {
    food.update(1 / 60, () => {}, [carrier, other]);
    other.update(1 / 60, food);
  }
  assert.equal(food.pellets.length, 0);
  assert.equal(other.eaten, 1);

  // Po płatek z dalekiego grzbietu nikt nie płynie.
  const away = new DuckBrain({ x: 0, z: 1.2 }, () => 0.5);
  dropFlake(food, 0, -0.7);
  assert.ok(food.hasFor(away), 'w locie jeszcze go widzi');
  for (let i = 0; i < 60; i++) food.update(1 / 60, () => {}, [carrier]);
  assert.ok(!food.hasFor(away), 'na grzbiecie poza zasięgiem już nie');
});

test('z większą ilością karmy na grzbiecie kaczka staje i ją strzepuje, z paroma płatkami nie', () => {
  for (const [count, shakes] of [[ITCH - 4, false], [ITCH + 8, true]] as const) {
    const duck = sitting();
    const food = new Food(() => 0.01);
    for (let i = 0; i < count; i++) dropFlake(food, ((i % 5) - 2) * 0.02, -0.7 + (Math.floor(i / 5) - 2) * 0.03);
    let shaking = 0;
    for (let i = 0; i < 60 * 5; i++) {
      food.update(1 / 60, () => {}, [duck]);
      duck.update(1 / 60, food);
      duck.gesture = duck.state === 'shake' ? 'shake' : null; // to w grze robi widok
      if (duck.state === 'shake') shaking++;
    }
    assert.equal(shaking > 0, shakes, `${count} płatków: ${shaking}`);
    if (shakes) {
      assert.ok(shaking < 60 * 3, 'krótko');
      assert.equal(food.countOn(duck), 0);
    } else assert.ok(food.countOn(duck) > 0, 'parę płatków zostaje');
  }
});

test('mało karmy na grzbiecie strzepuje otrząśnięciem, dużo machaniem, a pomiędzy bywa różnie', () => {
  const flaps = (count: number, luck: number) => {
    const duck = sitting();
    Object.assign(duck, { random: () => luck });
    const food = new Food(() => 0.01);
    for (let i = 0; i < count; i++) dropFlake(food, ((i % 5) - 2) * 0.02, -0.7 + ((Math.floor(i / 5) % 5) - 2) * 0.03);
    for (let i = 0; i < 60 * 5 && duck.state !== 'shake'; i++) {
      food.update(1 / 60, () => {}, [duck]);
      duck.update(1 / 60, food);
    }
    assert.equal(duck.state, 'shake', `${count} płatków`);
    return duck.vigorous;
  };
  assert.equal(flaps(ITCH + 1, 0), false, 'mało: nigdy');
  assert.equal(flaps(FLAP_LOAD.sure + 10, 0.99), true, 'dużo: zawsze');
  const middle = (FLAP_LOAD.least + FLAP_LOAD.sure) / 2;
  assert.deepEqual([flaps(middle, 0.1), flaps(middle, 0.9)], [true, false], 'pomiędzy: zależnie od losu');
  for (let n = 1; n < 150; n++) assert.ok(flapChance(n) >= flapChance(n - 1), 'szansa nie maleje');
});

test('im mniej w kubku, tym mocniej stoi przechylony, a nic się z niego nie sypie', () => {
  let before = -1;
  for (const count of [CAPACITY, 360, 240, 120, 20]) {
    const cup = new Cup();
    cup.count = count;
    for (let i = 0; i < 180; i++) assert.equal(cup.update(1 / 60, 0, { x: Math.sin(i / 3), z: 0 }), 0, `sypie przy ${count}`);
    assert.ok(cup.tilt > before, `${count}: ${cup.tilt}`);
    before = cup.tilt;
  }
  assert.ok(before > 1, `prawie pusty: ${before}`);
});

test('siatka złożonych skrzydeł ma wliczone kształty, a dziób dalej się otwiera', () => {
  const at = (...values: number[]) => new THREE.BufferAttribute(new Float32Array(values), 3);
  const source = new THREE.BufferGeometry();
  source.setAttribute('position', at(1, 2, 3));
  source.setAttribute('normal', at(0, 1, 0));
  source.morphAttributes.position = [at(1, 0, 0), at(0, 4, 0), at(0, 0, 9)];
  source.morphAttributes.normal = [at(0, 0, 1), at(0, 0, 0), at(0, 0, 0)];
  source.userData.jaw = 2;
  const calm = calmed(source, [1, 0.5, 0.7]);
  assert.deepEqual([...calm.geometry.attributes.position!.array], [2, 4, 3]);
  assert.deepEqual([...calm.geometry.attributes.normal!.array], [0, 1, 1]);
  assert.deepEqual(calm.geometry.morphAttributes.position, [source.morphAttributes.position[2]]);
  assert.ok(isCalm(calm, [1, 0.5, 0]), 'otwarty dziób nie wymaga pełnej siatki');
  assert.ok(!isCalm(calm, [0.9, 0.5, 0]), 'ruch skrzydła wymaga pełnej siatki');
});
