import { Drift } from '../src/game/drift.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DuckBrain } from '../src/game/duck-brain.ts';
import { Flock, MIN_DISTANCE } from '../src/game/flock.ts';
import { Demo, DEMO_AFTER, DEMO_EVERY } from '../src/game/demo.ts';
import { MIN_SCALE, Quality } from '../src/game/quality.ts';
import { DEFAULTS, sanitize } from '../src/ui/settings.ts';
import { Food, MAX_PELLETS } from '../src/game/food.ts';
import { LAYER, restOn, spread } from '../src/game/spread.ts';
import { aim, canDive, clampToView, keepOut, OBSTACLES, REACH, swimmable, VIEW } from '../src/game/pond.ts';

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
  food.throwFood({ x: 3, z: -0.7 }, 1);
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
  food.throwFood({ x: 3, z: -0.7 }, 1);
  for (let i = 0; i < 60 * 12 && !duck.eaten; i++) {
    food.update(1 / 60, () => {});
    duck.update(1 / 60, food);
  }
  OBSTACLES.solid = [];
  assert.equal(duck.eaten, 1, JSON.stringify(duck.position));
});

/** Tyle sekund wystarcza, żeby dopłynąć w naturalnym tempie i zjeść. */
const patience = (d: number) => 5 + d / 0.6;

test('kaczka płynie w naturalnym tempie, rozpędza się i hamuje płynnie', () => {
  const food = new Food();
  const duck = new DuckBrain({ x: -2.5, z: -0.7 });
  food.throwFood({ x: 2.5, z: -0.7 }, 1);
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
    food.throwFood(place, 1);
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

test('zalewanie karmą nie przekracza limitu', () => {
  const food = new Food();
  for (let i = 0; i < 500; i++) food.throwFood({ x: 0, z: 0 }, 8);
  assert.equal(food.pellets.length, MAX_PELLETS);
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
    food.throwFood({ x, z }, 1);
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
    if (frame % 30 === 0 && frame < 1200) food.throwFood({ x: 0.3, z: -0.8 }, 3);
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
    food.throwFood(place, 1);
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
});

test('mniejsze stado też zjada karmę', () => {
  const food = new Food();
  const flock = new Flock();
  flock.setCount(1);
  food.throwFood({ x: 2, z: -1 }, 1);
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

test('gwałtowniejszy ruch ręki wysypuje więcej ziarna na większej powierzchni', () => {
  const pour = (speed: number) => {
    let n = 0;
    const food = new Food(() => (n = (n + 0.37) % 1));
    food.throwFood({ x: 0, z: -0.8 }, 3, { x: 0.1, y: 0.6, z: -0.8 }, { x: speed, z: 0 });
    const xs = food.pellets.map((p) => p.target.x), zs = food.pellets.map((p) => p.target.z);
    return { count: food.pellets.length, width: Math.max(...xs) - Math.min(...xs) + Math.max(...zs) - Math.min(...zs) };
  };
  const calm = pour(0), hard = pour(4);
  assert.ok(hard.count > calm.count, `${hard.count} > ${calm.count}`);
  assert.ok(hard.width > calm.width * 2, `${hard.width} > ${calm.width}`);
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
  food.throwFood(bucket, 1);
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
