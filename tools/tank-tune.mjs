// Tank tuning loop (plan phase 1): perturb rule parameters, never outcomes.
// node tools/tank-tune.mjs [minutes=40] [maxIters=200]
// Objective: median score over 5 seeds (the "3 of 5 above target" bar), tiebreak mean.
// Writes the best parameters back into tank/params.js and a log to runs/tuning/tank.jsonl.
import { readFileSync, writeFileSync, mkdirSync, appendFileSync } from 'node:fs';
import { runPool } from './pool.mjs';
import { TANK_PARAMS } from '../tank/params.js';
import { makeRng } from '../lib/prng.js';

const minutes = Number(process.argv[2] ?? 40), maxIters = Number(process.argv[3] ?? 200);
const SEEDS = [11, 22, 33, 44, 55];
const KNOBS = ['planktonGrowth', 'algaeGrowth', 'splitDist', 'minSpecies', 'mateDist', 'mutSigma', 'weightSigma',
  'attackCost', 'atkK', 'armorDef', 'huntEff', 'bodyFood', 'metaSize', 'metaArmor', 'budAt', 'tideAmp', 'tidePeriod',
  'lifeBase', 'currentStrength', 'kinBonus', 'lightDepth', 'speed'];
const INT = new Set(['minSpecies', 'tideAmp', 'tidePeriod', 'lifeBase']);
const job = new URL('./tank-job.mjs', import.meta.url).href;
const rng = makeRng(Date.now() >>> 0); // the search itself needn't replay; the sims it scores do
mkdirSync('runs/tuning', { recursive: true });
const logf = 'runs/tuning/tank.jsonl';

async function evaluate(params) {
  const res = await runPool(job, SEEDS.map((seed) => ({ seed, params })));
  const sc = res.map((r) => r.score).sort((a, b) => a - b);
  return { median: sc[2], mean: sc.reduce((a, b) => a + b, 0) / sc.length, passing: sc.filter((s) => s >= 0.7).length, res };
}
const better = (a, b) => a.median > b.median + 1e-9 || (Math.abs(a.median - b.median) < 1e-9 && a.mean > b.mean);

const end = Date.now() + minutes * 60e3;
let best = { ...TANK_PARAMS };
let bestEval = await evaluate(best);
console.log('start', bestEval.median.toFixed(3), bestEval.mean.toFixed(3), 'passing', bestEval.passing);
appendFileSync(logf, JSON.stringify({ at: new Date().toISOString(), iter: 0, ...bestEval, params: best }) + '\n');
let it = 0;
while (Date.now() < end && it < maxIters && bestEval.passing < 5) {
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
  appendFileSync(logf, JSON.stringify({ at: new Date().toISOString(), iter: it, won, changed, median: ev.median, mean: ev.mean, passing: ev.passing }) + '\n');
  if (won) { best = cand; bestEval = ev; }
}
// write back
let src = readFileSync('tank/params.js', 'utf8');
for (const name of KNOBS) src = src.replace(new RegExp(`(\\b${name}: )[-0-9.e]+`), `$1${best[name]}`);
writeFileSync('tank/params.js', src);
console.log('best', bestEval.median.toFixed(3), bestEval.mean.toFixed(3), 'passing', bestEval.passing, 'iters', it);
console.log(JSON.stringify(bestEval.res.map((r) => ({ seed: r.seed, score: +r.score.toFixed(3), parts: Object.fromEntries(Object.entries(r.parts).map(([k, v]) => [k, +v.toFixed(2)])) }))));
