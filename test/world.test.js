import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createWorld, assignRoles } from '../world/sim.js';

const roster = JSON.parse(readFileSync(new URL('../runs/2/roster.json', import.meta.url)));
const state = (w) => JSON.stringify([w.snapshot(), w.log.events]);

test('world replays identically from the same roster and seed', () => {
  const a = createWorld(roster, 3), b = createWorld(roster, 3), c = createWorld(roster, 4);
  a.run(600); b.run(600); c.run(600);
  assert.equal(state(a), state(b));
  assert.notEqual(state(a), state(c));
});

test('replay from a snapshot matches the headless run', () => {
  const full = createWorld(roster, 3);
  full.run(700);
  const snap = JSON.parse(JSON.stringify(full.snapshot())); // through JSON, as a saved file would be
  const events = JSON.parse(JSON.stringify(full.log.events));
  full.run(500);
  const resumed = createWorld(roster, 3);
  resumed.restore(snap, events);
  resumed.run(500);
  assert.equal(resumed.year, 1200);
  assert.equal(state(resumed), state(full));
});

test('the people are the survivor with the most brain + schooling + kin hunting', () => {
  const sp = (id, brain, schooling, kinHunting, extinct = null) => ({ id, extinct, peakPop: 10, range: ['slope'],
    traits: { size: 0.5, diet: 0.2, brain }, behaviors: { fleeing: 0, schooling, kinHunting } });
  const r = { species: [sp('S1', 0.9, 0.9, 0.9, 50), sp('S2', 0.25, 0.5, 0), sp('S3', 0.5, 0.25, 0.25), sp('S4', 0.25, 0.5, 0)] };
  assert.equal(assignRoles(r).people.id, 'S3'); // S1 scores higher but is extinct
  r.species[2].traits.brain = 0;
  assert.equal(assignRoles(r).people.id, 'S2'); // S2 and S4 tie at 0.75: lowest id wins
  assert.ok(!assignRoles(r).roles.some((x) => x.id === 'S2'), 'the people are not wildlife');
});

test('world replays identically in the browser', async () => {
  const { serve } = await import('../tools/serve.mjs');
  const { launch } = await import('../tools/browser.mjs');
  const w = createWorld(roster, 5); w.run(400);
  const server = await serve(0), browser = await launch();
  try {
    const page = await browser.newPage();
    await page.goto(`http://localhost:${server.address().port}/lib/prng.js`);
    const inBrowser = await page.evaluate(async (roster) => {
      const { createWorld } = await import('/world/sim.js');
      const w = createWorld(roster, 5); w.run(400);
      return JSON.stringify([w.snapshot(), w.log.events]);
    }, roster);
    assert.equal(inBrowser, state(w));
  } finally { await browser.close(); server.close(); }
});

test('a drought cuts the land a polity can farm', () => {
  const dry = createWorld(roster, 3, { droughtP: 1 }), wet = createWorld(roster, 3, { droughtP: 0 });
  dry.step(); wet.step();
  assert.ok(dry.log.events.some((e) => e.type === 'drought'));
  assert.ok(dry.polities[0].K < wet.polities[0].K * 0.9, `K ${dry.polities[0].K} vs ${wet.polities[0].K}`);
  assert.ok(dry.polities[0].recent.length > 0, 'the drought becomes a cause of what happens next');
});

test('a realm that breaks up loses its institutions', () => {
  const w = createWorld(JSON.parse(readFileSync(new URL('../runs/5/roster.json', import.meta.url))), 1);
  w.run(3000);
  const ev = w.log.events;
  let checked = 0;
  for (const brk of ev.filter((e) => e.type === 'split' || e.type === 'collapse')) {
    const pid = brk.actors[0], parent = w.polities[+pid.slice(1)];
    const ended = new Set(ev.filter((e) => e.type === 'institution-end' && e.actors[0] === pid && e.tick === brk.tick).map((e) => e.data.type));
    const before = parent.inst.filter((i) => i.founded < brk.tick && (i.end === null || i.end >= brk.tick));
    const kept = brk.type === 'split' && ended.size === 0; // a split where the founders kept the larger half
    if (!before.length || kept) continue;
    for (const i of before) assert.ok(ended.has(i.type), `${pid}'s ${i.type} survived ${brk.type} ${brk.id}`);
    checked++;
  }
  assert.ok(checked > 0, 'no break-up of a realm with institutions happened to test');
});

test('institutions are founded by chance, not the moment a polity is big enough', () => {
  const never = createWorld(roster, 3, { instP: 0, instPop: [1, 1, 1, 1], domFert: 0 });
  never.run(1500);
  assert.ok(never.polities.some((p) => p.tech >= 2), 'test needs a polity past foraging');
  assert.equal(never.log.events.filter((e) => e.type === 'institution').length, 0);
  const always = createWorld(roster, 3, { instP: 1, instPop: [1, 1, 1, 1], domFert: 0 });
  always.run(1500);
  assert.ok(always.log.events.some((e) => e.type === 'institution'));
});

test("the people's tank behaviour seeds their culture", () => {
  const tweak = (schooling, kinHunting, brain) => {
    const r = structuredClone(roster);
    for (const s of r.species) { Object.assign(s.behaviors, { schooling, kinHunting }); s.traits.brain = brain; } // same people either way
    return createWorld(r, 3).polities[0].culture;
  };
  const shy = tweak(0.6, 0, 0), bold = tweak(1, 1, 1);
  assert.ok(bold[0] > shy[0] + 0.3, `aggression ${shy[0]} -> ${bold[0]}`);
  assert.ok(bold[3] > shy[3] + 0.3, `novelty ${shy[3]} -> ${bold[3]}`);
});

test('contact counts neighbour pairs, not log lines', async () => {
  const { scoreWorld } = await import('../world/score.js');
  const ev = (id, type, actors) => ({ id: `E${id}`, tick: id, type, actors, causes: [] });
  // one pair re-forms its trade route 10 times and fights once: mixed relations, so contact passes
  const events = [...Array(10)].map((_, i) => ev(i + 1, 'trade-route', ['P1', 'P2'])).concat(ev(11, 'war', ['P2', 'P1']));
  const w = { log: { events }, stats: [[2, 0.5]], polities: [], P: { budgetMs: 1e9, years: 1 }, extinctYear: null };
  assert.equal(scoreWorld(w).parts.contact, 1);
  // ten trading pairs and one fighting pair: 91% trade, so it fails
  const many = [...Array(10)].map((_, i) => ev(i + 1, 'trade-route', ['P1', `P${i + 2}`])).concat(ev(11, 'war', ['P1', 'P2']));
  assert.equal(scoreWorld({ ...w, log: { events: many } }).parts.contact, 0);
});
