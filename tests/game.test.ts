import { WaterMask } from '../src/scene/water-mask.ts';
import * as THREE from 'three';
import { calmed, isCalm } from '../src/scene/calm.ts';
import { Drift } from '../src/game/drift.ts';
import { Twigs } from '../src/game/twigs.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DASH, DuckBrain, FLAP_LOAD, flapChance, ITCH } from '../src/game/duck-brain.ts';
import { IdleChoice } from '../src/game/idle.ts';
import { LeafFall, LEAVES } from '../src/game/leaf-fall.ts';
import { Bed, Pile, POOL, TOP } from '../src/game/pile.ts';
import { DROPS, Spray } from '../src/game/spray.ts';
import { diveAt, leafAt, leafCurl, leafPath, sinkHeight, TRACKS } from '../src/game/leaf-path.ts';
import { BEATS, nextRise, recoil, travelled, type Beats } from '../src/game/rise.ts';
import { gapBetween, hullGap } from '../src/game/bump.ts';
import { CHARACTERS, Turns } from '../src/game/character.ts';
import { Flock, MIN_DISTANCE } from '../src/game/flock.ts';
import { opening, Voice } from '../src/audio/voice.ts';
import { Demo, DEMO_AFTER, DEMO_EVERY } from '../src/game/demo.ts';
import { MIN_SCALE, Quality } from '../src/game/quality.ts';
import { DEFAULTS, sanitize } from '../src/ui/settings.ts';
import { CAPACITY, Cup, holds, MAX_FLOW, MIN_POUR, REPOSE, spillAngle, TAP, TILT_MAX } from '../src/game/cup.ts';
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
  const mask = new WaterMask();
  mask.add(new THREE.BoxGeometry(1, 1, 1), new THREE.Matrix4().makeTranslation(1, 0, -0.7));
  OBSTACLES.blocked = mask.blocked;
  const at = aim({ x: 1.05, z: -0.7 });
  assert.ok(at.x > 1.51 && at.x < 1.56, JSON.stringify(at));
  assert.equal(aim({ x: 1.54, z: -0.7 }).x, 1.54);
  delete OBSTACLES.blocked;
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

test('płatek osiada na wierzchu gałęzi, a od boku odbija się do wody', () => {
  const mask = new WaterMask();
  mask.add(new THREE.BoxGeometry(0.2, 0.1, 1), new THREE.Matrix4().makeTranslation(0, 0.15, 0), false, true);
  const food = new Food(() => 0);
  food.hitSurface = mask.hit;
  const top = food.spawn({ x: 0, y: 0.6, z: 0 }, { x: 0, y: 0, z: 0 });
  const side = food.spawn({ x: -0.2, y: 0.21, z: 0 }, { x: 1, y: 0, z: 0 });
  const edge = food.spawn({ x: 0.097, y: 0.23, z: 0.4 }, { x: 0, y: 0, z: 0 });
  let splashes = 0;
  for (let i = 0; i < 60; i++) food.update(1 / 60, () => splashes++);
  assert.ok(top.alive && top.landed && Math.abs(top.from.y - 0.204) < 0.002);
  assert.ok(side.landed && side.target.x < -0.1 && !side.surface);
  assert.ok(top.target.x > 0.02, 'po silnym uderzeniu najpierw podskakuje');
  assert.ok(edge.landed && !edge.surface && edge.target.x > 0.1);
  assert.ok(food.pellets.includes(side) && !food.pellets.includes(top));
  assert.equal(splashes, 2);
});

test('karma przy krawędzi ekranu nie ląduje w gałęzi', () => {
  const edge = clampToView({ x: -50, z: -2 });
  const mask = new WaterMask();
  mask.add(new THREE.BoxGeometry(0.6, 0.1, 0.1), new THREE.Matrix4().makeTranslation(edge.x, 0, edge.z));
  OBSTACLES.blocked = mask.blocked;
  const at = aim({ x: -50, z: -2 });
  delete OBSTACLES.blocked;
  assert.ok(Math.abs(at.z - edge.z) > 0.06 && Math.abs(at.z - edge.z) < 0.1);
  assert.deepEqual(at, clampToView(at));
});

