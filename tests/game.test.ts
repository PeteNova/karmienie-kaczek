import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DuckBrain } from '../src/game/duck-brain.ts';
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
  for (let x = -3; x <= 3; x += 0.5) for (let z = -2.5; z <= 1.5; z += 0.5) places.push({ x, z });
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
