// Full tank run -> runs/<seed>/{roster.json, tank-events.jsonl, tank-census.json}
// node tools/tank-export.mjs <seed> [<seed> ...]
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { createTank } from '../tank/sim.js';
import { scoreTank } from '../tank/score.js';
import { buildRoster } from '../tank/roster.js';
import { validateRoster } from './roster-check.mjs';

for (const seed of process.argv.slice(2).map(Number)) {
  const t0 = performance.now();
  const t = createTank(seed);
  for (let i = 0; i < t.P.ticks && t.creatures.length; i++) t.step();
  const roster = buildRoster(t), errs = validateRoster(roster);
  if (errs.length) { console.error(`seed ${seed} roster invalid:\n  ${errs.join('\n  ')}`); process.exitCode = 1; continue; }
  const dir = `runs/${seed}`;
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/roster.json`, JSON.stringify(roster, null, 1));
  writeFileSync(`${dir}/tank-events.jsonl`, t.log.toJSONL());
  writeFileSync(`${dir}/tank-census.json`, JSON.stringify(t.census.map((c) => [c.tick, c.total, c.counts])));
  const s = scoreTank(t);
  const idx = existsSync('runs/index.json') ? JSON.parse(readFileSync('runs/index.json', 'utf8')) : { runs: [] };
  idx.runs = idx.runs.filter((r) => r.seed !== seed).concat({ seed, tankScore: +s.score.toFixed(3), species: roster.species.length, alive: roster.species.filter((x) => x.extinct === null).length });
  idx.runs.sort((a, b) => b.tankScore - a.tankScore);
  writeFileSync('runs/index.json', JSON.stringify(idx, null, 1));
  console.log(`seed ${seed}: score ${s.score.toFixed(3)}, ${roster.species.length} species (${roster.species.filter((x) => x.extinct === null).length} alive), ${t.log.size} events, ${Math.round(performance.now() - t0)}ms`);
}
