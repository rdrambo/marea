// Build a museum: node tools/museum-build.mjs <rosterSeed> [worldSeed=1]
// Runs the world, digs, curates, validates, and writes runs/<r>/museum/w<w>/
// {finds.json, key.json, museum.json, world-events.jsonl}.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { runAndDig } from '../museum/build.js';
import { curate } from '../museum/curator.js';
import { validate, validateProse } from '../museum/validate.js';
import { existsSync } from 'node:fs';
import { parseJSONL } from '../lib/events.js';

const rs = Number(process.argv[2] ?? 1), ws = Number(process.argv[3] ?? 1);
const roster = JSON.parse(readFileSync(`runs/${rs}/roster.json`, 'utf8'));
const tankIds = new Set(parseJSONL(readFileSync(`runs/${rs}/tank-events.jsonl`, 'utf8')).map((e) => e.id));
for (const s of roster.species) tankIds.add(s.id);
const { world: w, finds, key } = runAndDig(roster, ws);
const museum = curate(JSON.parse(JSON.stringify(finds))); // the curator gets a copy of finds.json and nothing else
const v = validate(museum, finds, key, w.log.events, tankIds);
const dir = `runs/${rs}/museum/w${ws}`;
mkdirSync(dir, { recursive: true });
writeFileSync(`${dir}/finds.json`, JSON.stringify(finds));
writeFileSync(`${dir}/key.json`, JSON.stringify(key));
writeFileSync(`${dir}/museum.json`, JSON.stringify(museum, null, 1));
writeFileSync(`${dir}/world-events.jsonl`, w.log.toJSONL());
let prose = null;
if (existsSync(`${dir}/prose.json`)) prose = validateProse(JSON.parse(readFileSync(`${dir}/prose.json`, 'utf8')), museum);
const wings = {}; for (const x of museum.exhibits) wings[x.wing] = (wings[x.wing] || 0) + 1;
console.log(JSON.stringify({ roster: rs, world: ws, finds: finds.finds.length, peopleEnd: w.extinctYear, exhibits: museum.exhibits.length, wings, cross: v.cross, valid: v.ok, errors: v.errors.slice(0, 3), prose: prose && (prose.ok || prose.errors) }));