test('płatek zatrzymuje się przy cienkiej gałęzi, pod uniesioną przepływa', (t) => {
  const mask = new WaterMask();
  const branch = new THREE.BoxGeometry(0.02, 0.1, 1);
  mask.add(branch, new THREE.Matrix4());
  mask.add(branch, new THREE.Matrix4().makeTranslation(-0.09, 0.2, 0));
  OBSTACLES.blocked = mask.blocked;
  t.after(() => { delete OBSTACLES.blocked; });
  const food = new Food(() => 0.99);
  const grain = food.spawn({ x: -0.09, y: 0.4, z: 0 }, { x: 0, y: 0, z: 0 });
  assert.ok(grain.target.x < -0.03 && grain.target.x > -0.05);
  food.update(1, () => {});
  food.tug(grain, { x: 0.1, z: 0 }, 0.2);
  assert.ok(grain.target.x < -0.03);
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
  assert.ok(fastest > 0.6 && fastest <= DASH, String(fastest));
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
  assert.ok(shaken > 18 && shaken < 360, `małe porcje: ${shaken}`);
  const gentle = new Cup(), steep = new Cup();
  gentle.count = steep.count = 600;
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
  fall(food, [carrier], 1);
  other.update(1 / 60, food);
  assert.equal(other.state, 'swim', 'bez ochoty nie rusza się po cudzy płatek');
  other.tempt(food.pellets[0]!, 1);
  for (let i = 0; i < 60 * 8; i++) {
    food.update(1 / 60, () => {}, [carrier, other]);
    other.update(1 / 60, food);
  }
  assert.equal(food.pellets.length, 0);
  assert.equal(other.eaten, 1);

  // Po płatek z dalekiego grzbietu nikt nie płynie.
  const away = new DuckBrain({ x: 0, z: 1.9 }, () => 0.5);
  away.treat = 1;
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
    for (let i = 0; i < 60 * 7; i++) {
      food.update(1 / 60, () => {}, [duck]);
      duck.update(1 / 60, food);
      duck.gesture = duck.state === 'shake' ? (duck.vigorous ? 'flap' : 'shake') : null; // to w grze robi widok
      if (duck.state === 'shake') shaking++;
    }
    assert.equal(shaking > 0, shakes, `${count} płatków: ${shaking}`);
    if (shakes) {
      assert.ok(shaking < 60 * 4, 'krótko');
      assert.equal(food.countOn(duck), 0);
    } else assert.ok(food.countOn(duck) > 0, 'parę płatków zostaje');
  }
});

