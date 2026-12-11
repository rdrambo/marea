// Headless tank run: node tools/tank-run.mjs <seed> [ticks] [--quiet]
import { createTank } from '../tank/sim.js';
import { scoreTank } from '../tank/score.js';

const seed = Number(process.argv[2] ?? 1), ticks = Number(process.argv[3] ?? 40000);
const quiet = process.argv.includes('--quiet');
const t0 = performance.now();
const tank = createTank(seed, { ticks });
for (let t = 0; t < ticks; t++) {
  tank.step();
  if (!quiet && tank.tick % 2000 === 0) {
    const alive = [...tank.species.values()].filter((s) => s.extinct === null);
    const desc = alive.map((s) => `${s.id}:${s.count}${s.traits ? `/d${s.traits.diet.toFixed(2)}s${s.traits.size.toFixed(2)}` : ''}`).join(' ');
    console.log(`t${tank.tick} pop ${tank.creatures.length} sp ${alive.length} ${((performance.now() - t0) / tank.tick).toFixed(2)}ms/t | ${desc.slice(0, 160)}`);
  }
  if (!tank.creatures.length) { console.log('all dead at', tank.tick); break; }
}
const s = scoreTank(tank);
console.log(JSON.stringify({ seed, score: +s.score.toFixed(3), parts: Object.fromEntries(Object.entries(s.parts).map(([k, v]) => [k, +v.toFixed(2)])), species: tank.species.size, alive: s.alive, fossils: tank.log.events.filter((e) => e.type === 'fossil').length, ms: Math.round(performance.now() - t0) }));
