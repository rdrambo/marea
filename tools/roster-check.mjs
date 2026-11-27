// Roster validator: JSON Schema + parents exist + tick order. node tools/roster-check.mjs runs/*/roster.json
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import Ajv from 'ajv';

const schema = JSON.parse(readFileSync(new URL('../schemas/roster.schema.json', import.meta.url)));
const check = new Ajv({ allErrors: true }).compile(schema);

export function validateRoster(r) {
  const errs = [];
  if (!check(r)) return check.errors.map((e) => `${e.instancePath} ${e.message}`);
  const byId = new Map(r.species.map((s) => [s.id, s]));
  if (byId.size !== r.species.length) errs.push('duplicate species ids');
  for (const s of r.species) {
    if (s.parent !== null) {
      const p = byId.get(s.parent);
      if (!p) errs.push(`${s.id}: parent ${s.parent} missing`);
      else if (p.appeared > s.appeared) errs.push(`${s.id}: appeared before its parent`);
    }
    if (s.extinct !== null && (s.extinct < s.appeared || s.extinct > r.meta.ticks)) errs.push(`${s.id}: extinct tick out of order`);
    if (s.fossils.some((f) => f.tick < s.appeared || (s.extinct !== null && f.tick > s.extinct))) errs.push(`${s.id}: fossil outside its lifetime`);
  }
  return errs;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let bad = 0;
  for (const f of process.argv.slice(2)) {
    const errs = validateRoster(JSON.parse(readFileSync(f, 'utf8')));
    console.log(errs.length ? `FAIL ${f}\n  ${errs.join('\n  ')}` : `ok   ${f}`);
    bad += errs.length > 0;
  }
  process.exit(bad ? 1 : 0);
}
