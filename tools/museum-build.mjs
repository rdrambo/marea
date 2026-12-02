// Build a museum: node tools/museum-build.mjs <rosterSeed> [worldSeed=1]
// Runs the world, digs, and writes runs/<r>/museum/w<w>/{finds.json,key.json,world-events.jsonl}.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { runAndDig } from '../museum/build.js';

const rs = Number(process.argv[2] ?? 1), ws = Number(process.argv[3] ?? 1);
const roster = JSON.parse(readFileSync(`runs/${rs}/roster.json`, 'utf8'));
const { world: w, finds, key } = runAndDig(roster, ws);
const dir = `runs/${rs}/museum/w${ws}`;
mkdirSync(dir, { recursive: true });
writeFileSync(`${dir}/finds.json`, JSON.stringify(finds));
writeFileSync(`${dir}/key.json`, JSON.stringify(key));
writeFileSync(`${dir}/world-events.jsonl`, w.log.toJSONL());
const by = {}; for (const f of finds.finds) by[f.artifact] = (by[f.artifact] || 0) + 1;
console.log(JSON.stringify({ roster: rs, world: ws, finds: finds.finds.length, survey: finds.survey.length, undug: finds.undug, peopleEnd: w.extinctYear, by }));
