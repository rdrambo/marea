import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import Ajv from 'ajv';
import { makeLog, causalDepth } from '../lib/events.js';

const ajv = new Ajv({ allErrors: true });
const load = (n) => JSON.parse(readFileSync(new URL(`../schemas/${n}`, import.meta.url)));

test('schemas compile and events validate', () => {
  const ev = ajv.compile(load('event.schema.json'));
  ajv.compile(load('roster.schema.json'));
  const log = makeLog('T');
  const a = log.add(0, 'founding');
  const b = log.add(5, 'speciation', { causes: [a] });
  const c = log.add(9, 'extinction', { causes: [b, a], loc: { x: 1, y: 2 } });
  for (const e of log.events) assert.ok(ev(e), JSON.stringify(ev.errors));
  const byId = new Map(log.events.map((e) => [e.id, e]));
  assert.equal(causalDepth(byId, c), 3);
});
