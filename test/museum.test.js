// Phase 5: the dig (SPEC.md section 5, DECISIONS.md "Phase 5").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runAndDig } from '../museum/build.js';
import { regionOf, dig } from '../museum/dig.js';

const roster = JSON.parse(readFileSync(new URL('../runs/8/roster.json', import.meta.url)));
const a = runAndDig(roster, 1);
const byId = new Map(a.world.log.events.map((e) => [e.id, e]));

test('the dig is deterministic', () => {
  const b = runAndDig(roster, 1);
  assert.equal(JSON.stringify(a.finds), JSON.stringify(b.finds));
  assert.equal(JSON.stringify(a.key), JSON.stringify(b.key));
});

test('the curator-facing file holds no event ids', () => {
  assert.ok(a.finds.finds.length > 50);
  assert.doesNotMatch(JSON.stringify(a.finds), /"[WT]\d+"/);
});

test('every find keys to a real world event, every survey entry to a roster species', () => {
  const sp = new Set(roster.species.map((s) => s.id));
  for (const f of a.finds.finds) assert.ok(byId.has(a.key.key[f.id]), f.id);
  for (const s of a.finds.survey) assert.ok(sp.has(a.key.key[s.id]), s.id);
});

test('undug regions yield nothing', () => {
  const { W, H } = a.finds.map, undug = new Set(a.finds.undug);
  assert.ok(undug.size > 0);
  for (const f of a.finds.finds) assert.ok(!undug.has(regionOf(f.x, f.y, W, H)) && f.region === regionOf(f.x, f.y, W, H));
});

// synthetic: the same event in the same cell, differing only in age, place or material
function synthetic(make) {
  const events = [], ctx = new Map();
  for (let i = 0; i < 4000; i++) { const e = make(i); events.push(e); ctx.set(e.id, { cell: e.cell, tongues: [], tech: e.tech ?? 1 }); }
  const map = { W: 60, H: 40, river: new Uint8Array(2400) };
  const out = dig({ events, ctx, cities: new Set([0]), map, years: 5000, roster, seed: 3, params: { undugShare: 0 } });
  const kept = new Set(Object.values(out.key.key));
  const rate = (f) => { const s = events.filter(f); return s.filter((e) => kept.has(e.id)).length / s.length; };
  return rate;
}
const ev = (i, tick, type, cell, data = {}) => ({ id: `W${i}`, tick, type, actors: [], loc: null, causes: [], data, cell });

test('old things are rarer than recent ones', () => {
  const rate = synthetic((i) => ev(i, i % 2 ? 100 : 4900, 'alliance', 500));
  assert.ok(rate((e) => e.tick === 100) < rate((e) => e.tick === 4900) - 0.2);
});

test('cities preserve more; stone outlasts wood', () => {
  const r1 = synthetic((i) => ev(i, 4000, 'alliance', i % 2 ? 0 : 500));
  assert.ok(r1((e) => e.cell === 0) > r1((e) => e.cell === 500) + 0.15);
  const r2 = synthetic((i) => (i % 2 ? ev(i, 4000, 'alliance', 500) : ev(i, 4000, 'famine', 500, { pop: 10, K: 8 })));
  assert.ok(r2((e) => e.type === 'alliance') > 3 * r2((e) => e.type === 'famine'));
});
