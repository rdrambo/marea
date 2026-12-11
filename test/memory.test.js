// Phase 4: cultural memory (SPEC.md section 4, DECISIONS.md "Phase 4").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createWorld } from '../world/sim.js';

const load = (r) => JSON.parse(readFileSync(new URL(`../runs/${r}/roster.json`, import.meta.url)));
const CULTURE = new Set(['discovery', 'myth', 'myth-version', 'totem', 'origin-story']);
const history = (w) => JSON.stringify([w.log.events.filter((e) => !CULTURE.has(e.type)).map((e) => [e.tick, e.type, e.actors]), w.stats]);

// one long run shared by the trace tests: roster 55 grows myths in every seed tried
const roster = load(55);
const w = createWorld(roster, 1); w.run(5000);
const byId = new Map(w.log.events.map((e) => [e.id, e]));
const of = (t) => w.log.events.filter((e) => e.type === t);

test('myths never change the history they grow out of', () => {
  const quiet = createWorld(roster, 1, { digP: 0, mythSpread: 0, mythWar: 0 });
  quiet.run(5000);
  assert.ok(of('myth').length > 0 && !quiet.log.events.some((e) => e.type === 'myth'));
  assert.equal(history(w), history(quiet));
});

test('every discovery cites a real tank fossil of an extinct species', () => {
  const fossilIds = new Map(roster.species.flatMap((s) => s.fossils.map((f) => [f.id, s])));
  assert.ok(of('discovery').length > 0);
  for (const e of of('discovery')) {
    const s = fossilIds.get(e.causes[0]);
    assert.ok(s, `${e.id} cites unknown fossil ${e.causes[0]}`);
    assert.equal(s.id, e.data.species);
    assert.notEqual(s.extinct, null);
  }
  assert.equal(new Set(of('discovery').map((e) => e.data.fossil)).size, of('discovery').length, 'a fossil is found once');
});

test('monster myths grow from large hunters and distort them', () => {
  const sizes = roster.species.map((s) => s.traits.size).sort((a, b) => a - b), med = sizes[sizes.length >> 1];
  for (const e of of('myth')) {
    const d = byId.get(e.causes[0]), s = roster.species.find((x) => x.id === d.data.species);
    assert.equal(d.type, 'discovery');
    assert.ok(s.traits.diet > 0.5 && s.traits.size >= med, `${s.id} is not a large hunter`);
    assert.ok(e.data.size >= s.traits.size * 1.5 && e.data.size <= s.traits.size * 3 + 0.01, 'size x1.5-3');
    assert.ok(e.data.segments !== s.traits.segments || e.data.limbs !== s.traits.appendages, 'a part miscounted');
    assert.ok(e.data.power);
  }
});

test('myth versions form a family tree back to a find', () => {
  assert.ok(of('myth-version').length > 0);
  for (const e of of('myth-version')) {
    const parent = byId.get(e.causes[0]), via = byId.get(e.causes[1]);
    assert.ok(parent && ['myth', 'myth-version'].includes(parent.type) && parent.data.myth === e.data.myth);
    assert.ok(parent.tick <= e.tick && via && via.tick <= e.tick);
    assert.ok(['trade-route', 'war', 'absorbed', 'split', 'migration', 'collapse'].includes(via.type), via.type);
  }
});

test('origin stories tell the true ancestor chain, some of it garbled', () => {
  const parent = new Map(roster.species.map((s) => [s.id, s.parent]));
  const truth = []; for (let x = w.people.id; x; x = parent.get(x)) truth.unshift(x);
  assert.ok(of('origin-story').length > 0);
  let kept = 0, all = 0;
  for (const e of of('origin-story')) {
    assert.deepEqual(e.data.ancestors.map((a) => a.id), truth);
    for (const a of e.data.ancestors) { const t = roster.species.find((s) => s.id === a.id).traits; all++; kept += a.symmetry === t.symmetry; }
  }
  assert.ok(kept < all && kept > all / 2, `symmetry kept ${kept}/${all}`);
});

test('a lost animal stays sacred', () => {
  // roster 3 as tank-3 left it (a frozen fixture): the people's only game animal dies out; they go on
  // revering it. Tank-4 rosters keep their wildlife alive, so this case no longer arises in runs/.
  const r3 = createWorld(JSON.parse(readFileSync(new URL('./fixtures/roster3-tank3.json', import.meta.url))), 1); r3.run(5000);
  const lost = r3.wild.find((x) => x.extinct !== null);
  assert.ok(lost, 'test needs an extinct animal');
  const live = r3.polities.filter((p) => p.alive && p.totem);
  assert.ok(live.length > 0 && live.every((p) => p.totem === lost.id));
});

test('replay from a late snapshot keeps the myths', () => {
  const a = createWorld(roster, 1); a.run(3000);
  const snap = JSON.parse(JSON.stringify(a.snapshot())), events = JSON.parse(JSON.stringify(a.log.events));
  a.run(600);
  const b = createWorld(roster, 1); b.restore(snap, events); b.run(600);
  assert.equal(JSON.stringify([b.snapshot(), b.log.events]), JSON.stringify([a.snapshot(), a.log.events]));
});
