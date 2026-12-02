// Run a world with the dig recorder watching, then dig. Shared by tools/museum-build.mjs and tests.
import { createWorld } from '../world/sim.js';
import { makeDigRecorder, dig } from './dig.js';

export function runAndDig(roster, worldSeed, digParams = {}) {
  const w = createWorld(roster, worldSeed);
  const rec = makeDigRecorder(w);
  for (let y = 0; y < w.P.years; y++) { w.step(); rec.afterStep(); }
  const out = dig({ events: w.log.events, ctx: rec.ctx, cities: rec.cities, map: w.map, years: w.P.years, roster, seed: worldSeed,
    wildAlive: w.wild.filter((x) => x.extinct === null).map((x) => x.id), peopleAlive: w.extinctYear === null, people: w.people,
    params: digParams });
  return { world: w, ...out };
}
