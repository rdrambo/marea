import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTank } from '../tank/sim.js';
import { createMotion } from '../tank/motion.js';

const fp = (t) => JSON.stringify([t.log.events, t.creatures.map((c) => [c.id, c.x, c.y, c.e, c.hx, c.hy, c.age])]);

test('motion layer is visual only: the sim runs byte-identical with it watching', () => {
  const plain = createTank(7); plain.run(1500);
  const t = createTank(7), m = createMotion();
  let time = 0;
  for (let i = 0; i < 1500; i++) { t.step(); time += 1 / 60; m.update(t.creatures, 1 / 60, time, t.tick, 30); for (const c of t.creatures) m.pose(c, time); }
  assert.equal(fp(t), fp(plain));
});

test('visual heading turns smoothly, under its gait cap', () => {
  const t = createTank(55); t.run(3000);
  const m = createMotion(); let time = 0; const prev = new Map(); let worst = 0;
  for (let f = 0; f < 300; f++) {
    if (f % 2 === 0) t.step();
    time += 1 / 60; m.update(t.creatures, 1 / 60, time, t.tick, 30);
    for (const c of t.creatures) {
      const a = m.pose(c, time).ang;
      if (prev.has(c.id)) worst = Math.max(worst, Math.abs(Math.atan2(Math.sin(a - prev.get(c.id)), Math.cos(a - prev.get(c.id)))) * 60);
      prev.set(c.id, a);
    }
  }
  assert.ok(worst <= 3.01, `worst turn ${worst.toFixed(2)} rad/s`); // stalk cap 1.5 rad/s, doubled in a lunge
});

test('a creature that jumps far (scrub, nudge) snaps instead of sliding across the tank', () => {
  const m = createMotion(), c = { id: 1, x: 10, y: 10, hx: 1, hy: 0, diet: 0, bilateral: false, speedMul: 0.1 };
  m.update([c], 1 / 60, 0, 0, 0);
  c.x = 80; m.update([c], 1 / 60, 1 / 60, 1, 0);
  assert.equal(m.pose(c, 0).x, 80);
});