test('gdy lekkie otrząśnięcie nie strąci karmy z grzbietu, kaczka wstaje z machaniem skrzydłami', () => {
  const duck = sitting();
  let seed = 13;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const food = new Food(random);
  for (let i = 0; i < ITCH + 14; i++) dropFlake(food, ((i % 5) - 2) * 0.02, -0.7 + ((Math.floor(i / 5) % 5) - 2) * 0.025);
  const stages: boolean[] = [];
  let was = 'swim';
  for (let i = 0; i < 60 * 7; i++) {
    food.update(1 / 60, () => {}, [duck]);
    duck.update(1 / 60, food);
    duck.gesture = duck.state === 'shake' && duck.stateTime > 0.15 && duck.stateTime < 0.85 ? (duck.vigorous ? 'flap' : 'shake') : null;
    if (duck.state === 'shake' && was !== 'shake') stages.push(duck.vigorous);
    was = duck.state;
  }
  assert.deepEqual(stages, [false, true], 'najpierw lekkie otrząśnięcie, potem machanie skrzydłami');
  assert.ok(food.countOn(duck) < 4, 'po machaniu grzbiet jest czysty');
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

test('każde podrywanie się jest inne: zmienia się liczba uderzeń, tempo i wysokość', () => {
  const seen = new Set<Beats>();
  let last: Beats | null = null;
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 300; i++) {
    const rise = nextRise(last, random);
    assert.notEqual(rise.beats, last, 'dwa razy z rzędu tyle samo uderzeń');
    assert.ok(rise.tempo >= 0.92 && rise.tempo <= 1.08 && Math.abs(rise.extra) <= 0.015);
    assert.ok(rise.back > 0 && rise.back < (rise.beats < 4 ? 0.012 : 0.135) && Math.abs(rise.side) < rise.back / 2, 'siada tym dalej, im mocniej machała');
    seen.add(rise.beats);
    last = rise.beats;
  }
  assert.equal(seen.size, BEATS.length, 'każda odmiana się trafia');
  const tries = Array.from({ length: 2000 }, () => nextRise(null, random).quits);
  const quits = tries.filter((at) => at !== null);
  assert.ok(quits.length > 300 && quits.length < 500, `rezygnuje ${quits.length} razy na 2000`);
  assert.ok(quits.every((at) => at < 0.8), 'rozmyśla się, zanim się rozpędzi');
  assert.ok(BEATS.includes(nextRise(null, () => 0.999999).beats));
});

test('samica macha co jakiś czas, a skrzydło do czyszczenia unosi rzadko', () => {
  let seed = 11;
  const choice = new IdleChoice(() => (seed = (seed * 16807) % 2147483647) / 2147483647);
  const picks = Array.from({ length: 600 }, () => choice.next());
  assert.equal(picks[0], 'stretch', 'zaraz po wejściu do gry macha');
  const share = (name: string) => picks.filter((p) => p === name).length / picks.length;
  assert.ok(share('stretch') > 0.35 && share('stretch') < 0.5, `machanie: ${share('stretch')}`);
  assert.ok(share('under') < 0.1 && share('under') > 0, `czyszczenie pod skrzydłem: ${share('under')}`);
  picks.forEach((_, i) => assert.ok(i + 4 > picks.length || picks.slice(i, i + 4).includes('stretch'), 'cztery ruchy z rzędu bez machania'));
});

test('karma jest sypka: stok trzyma się kubka i osuwa dopiero, gdy jest za stromy', () => {
  const bed = new Bed();
  const tilt = (a: number, pouring = false, shake = 0, time = 1) => {
    for (let t = 0; t < time; t += 1 / 60) bed.update(1 / 60, { x: Math.sin(a), y: Math.cos(a), z: 0 }, pouring, shake);
    return Math.atan2(bed.normal.x, bed.normal.y);
  };
  assert.equal(tilt(REPOSE + 0.1), 0, 'lekki przechył niczego nie rusza');
  assert.ok(Math.abs(tilt(1.2, true) - (1.2 - REPOSE)) < 0.02, 'przy sypaniu stok sięga krawędzi');
  const left = tilt(0);
  assert.ok(left > 0.15 && left <= REPOSE, `po wyprostowaniu zostaje skos, nie tafla: ${left}`);
  assert.ok(tilt(0, false, 1) < left - 0.05, 'potrząsanie go wyrównuje');
});

test('z kubka wypadają płatki leżące przy wylewie, a wierzch za nimi się zsuwa', () => {
  let seed = 5;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pile = new Pile(Array.from({ length: POOL }, () => 0.85), () => false, (i) => i > 40 && i % 15 === 0, random);
  const lip = { x: -1, z: 0 };
  let count = CAPACITY;
  pile.settle(count, null);
  assert.equal(pile.lying, TOP);
  const away: number[] = [];
  for (let t = 0; count > 0; t++) {
    const out = Math.min(count, 8);
    count -= out;
    const taken = pile.take(out, lip);
    assert.equal(taken.length, out, 'wypada tyle, ile ubyło, i każdy leżał na wierzchu');
    if (count > 60) for (const i of taken) away.push(pile.flakes[i]!.x + 1);
    pile.slide(1 / 60, 480, lip);
    pile.settle(count, lip);
    pile.spread();
    if (count > 100 && t > 10) {
      const far = pile.flakes.filter((f) => f.on && f.x > 0.2).length / pile.lying;
      assert.ok(far > 0.15, `przy ${count} płatkach za wylewem zostaje pusto: ${far}`);
    }
    // Przejście przez krawędź trwa kilka klatek; tu od razu.
    taken.forEach((i) => pile.gone(i));
    for (const f of pile.flakes) if (f.on) assert.ok(Math.hypot(f.x, f.z) <= (f.stuck ? 0.86 : 0.8501), 'nie wychodzi przez ściankę');
    assert.ok(pile.lying <= Math.min(TOP, count));
  }
  assert.equal(pile.lying, 0);
  const mean = away.reduce((sum, d) => sum + d, 0) / away.length;
  assert.ok(mean < 0.35 && Math.max(...away) < 1, `leżały ${mean} od wylewu, najdalszy ${Math.max(...away)}`);
});

test('krople wracają na wodę, zostawiają kręgi i nie zapychają miejsca', () => {
  let seed = 3;
  const spray = new Spray(() => (seed = (seed * 16807) % 2147483647) / 2147483647);
  spray.burst({ x: 1, y: 0.01, z: 2 }, 40, { x: 1, y: 0.5, z: 0 }, 0.5);
  assert.equal(spray.flying, 40);
  const landed: { x: number; z: number }[] = [];
  let top = 0;
  for (let t = 0; t < 2; t += 1 / 60) {
    spray.update(1 / 60, (at) => landed.push(at));
    for (let i = 0; i < DROPS; i++) if (spray.size[i]! > 0) top = Math.max(top, spray.at[i * 3 + 1]!);
  }
  assert.equal(landed.length, 40);
  assert.equal(spray.flying, 0);
  assert.ok(top > 0.02 && top < 0.2, `najwyżej ${top} m`);
  assert.ok(landed.reduce((sum, at) => sum + at.x, 0) / 40 > 1.05, 'lecą tam, dokąd szło skrzydło');
  spray.burst({ x: 0, y: 0, z: 0 }, DROPS * 2, { x: 0, y: 1, z: 0 }, 1);
  assert.ok(spray.flying <= DROPS);
});

test('każdy tor opadania kończy się płasko w miejscu upadku i nie ma skoków', () => {
  let seed = 11;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const seen = new Set<string>();
  for (let i = 0; i < 300; i++) {
    const path = leafPath(random, 2.2);
    seen.add(path.track);
    assert.ok(path.lands > 2.5 && path.lands < 9, `${path.track} spada ${path.lands} s`);
    const last = leafAt(path, path.lands);
    assert.ok(Math.hypot(last.x, last.z) < 1e-6, 'trafia w swoje miejsce');
    assert.ok(Math.abs(last.leanX) + Math.abs(last.leanZ) < 0.05, `${path.track} kładzie się płasko`);
    let before = leafAt(path, 0);
    assert.ok(Math.abs(before.height - 2.2) < 1e-9);
    for (let t = 1 / 60; t < path.lands; t += 1 / 60) {
      const now = leafAt(path, t);
      assert.ok(Math.hypot(now.x - before.x, now.z - before.z, now.height - before.height) < 0.04, `${path.track} przeskakuje`);
      assert.ok(Math.abs(now.leanX - before.leanX) + Math.abs(now.leanZ - before.leanZ) < 0.35, `${path.track} szarpie`);
      before = now;
    }
  }
  assert.equal(seen.size, TRACKS.length);
});

test('wiatr niesie liście szybko i po skosie, a też kończą tam, gdzie mają upaść', () => {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const average = (wind: number) => {
    let time = 0, slope = 0;
    for (let i = 0; i < 200; i++) {
      const path = leafPath(random, 2.2, wind);
      const last = leafAt(path, path.lands), first = leafAt(path, 0);
      assert.ok(Math.hypot(last.x, last.z) < 1e-6 && Math.abs(last.leanX) + Math.abs(last.leanZ) < 0.05);
      time += path.lands / 200;
      slope += first.x / 2.2 / 200;
    }
    return { time, slope };
  };
  const calm = average(0), windy = average(1);
  assert.ok(windy.time < calm.time * 0.5, `${windy.time} s zamiast ${calm.time} s`);
  assert.ok(Math.abs(calm.slope) < 0.15 && windy.slope > 1, `skos ${calm.slope} i ${windy.slope}`);
});

test('część liści jest prawie płaska, a część wyraźnie wygięta', () => {
  let seed = 5;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const bends = Array.from({ length: 400 }, () => Math.max(...leafCurl(random).map(Math.abs)));
  assert.ok(bends.filter((b) => b < 0.25).length > 120);
  assert.ok(bends.filter((b) => b > 0.4).length > 120);
});

test('nasiąknięty liść schodzi pod wodę płynnie, bez skoku na tafli', () => {
  for (const rise of [0, 0.022, 0.044]) for (const tall of [0, 0.03, 0.06]) for (const floor of [-0.04, -0.6]) {
    assert.equal(sinkHeight(0, rise, tall, floor), rise);
    let before = rise;
    for (let t = 1 / 60; t < 20; t += 1 / 60) {
      const height = sinkHeight(t, rise, tall, floor);
      assert.ok(height <= before && before - height < 0.003, `skok ${before - height} po ${t} s`);
      before = height;
    }
    assert.equal(before, floor);
  }
  assert.equal(diveAt(0), 0);
  assert.equal(diveAt(5), 1);
});

test('liście zwykle spadają po jednym, a co jakiś czas sypie się ich dużo', () => {
  let seed = 5;
  const leaves = new LeafFall(() => (seed = (seed * 16807) % 2147483647) / 2147483647);
  const falls: number[] = [];
  let gusts = 0;
  let windy = false;
  for (let t = 0; t < 600; t += 1 / 60) {
    if (leaves.due(t)) falls.push(t);
    if (leaves.gust(t) > 0 && !windy) gusts++;
    windy = leaves.gust(t) > 0;
  }
  const perWindow = Array.from({ length: 120 }, (_, i) => falls.filter((t) => t >= i * 5 && t < i * 5 + 5).length);
  assert.ok(gusts >= 7 && gusts <= 14, `podmuchów w 10 minut: ${gusts}`);
  assert.ok(Math.max(...perWindow) >= 30, 'w podmuchu spada dużo liści');
  assert.ok(perWindow.filter((n) => n <= 2).length > 75, 'poza podmuchami spadają tylko pojedyncze liście');
  const busiest = Math.max(...falls.map((t) => falls.filter((other) => other <= t && other > t - 25).length));
  assert.ok(busiest <= LEAVES, `naraz potrzeba miejsca na ${busiest} liści`);
});

test('kaczki nigdy nie wchodzą na siebie, ani pływając, ani przy karmie', () => {
  let seed = 3;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const flock = new Flock(random);
  const food = new Food(random);
  let least = Infinity;
  for (let i = 0; i < 60 * 60; i++) {
    if (i % 900 < 30) for (let k = 0; k < 6; k++) drop(food, { x: random() * 0.6, z: -0.8 + random() * 0.6 });
    food.update(1 / 60, () => {}, flock.ducks);
    flock.update(1 / 60, food);
    flock.ducks.forEach((a, n) => flock.ducks.slice(n + 1).forEach((b) => { least = Math.min(least, gapBetween(a, b).gap); }));
  }
  assert.ok(least > -0.01, `najgłębiej: ${least.toFixed(3)} m`);
});

test('każda kaczka pływa po swojemu i co chwilę z inną prędkością', () => {
  let seed = 9;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const mean = CHARACTERS.map((character) => {
    const duck = new DuckBrain({ x: 0, z: -1 }, random);
    duck.character = character;
    const seen: number[] = [];
    const none = new Food();
    for (let i = 0; i < 60 * 240; i++) {
      duck.update(1 / 60, none);
      if (!duck.dashing && duck.speed > 0.05) seen.push(duck.speed);
    }
    assert.ok(Math.max(...seen) - Math.min(...seen) > 0.1, 'prędkość się zmienia');
    return seen.reduce((sum, v) => sum + v, 0) / seen.length;
  });
  assert.ok(mean[0]! > mean[2]! * 1.3, `żywa ${mean[0]!.toFixed(2)}, spokojna ${mean[2]!.toFixed(2)}`);
});

test('kadłub rozsuwa karmę na wodzie, a tę przed dziobem zostawia', () => {
  const food = new Food(() => 0.01);
  const duck = { ...sitting(), position: { x: 0, z: -0.7 }, heading: 0, speed: 0.3 };
  const flakes = [-0.15, 0, 0.15].flatMap((x) => [-0.4, -0.2, 0, 0.1].map((z) => drop(food, { x, z: -0.7 + z })));
  const ahead = drop(food, { x: 0, z: -0.7 + 0.5 });
  fall(food, [], 1);
  const { x, z } = ahead.target;
  duck.back = null; // tylko woda, bez łapania na grzbiet
  for (let i = 0; i < 60 * 2; i++) food.update(1 / 60, () => {}, [duck]);
  for (const f of flakes) assert.ok(hullGap(duck, f.target) > -0.005, `w kadłubie: ${JSON.stringify(f.target)}`);
  assert.deepEqual(ahead.target, { x, z });
  assert.ok(new Set(flakes.map((f) => f.target.x.toFixed(3) + f.target.z.toFixed(3))).size > 9, 'nie zbijają się w jedno miejsce');
});

test('stojąca kaczka nie odsuwa karmy leżącej przy burcie, a płynąca rozchyla ją piersią i zostawia za sobą', () => {
  const lay = () => {
    const food = new Food(() => 0.01);
    const flakes = [0.2, 0.24].flatMap((x) => [-0.2, 0, 0.1].flatMap((z) => [-x, x].map((u) => drop(food, { x: u, z: -0.7 + z }))));
    fall(food, [], 1);
    return { food, flakes };
  };
  const still = lay();
  const duck = { ...sitting(), position: { x: 0, z: -0.7 }, heading: 0, speed: 0, moved: { x: 0, z: 0 } };
  duck.back = null;
  const before = still.flakes.map((f) => ({ ...f.target }));
  for (let i = 0; i < 120; i++) still.food.update(1 / 60, () => {}, [duck]);
  assert.deepEqual(still.flakes.map((f) => ({ ...f.target })), before);
  // Przy piersi kadłub jest węższy niż w środku.
  assert.ok(hullGap(duck, { x: 0.15, z: -0.7 + 0.2 }) > 0.04 && hullGap(duck, { x: 0.15, z: -0.7 }) < 0);

  const { food, flakes } = lay();
  duck.position.z = -1.6;
  duck.moved.z = duck.speed = 0.3;
  for (let i = 0; i < 60 * 6; i++) {
    duck.position.z += 0.3 / 60;
    food.update(1 / 60, () => {}, [duck]);
    for (const f of flakes) assert.ok(hullGap(duck, f.target) > -0.005, 'w kadłubie');
  }
  // Rozchodzą się trochę, ale nie wyrastają w szeroki pas i nie jadą z kaczką.
  for (const [i, f] of flakes.entries()) assert.ok(Math.hypot(f.target.x - before[i]!.x, f.target.z - before[i]!.z) < 0.16, `${JSON.stringify(f.target)}`);
});

test('dwie kaczki nie zaczynają tego samego ruchu prawie naraz', () => {
  const turns = new Turns(3);
  assert.ok(turns.take('stretch', 10));
  assert.ok(!turns.take('stretch', 12) && turns.take('preen', 12));
  assert.ok(turns.take('stretch', 13.1));
});

/** Kaczka z płatkami na grzbiecie i druga o krok od niej, obrócona do niej bokiem; `seed` losuje jej decyzje. */
const nibbling = (seed: number, flakes = 1) => {
  let at = seed;
  const random = () => (at = (at * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 5; i++) random();
  const flock = new Flock(random);
  const food = new Food(() => 0.01);
  flock.setCount(2);
  const [duck, host] = flock.ducks as [DuckBrain, DuckBrain];
  Object.assign(host, { back: dome(), position: { x: 0, z: -0.7 }, heading: 0 });
  Object.assign(duck, { position: { x: 1.1, z: -0.7 }, heading: -Math.PI / 2 });
  for (let i = 0; i < flakes; i++) dropFlake(food, 0.02 + (i % 3) * 0.02, -0.7 + (Math.floor(i / 3) - 2) * 0.03);
  fall(food, [host], 1);
  const step = () => { food.update(1 / 60, () => {}, flock.ducks); flock.update(1 / 60, food); };
  return { flock, food, duck, host, step };
};

test('w płatek na grzbiecie stojącej kaczki trafia jednym szybkim dziobnięciem, od razu', () => {
  const ways = new Set<boolean>();
  for (let seed = 1; seed <= 24; seed++) {
    const { food, duck, host, step } = nibbling(seed * 991);
    duck.tempt(food.pellets[0]!, 1);
    let pecks = 0, time = 0, was = duck.state;
    for (; time < 6 && food.countOn(host); time += 1 / 60) {
      host.resting = 1; // stoi
      host.stateTime = 0;
      Object.assign(host, { still: 9 });
      step();
      if (duck.state === 'peck' && was !== 'peck') pecks++;
      if (time < 0.05) assert.equal(duck.state, 'approach', 'rusza bez zwłoki');
      was = duck.state;
    }
    assert.equal(food.countOn(host), 0, `${seed}: nie zjadła`);
    assert.equal(pecks, 1, `${seed}: dziobnięć ${pecks}`);
    assert.ok(time < 2.5, `${seed}: ${time} s`);
    ways.add(duck.flat);
  }
  assert.equal(ways.size, 2, 'raz z góry, raz płasko');
});

test('gdy kaczka z płatkiem ucieka, dziób chybia, a ona goni albo się cofa', () => {
  const after = new Set<string>();
  for (let seed = 1; seed <= 30; seed++) {
    const { food, duck, host, step } = nibbling(seed * 677);
    duck.tempt(food.pellets[0]!, 1);
    for (let i = 0; i < 300 && duck.state !== 'peck'; i++) { Object.assign(host, { still: 9 }); step(); }
    assert.equal(duck.state, 'peck');
    for (let i = 0; i < 60 && duck.state === 'peck'; i++) {
      host.shove({ x: host.position.x, z: host.position.z + 0.45 / 60 });
      step();
    }
    assert.equal(duck.eaten, 0, 'zjadła płatek, którego nie dotknęła');
    after.add(duck.state);
  }
  assert.deepEqual([...after].sort(), ['approach', 'retreat']);
});

test('po karmę z cudzego grzbietu kaczki podpływają tylko czasami i pojedynczo', () => {
  const { flock, food, host, step } = nibbling(21, 15);
  flock.setCount(5);
  let visits = 0, was = 0;
  for (let i = 0; i < 60 * 120; i++) {
    host.gesture = null;
    step();
    const now = flock.ducks.filter((d) => d.treat > 0).length;
    assert.ok(now <= 1, 'dwie naraz');
    if (now > was) visits++;
    was = now;
  }
  assert.ok(visits >= 2 && visits <= 9, `wizyt w 2 minuty: ${visits}`);
  assert.ok(flock.eaten > 0 && host.eaten === 0, `zjedzone: ${flock.eaten}`);
});

test('patyczki płyną i obracają się każdy po swojemu, zostają przy brzegu i nie wchodzą w głaz ani w siebie', () => {
  const rock = { x: -1.6, z: 1.65, r: 0.35 };
  const sticks = [[-1.1, 2.1, 1.2, 0.18], [-1.3, 2.2, 0.4, 0.1], [-0.9, 2.1, 2.6, 0.09], [-1.2, 1.9, 2, 0.1], [-0.8, 2.25, 0.3, 0.15]]
    .map(([x, z, turn, half]) => ({ x: x!, z: z!, turn: turn!, half: half!, thick: 0.02 }));
  const twigs = new Twigs(sticks, [rock]);
  const start = sticks.map((_, i) => twigs.pose(i));
  const turned = sticks.map(() => 0);
  const moved = sticks.map(() => 0);
  let uneven = 0;
  for (let k = 0; k < 60 * 120; k++) {
    if (k % 900 === 0) twigs.ripple({ x: -0.5, z: 1.6 }, 0.8);
    twigs.update(1 / 60, k / 60, 0.7, []);
    const now = sticks.map((_, i) => twigs.pose(i));
    now.forEach((p, i) => {
      const s = start[i]!, half = sticks[i]!.half;
      const twist = p.turn - s.turn;
      turned[i] = Math.max(turned[i]!, Math.abs(Math.atan2(Math.sin(twist), Math.cos(twist))));
      moved[i] = Math.max(moved[i]!, Math.hypot(p.x - s.x, p.z - s.z));
      for (const side of [-1, 0, 1]) {
        const d = Math.hypot(p.x + side * half * Math.sin(p.turn) - rock.x, p.z + side * half * Math.cos(p.turn) - rock.z);
        assert.ok(d > rock.r, `patyczek ${i} w głazie`);
      }
    });
    const shift = now.map((p, i) => p.x - start[i]!.x);
    uneven = Math.max(uneven, Math.max(...shift) - Math.min(...shift));
  }
  assert.ok(Math.min(...moved) > 0.02 && Math.max(...moved) < 0.4, `przesunięcia ${moved}`);
  assert.ok(Math.min(...turned) > 0.08, `obroty ${turned}`);
  assert.ok(uneven > 0.03, `ruszają się jednakowo: ${uneven}`);
});

test('w tłoku, bez miejsca na skrzydła, kaczka nie zastyga z karmą na grzbiecie', () => {
  const duck = sitting();
  let seed = 13;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const food = new Food(random);
  for (let i = 0; i < ITCH + 30; i++) dropFlake(food, ((i % 5) - 2) * 0.02, -0.7 + ((Math.floor(i / 5) % 5) - 2) * 0.025);
  duck.room = 0.5;
  let reactions = 0;
  let was = 'swim';
  for (let i = 0; i < 60 * 25; i++) {
    food.update(1 / 60, () => {}, [duck]);
    duck.update(1 / 60, food);
    duck.gesture = duck.state !== 'shake' ? null : duck.reaction === 'preen' ? 'preen' : 'shake';
    if (duck.state === 'shake' && was !== 'shake') { reactions++; assert.notEqual(duck.reaction, 'flap'); }
    was = duck.state;
  }
  assert.ok(reactions >= 2, `${reactions}`);
  assert.ok(food.countOn(duck) < ITCH, `zostało ${food.countOn(duck)}`);
});

test('kaczka reaguje od razu, gdy karma na niej wyląduje', () => {
  const duck = sitting();
  const food = new Food(() => 0.01);
  for (let i = 0; i < ITCH + 3; i++) dropFlake(food, ((i % 5) - 2) * 0.02, -0.7 + (Math.floor(i / 5) - 1) * 0.03);
  let landed = -1;
  let reacted = -1;
  for (let i = 0; i < 60 * 3 && reacted < 0; i++) {
    food.update(1 / 60, () => {}, [duck]);
    if (landed < 0 && food.countOn(duck) >= ITCH) landed = i;
    duck.update(1 / 60, food);
    if (duck.state === 'shake') reacted = i;
  }
  assert.ok(landed >= 0 && reacted >= 0 && reacted - landed < 60 * 0.6, `${landed} ${reacted}`);
});

test('dziób otwiera się na każde „kwa” i zamyka po nim', () => {
  // Dwa „kwa” po 0,15 s, przed nimi i między nimi cichy szum.
  const rate = 8000;
  const loud = (t: number) => (t > 0.1 && t < 0.25) || (t > 0.45 && t < 0.6);
  const samples = Float32Array.from({ length: rate * 0.7 }, (_, i) => Math.sin(i) * (loud(i / rate) ? 0.5 : 0.03));
  const voice = new Voice(opening(samples, rate));
  const seen: number[] = [];
  for (let open = voice.update(0.01); open !== null; open = voice.update(0.01)) seen.push(open);
  const at = (t: number) => seen[Math.round(t * 100)]!;
  assert.ok(at(0.05) < 0.02, 'przed głosem zamknięty');
  assert.ok(at(0.23) > 0.9 && at(0.58) > 0.9, 'na oba „kwa” szeroko');
  assert.ok(at(0.43) < 0.1, 'między nimi przymknięty');
  assert.ok(seen.at(-1)! < 0.02, 'na końcu zamknięty');
  assert.ok(seen.every((v, i) => i === 0 || Math.abs(v - seen[i - 1]!) < 0.35), 'bez skoku');
});

test('machając, kaczka cofa się zrywami: szybko w czasie zamachu, wolniej przed następnym', () => {
  for (const beats of BEATS) {
    assert.equal(travelled(beats, 0), 0);
    assert.ok(travelled(beats, 9) === 1);
    for (let t = 0; t < 3; t += 0.01) assert.ok(travelled(beats, t + 0.01) >= travelled(beats, t), 'nigdy nie wraca do przodu');
  }
  const pace = (t: number) => (travelled(5, t + 0.01) - travelled(5, t)) / 0.01;
  assert.ok(pace(1.56) > 2.5 * pace(1.47), 'czwarty, mocny zamach wyraźnie nią szarpie');
  assert.ok(pace(1.72) < 0.7 * pace(1.58), 'przed piątym zwalnia');
  assert.ok(travelled(5, 1.49) < 0.35, 'słabe zamachy przesuwają mało');
});

test('po machaniu kaczka nie wiosłuje od razu do przodu, tylko daje się nieść', () => {
  const duck = new DuckBrain({ x: 0, z: -0.7 });
  const food = new Food();
  duck.adrift = 1;
  const { x, z } = duck.position;
  for (let i = 0; i < 55; i++) duck.update(1 / 60, food);
  assert.ok(Math.hypot(duck.position.x - x, duck.position.z - z) < 0.001 && duck.speed === 0, 'sama nie rusza, porusza nią tylko pęd');
  for (let i = 0; i < 1800; i++) duck.update(1 / 60, food);
  assert.ok(Math.hypot(duck.position.x - x, duck.position.z - z) > 0.05, 'potem pływa dalej jak zwykle');
});

test('każdy zamach odrzuca tułów, a ten odbija i uspokaja się po machaniu', () => {
  const peak = (beats: Beats, from: number, to: number) => {
    let most = -Infinity, least = Infinity;
    for (let t = from; t < to; t += 0.005) {
      most = Math.max(most, recoil(beats, t));
      least = Math.min(least, recoil(beats, t));
    }
    return { most, least };
  };
  for (const beats of BEATS) {
    assert.equal(recoil(beats, 0), 0);
    assert.ok(Math.abs(recoil(beats, 3.4)) < 0.03, 'na końcu spokój');
    assert.ok(peak(beats, 0, 4).most <= 1 && peak(beats, 0, 4).least < 0, 'odbija w drugą stronę');
  }
  assert.ok(peak(6, 0.17, 0.7).most < 0.4 * peak(6, 1.49, 2.2).most, 'leniwy pierwszy zamach odrzuca dużo słabiej');
});
