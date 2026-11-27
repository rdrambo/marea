import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeRng } from '../lib/prng.js';
import { dsin, dtanh } from '../lib/dmath.js';
import { serve } from '../tools/serve.mjs';
import { launch } from '../tools/browser.mjs';

// The fingerprint covers every rng method plus dmath, so a browser match proves replay.
const fingerprint = `(${(makeRng, dsin, dtanh) => {
  const r = makeRng(12345), f = r.fork('x'), out = [];
  for (let i = 0; i < 2000; i++) out.push(r.u32(), r.float(), r.normal(), r.int(97), f.u32(), dsin(i * 0.37), dtanh(i * 0.01 - 10));
  return out.join(',');
}})`;
const run = (src) => eval(src)(makeRng, dsin, dtanh);

test('same seed replays, different seed differs', () => {
  assert.equal(run(fingerprint), run(fingerprint));
  const a = makeRng(1), b = makeRng(2);
  assert.notEqual(a.u32(), b.u32());
});

test('dmath is accurate enough', () => {
  for (let x = -20; x <= 20; x += 0.01) {
    assert.ok(Math.abs(dsin(x) - Math.sin(x)) < 1e-6, `dsin ${x}`);
    assert.ok(Math.abs(dtanh(x) - Math.tanh(x)) < 3e-4, `dtanh ${x}`);
  }
});

test('browser replays identically to Node', async () => {
  const server = await serve(0);
  const browser = await launch();
  try {
    const page = await browser.newPage();
    await page.goto(`http://localhost:${server.address().port}/lib/prng.js`);
    const inBrowser = await page.evaluate(async (src) => {
      const { makeRng } = await import('/lib/prng.js');
      const { dsin, dtanh } = await import('/lib/dmath.js');
      return eval(src)(makeRng, dsin, dtanh);
    }, fingerprint);
    assert.equal(inBrowser, run(fingerprint));
  } finally { await browser.close(); server.close(); }
});
