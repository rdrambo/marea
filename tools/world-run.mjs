// Headless world run: node tools/world-run.mjs <rosterSeed> [worldSeed=1] [--save]
// --save writes runs/<rosterSeed>/world-events.jsonl and world/snap-<year>.json every P.snapEvery years.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createWorld } from '../world/sim.js';
import { scoreWorld } from '../world/score.js';

const rs = Number(process.argv[2] ?? 1), ws = Number(process.argv[3] ?? 1), save = process.argv.includes('--save');
const roster = JSON.parse(readFileSync(`runs/${rs}/roster.json`, 'utf8'));
const t0 = performance.now();
const w = createWorld(roster, ws);
if (save) mkdirSync(`runs/${rs}/world`, { recursive: true });
for (let y = 0; y < w.P.years; y++) {
  if (save && y % w.P.snapEvery === 0) writeFileSync(`runs/${rs}/world/snap-${y}.json`, JSON.stringify(w.snapshot()));
  w.step();
  if (!save && y % 500 === 0) { const live = w.polities.filter((p) => p.alive); console.log(`y${y} polities ${live.length} pop ${Math.round(live.reduce((a, p) => a + p.pop, 0))} tech ${live.map((p) => p.tech).join('')}`); }
}
const ms = performance.now() - t0;
if (save) writeFileSync(`runs/${rs}/world-events.jsonl`, w.log.toJSONL());
const s = scoreWorld(w, ms);
const counts = {}; for (const e of w.log.events) counts[e.type] = (counts[e.type] || 0) + 1;
console.log(JSON.stringify({ roster: rs, world: ws, score: +s.score.toFixed(3), gates: s.gates, parts: s.parts, people: w.people?.id, extinct: w.extinctYear, ms: Math.round(ms), events: counts }));
