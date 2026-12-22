import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DuckBrain } from '../src/game/duck-brain.ts';
import { Flock, MIN_DISTANCE } from '../src/game/flock.ts';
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
