import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTank } from '../tank/sim.js';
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
