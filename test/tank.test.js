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
