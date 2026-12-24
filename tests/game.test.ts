import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DuckBrain } from '../src/game/duck-brain.ts';
import { Flock, MIN_DISTANCE } from '../src/game/flock.ts';
import { Demo, DEMO_AFTER, DEMO_EVERY } from '../src/game/demo.ts';
import { LEVELS, Quality } from '../src/game/quality.ts';
import { DEFAULTS, sanitize } from '../src/ui/settings.ts';
import { Food, MAX_PELLETS } from '../src/game/food.ts';
import { clampToPond, POND } from '../src/game/pond.ts';

const inside = (p: { x: number; z: number }) =>
  Math.hypot((p.x - POND.cx) / POND.rx, (p.z - POND.cz) / POND.rz) <= 1;

test('rzut poza staw ląduje na wodzie', () => {
  for (const p of [{ x: 50, z: 50 }, { x: -9, z: 0 }, { x: 0, z: -100 }, { x: NaN, z: 0 }]) {
    assert.ok(inside(clampToPond(p)), JSON.stringify(p));
  }
});

test('jeden rzut w dowolne miejsce kończy się jedzeniem', () => {
  const places = [];
  for (let x = -4; x <= 4; x += 0.5) for (let z = -3.5; z <= 2; z += 0.5) places.push({ x, z });
  for (const place of places) {
    const food = new Food();
    const duck = new DuckBrain();
    food.throwFood(place, 1);
    let time = 0;
    while (duck.eaten === 0 && time < 12) {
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
  for (let x = -4; x <= 4; x += 1) for (let z = -3.5; z <= 2; z += 1) {
    const food = new Food();
    const flock = new Flock();
    food.throwFood({ x, z }, 1);
    run(flock, food, 8);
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

test('jakość spada tylko przy wolnych klatkach i ma dolną granicę', () => {
  const play = (quality: Quality, fps: number, seconds: number) => {
    for (let i = 0; i < seconds * fps; i++) quality.update(1 / fps);
  };
  const quality = new Quality();
  play(quality, 60, 60);
  assert.equal(quality.level, 0);
  quality.update(5); // powrót z uśpionej karty
  assert.equal(quality.level, 0);
  play(quality, 20, 9);
  assert.equal(quality.level, 1);
  play(quality, 20, 120);
  assert.equal(quality.level, LEVELS.length - 1);
});

test('grafika: dopasowanie do 60 kl./s, stały poziom i złe dane', () => {
  const play = (quality: Quality, fps: number, seconds: number) => {
    for (let i = 0; i < seconds * fps; i++) quality.update(1 / fps);
  };
  const quality = new Quality();
  play(quality, 45, 60);
  assert.equal(quality.level, 0); // do 30 kl./s wystarcza
  quality.setMode('auto60');
  play(quality, 50, 9);
  assert.equal(quality.level, 1);
  play(quality, 60, 60);
  assert.equal(quality.level, 1);
  assert.equal(Math.round(quality.fps), 60);
  assert.equal(quality.setMode('3'), true);
  play(quality, 15, 60);
  assert.equal(quality.level, 3); // ręczny poziom się nie zmienia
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
