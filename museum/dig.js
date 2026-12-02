// The dig (SPEC.md section 5, DECISIONS.md "Phase 5"). A preservation filter over the world log decides
// which events leave a find. Output is two files: finds.json (all the curator may read) and key.json
// (find id -> event id, for the validator and the reveal switch only). Deterministic: own PRNG stream.
import { makeRng } from '../lib/prng.js';

export const DIG_VERSION = 'dig-1';
export const DIG_PARAMS = {
  undugShare: 0.25,                                       // share of the 4x3 regions never dug
  material: { stone: 0.6, metal: 0.4, bone: 0.4, wood: 0.1 }, // SPEC: stone 0.6, metal 0.4, wood/cloth 0.1; bone added
  ageLoss: 0.7,                                           // p x (1 - ageLoss * age/years)
  placeBoost: 1.5,                                        // city or river cell
  dateSd: 0.06, dateBase: 20,                             // dating error: sd = dateSd * age + dateBase years
};

const RX = 4, RY = 3;
export const regionOf = (x, y, W, H) => Math.min(RX - 1, Math.floor(x / W * RX)) + RX * Math.min(RY - 1, Math.floor(y / H * RY));

// Body as bones show it: no colour, brain or behaviour. Teeth hint at diet.
export const bones = (t) => ({ symmetry: t.symmetry, segments: t.segments, limbs: t.appendages, size: t.size, armor: +t.armor.toFixed(2),
  teeth: t.diet > 0.6 ? 'blades' : t.diet < 0.35 ? 'grinders' : 'mixed' });

// Watches a running world and notes, for each event as it happens, what the dig needs that the log
// doesn't carry: where it happened (capital if the event has no place), the makers' speech and tech,
// and which cells were ever a town's capital.
export function makeDigRecorder(world) {
  const ctx = new Map(), cities = new Set();
  let seen = 0;
  const pol = (a) => (typeof a === 'string' && a[0] === 'P' ? world.polities[+a.slice(1)] : null);
  return {
    ctx, cities,
    afterStep() {
      const ev = world.log.events, W = world.P.W;
      for (; seen < ev.length; seen++) {
        const e = ev[seen], ps = e.actors.map(pol).filter(Boolean);
        const at = e.loc ? e.loc.y * W + e.loc.x : ps[0] ? ps[0].capital : -1;
        ctx.set(e.id, { cell: at, tongues: ps.map((p) => (p.tongue ? p.tongue.slice() : null)), tech: ps[0] ? ps[0].tech : 0 });
      }
      for (const p of world.polities) if (p.alive && p.pop >= world.P.townPop) cities.add(p.capital);
    },
  };
}

// What each event leaves behind, and what can still be read on it.
function artifactFor(e, c, sp, people) {
  const d = e.data, metal = c.tech >= 3;
  switch (e.type) {
    case 'alliance': return { artifact: 'treaty tablet', material: 'stone' };
    case 'famine': return { artifact: 'grain ledger', material: 'wood', content: { shortfall: +Math.max(0, 1 - d.K / d.pop).toFixed(2) } };
    case 'war': return { artifact: 'weapons cache', material: metal ? 'metal' : 'stone' };
    case 'myth': case 'myth-version': return { artifact: 'temple frieze', material: 'stone',
      content: { beast: { name: d.name, size: d.size, segments: d.segments, limbs: d.limbs, armor: d.armor, symmetry: d.symmetry, power: d.power } } };
    case 'institution': return { artifact: { dynasty: 'royal seal', temple: 'temple cornerstone', 'law code': 'law stone', guild: 'guild seal' }[d.type],
      material: d.type === 'dynasty' || d.type === 'guild' ? (metal ? 'metal' : 'stone') : 'stone', content: { kind: d.type } };
    case 'migration': return { artifact: 'grave goods far from home', material: metal ? 'metal' : 'wood',
      content: { body: people ? bones(people.traits) : null } };
    case 'collapse': return { artifact: 'burned layer', material: 'stone' };
    case 'plague': return { artifact: 'mass grave', material: 'bone', content: { body: people ? bones(people.traits) : null } };
    case 'domestication': return { artifact: 'penned animal bones', material: 'bone', content: { animal: bones(sp.get(d.species).traits) } };
    case 'totem': return { artifact: 'animal figure', material: 'stone', content: { animal: bones(sp.get(d.species).traits) } };
    case 'origin-story': return { artifact: 'origin frieze', material: 'stone',
      content: { ancestors: d.ancestors.map((a) => ({ name: a.name, size: a.size, segments: a.segments, limbs: a.limbs, symmetry: a.symmetry,
        teeth: a.diet > 0.6 ? 'blades' : a.diet < 0.35 ? 'grinders' : 'mixed' })) } };
    case 'discovery': return { artifact: 'fossil', material: 'stone', content: { bones: bones(sp.get(d.species).traits), depth: d.depth } };
    default: return null;
  }
}

export function dig({ events, ctx, cities, map, years, roster, seed, wildAlive = [], peopleAlive = false, people = null, params = {} }) {
  const D = { ...DIG_PARAMS, ...params };
  const { W, H, river } = map;
  const rng = makeRng(seed).fork(`dig-${roster.meta.seed}`); // differs per roster and world seed
  const sp = new Map(roster.species.map((s) => [s.id, s]));
  // some regions are never dug
  const regions = Array.from({ length: RX * RY }, (_, i) => i);
  const undug = new Set();
  for (let k = Math.round(D.undugShare * regions.length); k > 0; k--) undug.add(regions.splice(rng.int(regions.length), 1)[0]);
  const finds = [], key = {};
  for (const e of events) {
    const c = ctx.get(e.id);
    if (!c || c.cell < 0) continue;
    const a = artifactFor(e, c, sp, people);
    if (!a) continue;
    const x = c.cell % W, y = (c.cell / W) | 0, region = regionOf(x, y, W, H);
    const age = years - e.tick;
    const place = cities.has(c.cell) || river[c.cell] ? D.placeBoost : 1;
    const p = D.material[a.material] * (1 - D.ageLoss * age / years) * place;
    const roll = rng.float(), err = rng.normal() * (D.dateSd * age + D.dateBase); // drawn for every candidate: stable streams
    if (undug.has(region) || roll >= p) continue;
    const est = Math.round((e.tick + err) / 10) * 10, half = Math.round((0.04 * age + 25) / 10) * 10;
    const id = `F${finds.length}`;
    finds.push({ id, artifact: a.artifact, material: a.material, x, y, region, layer: +(age / years).toFixed(3),
      dated: { from: Math.max(0, est - half), to: Math.min(years, est + half) },
      scripts: c.tongues.filter(Boolean), ...(a.content ? { content: a.content } : {}) });
    key[id] = e.id;
  }
  // a field survey of what still lives, and whether the people do
  const survey = [];
  const look = (sid, o) => { const id = `L${survey.length}`; survey.push({ id, ...o }); key[id] = sid; };
  for (const sid of wildAlive) look(sid, { animal: bones(sp.get(sid).traits) });
  if (peopleAlive && people) look(people.id, { people: true, body: bones(people.traits) });
  return { finds: { v: DIG_VERSION, years, map: { W, H }, undug: [...undug].sort((a, b) => a - b), finds, survey }, key: { v: DIG_VERSION, key } };
}
