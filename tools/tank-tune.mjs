// Tank tuning loop (plan phase 1): perturb rule parameters, never outcomes.
// node tools/tank-tune.mjs [minutes=40] [maxIters=200] [seeds=11,22,...]   (0 0 <seeds> just scores the current params)
// Objective: median score over the seeds, tiebreak mean.
// Writes the best parameters back into tank/params.js and a log to runs/tuning/tank.jsonl.
import { readFileSync, writeFileSync, mkdirSync, appendFileSync } from 'node:fs';
import { runPool } from './pool.mjs';
import { TANK_PARAMS } from '../tank/params.js';
import { makeRng } from '../lib/prng.js';

const minutes = Number(process.argv[2] ?? 40), maxIters = Number(process.argv[3] ?? 200);
const SEEDS = (process.argv[4] ?? '11,22,33,44,55,1,2,3,4,5').split(',').map(Number);
// Rules only. Yardsticks (minSpecies, splitDist, clusterEvery) are frozen: DECISIONS.md "Phase 1 - tuning".
const KNOBS = ['planktonGrowth', 'algaeGrowth', 'mateDist', 'mutSigma', 'weightSigma',
  'attackCost', 'atkK', 'armorDef', 'huntEff', 'bodyFood', 'metaSize', 'metaArmor', 'budAt', 'tideAmp', 'tidePeriod',
  'lifeBase', 'currentStrength', 'kinBonus', 'lightDepth', 'speed',
  'turnRate', 'agility', 'wanderRate', 'confusion', 'handleTicks']; // last four: tank-4 steering rules
const INT = new Set(['tideAmp', 'tidePeriod', 'lifeBase', 'handleTicks']);
const job = new URL('./tank-job.mjs', import.meta.url).href;
const rng = makeRng(Date.now() >>> 0); // the search itself needn't replay; the sims it scores do
mkdirSync('runs/tuning', { recursive: true });
const logf = 'runs/tuning/tank.jsonl';

async function evaluate(params) {
  const res = await runPool(job, SEEDS.map((seed) => ({ seed, params })));
  const sc = res.map((r) => r.score).sort((a, b) => a - b);
  const m = sc.length >> 1;
  return { median: sc.length % 2 ? sc[m] : (sc[m - 1] + sc[m]) / 2, mean: sc.reduce((a, b) => a + b, 0) / sc.length, passing: sc.filter((s) => s >= 0.7).length, res };
}
// Per-seed summary for the log: total, each part, species alive at the end.
const seeds = (res) => res.map((r) => ({ seed: r.seed, score: +r.score.toFixed(3), alive: r.alive, parts: Object.fromEntries(Object.entries(r.parts).map(([k, v]) => [k, +v.toFixed(2)])) }));
const seedLine = (res) => seeds(res).map((r) => `  ${r.seed} ${r.score.toFixed(3)} alive ${r.alive} | ${Object.entries(r.parts).map(([k, v]) => `${k} ${v}`).join(' ')}`).join('\n');
const better = (a, b) => a.median > b.median + 1e-9 || (Math.abs(a.median - b.median) < 1e-9 && a.mean > b.mean);

const end = Date.now() + minutes * 60e3;
let best = { ...TANK_PARAMS };
let bestEval = await evaluate(best);
console.log('start', bestEval.median.toFixed(3), bestEval.mean.toFixed(3), 'passing', bestEval.passing);
console.log(seedLine(bestEval.res));
appendFileSync(logf, JSON.stringify({ at: new Date().toISOString(), iter: 0, seedList: SEEDS, median: bestEval.median, mean: bestEval.mean, passing: bestEval.passing, seeds: seeds(bestEval.res), params: best }) + '\n');
let it = 0;
while (Date.now() < end && it < maxIters && bestEval.passing < SEEDS.length) {
  it++;
  const cand = { ...best };
  const k = 1 + rng.int(3), changed = [];
  for (let j = 0; j < k; j++) {
    const name = rng.pick(KNOBS);
    let v = cand[name] * (1 + rng.normal() * 0.3);
    if (INT.has(name)) v = Math.max(1, Math.round(v));
    cand[name] = +v.toPrecision(3);
    changed.push(`${name}=${cand[name]}`);
  }
  const ev = await evaluate(cand);
  const won = better(ev, bestEval);
  console.log(`#${it} ${won ? 'KEEP' : '    '} med ${ev.median.toFixed(3)} mean ${ev.mean.toFixed(3)} pass ${ev.passing} | ${changed.join(' ')}`);
  console.log(seedLine(ev.res));
  appendFileSync(logf, JSON.stringify({ at: new Date().toISOString(), iter: it, won, changed, median: ev.median, mean: ev.mean, passing: ev.passing, seeds: seeds(ev.res) }) + '\n');
  if (won) { best = cand; bestEval = ev; }
}
// write back
let src = readFileSync('tank/params.js', 'utf8');
for (const name of KNOBS) src = src.replace(new RegExp(`(\\b${name}: )[-0-9.e]+`), `$1${best[name]}`);
writeFileSync('tank/params.js', src);
console.log('best', bestEval.median.toFixed(3), bestEval.mean.toFixed(3), 'passing', bestEval.passing, 'iters', it);
console.log(seedLine(bestEval.res));
