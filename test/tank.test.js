import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTank } from '../tank/sim.js';
import { scoreTank } from '../tank/score.js';
import { serve } from '../tools/serve.mjs';
import { launch } from '../tools/browser.mjs';

// Fingerprint = full event log + every creature's position and energy.
const fp = (t) => JSON.stringify([t.log.events, t.creatures.map((c) => [c.id, c.x, c.y, c.e])]);
const T = 1500;

test('tank replays identically, interventions included', () => {
  const run = () => { const t = createTank(7); t.run(600); t.intervene('meteor', { x: 100, y: 20 }); t.intervene('food', { x: 40, y: 40 }); t.run(T - 600); return fp(t); };
  assert.equal(run(), run());
  const other = createTank(8); other.run(T);
  assert.notEqual(fp(other), run());
});

test('tank replays identically in the browser', async () => {
  const t = createTank(7); t.run(T);
  const server = await serve(0), browser = await launch();
  try {
    const page = await browser.newPage();
    await page.goto(`http://localhost:${server.address().port}/lib/prng.js`);
    const inBrowser = await page.evaluate(async (T) => {
      const { createTank } = await import('/tank/sim.js');
      const t = createTank(7); t.run(T);
      return JSON.stringify([t.log.events, t.creatures.map((c) => [c.id, c.x, c.y, c.e])]);
    }, T);
    assert.equal(inBrowser, fp(t));
  } finally { await browser.close(); server.close(); }
});

test('rock refuge: nothing anchored on rock is ever eaten', () => {
  const t = createTank(55);
  let eaten = 0, clinging = 0;
  for (let i = 0; i < 4000; i++) {
    t.step();
    for (const c of t.creatures) if (c.anchored && t.rock[c.x | 0]) clinging++;
  }
  // killed creatures leave the list at the end of their tick, so watch them per step
  for (let i = 0; i < 4000; i++) {
    const before = t.creatures.slice();
    t.step();
    for (const c of before) if (c.killed) { eaten++; assert.ok(!(c.anchored && t.rock[c.x | 0]), `creature ${c.id} eaten in refuge`); }
  }
  assert.ok(eaten > 0 && clinging > 0, `test needs both kills (${eaten}) and clinging (${clinging})`);
});

test('a pool that dies out leaves no species marked alive', () => {
  const t = createTank(3, { metaBase: 2 }); // upkeep no creature can pay
  let i = 0;
  while (t.creatures.length && i++ < 2000) t.step();
  assert.equal(t.creatures.length, 0, 'pool should have died');
  assert.ok(t.tick % t.P.clusterEvery !== 0, 'death must fall between regular censuses to test the fix');
  const alive = [...t.species.values()].filter((s) => s.extinct === null).map((s) => s.id);
  assert.deepEqual(alive, []);
  const s = scoreTank(t);
  assert.equal(s.alive, 0);
  assert.ok(s.score <= 0.5, `survivor gate should cap a dead pool, got ${s.score}`);
});

test('filter feeding: a feeder in an empty cell eats from cells its body covers', () => {
  const t = createTank(11, { thinkEvery: 1e9, planktonGrowth: 0 }); // brains never run, so outputs stay as set; no regrowth to mask grazing
  t.step();
  const W = t.P.W, x = 10, y = Math.ceil(t.surfY[x]) + 5;
  const c = t.creatures[1];
  t.creatures.length = 0; t.creatures.push(c);
  Object.assign(c, { x: x + 0.5, y: y + 0.5, r: 2, diet: 0 });
  c.out.fill(0); c.out[2] = 1; // eat only
  const ring = [];
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if ((dx || dy) && dx * dx + dy * dy <= 4) ring.push((y + dy) * W + x + dx);
  t.plankton[y * W + x] = 0;
  for (const j of ring) t.plankton[j] = 1;
  t.step();
  const left = ring.reduce((s, j) => s + t.plankton[j], 0);
  assert.ok(left < ring.length - 0.1, `ring should be grazed, has ${left.toFixed(3)} of ${ring.length}`);
});
