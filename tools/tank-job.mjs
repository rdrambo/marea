// Worker job: one headless tank run -> score.
import { createTank } from '../tank/sim.js';
import { scoreTank } from '../tank/score.js';
export default function ({ seed, params }) {
  const t = createTank(seed, params);
  const T = t.P.ticks;
  for (let i = 0; i < T && t.creatures.length; i++) t.step();
  const s = scoreTank(t);
  return { seed, score: s.score, parts: s.parts, alive: t.creatures.length ? [...t.species.values()].filter((x) => x.extinct === null).length : 0 }; // a dead pool stops before its last census
}
