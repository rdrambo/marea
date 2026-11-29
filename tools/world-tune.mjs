// World tuning loop (plan phase 3): perturb rule parameters, never outcomes or the yardstick.
// node tools/world-tune.mjs [minutes=90] [maxIters=300] [worldSeeds=1,...,8]  (held-out: 9-12)   (0 0 <seeds> just scores)
// Objective: median score over every roster x world seed, tiebreak mean.
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync, appendFileSync } from 'node:fs';
import { runPool } from './pool.mjs';
import { WORLD_PARAMS } from '../world/params.js';
import { makeRng } from '../lib/prng.js';

const minutes = Number(process.argv[2] ?? 90), maxIters = Number(process.argv[3] ?? 300);
const WSEEDS = (process.argv[4] ?? '1,2,3,4,5,6,7,8').split(',').map(Number);
const ROSTERS = readdirSync('runs').filter((d) => existsSync(`runs/${d}/roster.json`)).map(Number).sort((a, b) => a - b);
// Frozen: run length, budget, map size, snapshot cadence, starting band (yardsticks and run settings).
const FROZEN = new Set(['W', 'H', 'years', 'budgetMs', 'snapEvery', 'startPop']);
const KNOBS = Object.keys(WORLD_PARAMS).filter((k) => !FROZEN.has(k));
const INT = new Set(['rivers', 'splitCells', 'migrateCool']);
// parameter bounds (DECISIONS.md "Phase 3"): domestication can't demand better land than ordinary plains
const BOUNDS = { domFert: [0, 1] };
const job = new URL('./world-job.mjs', import.meta.url).href;
const rng = makeRng(Date.now() >>> 0); // the search needn't replay; the worlds it scores do
mkdirSync('runs/tuning', { recursive: true });
const logf = 'runs/tuning/world.jsonl', outf = 'runs/tuning/world.log';
// console output also goes to a file in the repo, so a restart can't wipe the record
const say = (s) => { console.log(s); appendFileSync(outf, s + '\n'); };

const tasks = (params) => ROSTERS.flatMap((roster) => WSEEDS.map((seed) => ({ roster, seed, params })));
async function evaluate(params) {
  const res = await runPool(job, tasks(params));
  const sc = res.map((r) => r.score).sort((a, b) => a - b), m = sc.length >> 1;
  return { median: sc.length % 2 ? sc[m] : (sc[m - 1] + sc[m]) / 2, mean: sc.reduce((a, b) => a + b, 0) / sc.length, passing: sc.filter((s) => s >= 0.7).length, res };
}
const summary = (res) => res.map((r) => ({ r: r.roster, s: r.seed, score: +r.score.toFixed(3), parts: Object.fromEntries(Object.entries(r.parts).map(([k, v]) => [k, +v.toFixed(2)])), gates: Object.entries(r.gates).filter(([, v]) => !v).map(([k]) => k), raw: r.raw }));
const partMedians = (res) => Object.fromEntries(Object.keys((res.find((r) => Object.keys(r.parts).length) ?? res[0]).parts).map((k) => { const v = res.map((r) => r.parts[k] ?? 0).sort((a, b) => a - b); return [k, +v[v.length >> 1].toFixed(2)]; }));
const extinctions = (res) => res.filter((r) => r.raw.extinct !== null).map((r) => `${r.roster}/${r.seed}@${r.raw.extinct}`);
const better = (a, b) => a.median > b.median + 1e-9 || (Math.abs(a.median - b.median) < 1e-9 && a.mean > b.mean);
const crashes = (res) => res.filter((r) => r.raw.error).length;
const line = (ev) => `crashed ${crashes(ev.res)} | med ${ev.median.toFixed(3)} mean ${ev.mean.toFixed(3)} pass ${ev.passing}/${ev.res.length} | parts ${JSON.stringify(partMedians(ev.res))} | people extinct ${extinctions(ev.res).length}`;

const end = Date.now() + minutes * 60e3;
let best = structuredClone(WORLD_PARAMS), bestEval = await evaluate(best);
say(`start ${new Date().toISOString()} seeds ${WSEEDS} ${line(bestEval)}`);
appendFileSync(logf, JSON.stringify({ at: new Date().toISOString(), iter: 0, worldSeeds: WSEEDS, median: bestEval.median, mean: bestEval.mean, passing: bestEval.passing, runs: summary(bestEval.res), params: best }) + '\n');
let it = 0;
while (Date.now() < end && it < maxIters) {
  it++;
  const cand = structuredClone(best), changed = [];
  for (let j = 0, k = 1 + rng.int(3); j < k; j++) {
    // mostly small steps; sometimes a big one, so a part stuck far outside its band can still move
    const name = rng.pick(KNOBS), f = rng.chance(0.3) ? Math.exp(rng.normal() * 1.2) : 1 + rng.normal() * 0.3;
    if (Array.isArray(cand[name])) cand[name] = cand[name].map((v) => +(v * f).toPrecision(3));
    else { let v = cand[name] * f; if (INT.has(name)) v = Math.max(1, Math.round(v)); cand[name] = +v.toPrecision(3); }
    if (BOUNDS[name]) cand[name] = Math.min(BOUNDS[name][1], Math.max(BOUNDS[name][0], cand[name]));
    changed.push(`${name}=${JSON.stringify(cand[name])}`);
  }
  const ev = await evaluate(cand), won = better(ev, bestEval);
  say(`#${it} ${won ? 'KEEP' : '    '} ${line(ev)} | ${changed.join(' ')}`);
  appendFileSync(logf, JSON.stringify({ at: new Date().toISOString(), iter: it, won, changed, median: ev.median, mean: ev.mean, passing: ev.passing, parts: partMedians(ev.res), extinct: extinctions(ev.res) }) + '\n');
  if (won) { best = cand; bestEval = ev; }
}
if (it > 0) {
  let src = readFileSync('world/params.js', 'utf8');
  for (const name of KNOBS) src = src.replace(new RegExp(`(\\b${name}: )(\\[[^\\]]*\\]|[-0-9.e]+)`), `$1${JSON.stringify(best[name]).replace(/,/g, ', ')}`);
  writeFileSync('world/params.js', src);
}
say(`best ${line(bestEval)} iters ${it}`);
for (const r of summary(bestEval.res)) say(`  roster ${r.r} world ${r.s}: ${r.score} ${r.gates.length ? 'FAILED ' + r.gates.join(',') : ''} | ${JSON.stringify(r.parts)} | ${JSON.stringify(r.raw)}`);
