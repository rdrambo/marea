// Worker job: one headless world run -> score.
import { readFileSync } from 'node:fs';
import { createWorld } from '../world/sim.js';
import { scoreWorld } from '../world/score.js';
const rosters = new Map();
export default function (task) {
  // a parameter set that crashes the sim scores 0 instead of killing the whole tuning run
  try { return run(task); } catch (e) { return { roster: task.roster, seed: task.seed, score: 0, parts: {}, gates: { crashed: false }, raw: { extinct: null, error: String(e.stack || e).slice(0, 300) } }; }
}
function run({ roster, seed, params }) {
  if (!rosters.has(roster)) rosters.set(roster, JSON.parse(readFileSync(new URL(`../runs/${roster}/roster.json`, import.meta.url))));
  const t0 = performance.now();
  const w = createWorld(rosters.get(roster), seed, params);
  for (let y = 0; y < w.P.years && performance.now() - t0 < w.P.budgetMs; y++) w.step();
  const s = scoreWorld(w, performance.now() - t0);
  return { roster, seed, score: s.score, parts: s.parts, gates: s.gates, raw: s.raw };
}
