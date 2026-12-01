// World sim (SPEC.md section 3). Reads only a roster. Deterministic: same roster + seed + params
// = same history, in Node or the browser. One step = one year.
import { makeRng } from '../lib/prng.js';
import { clamp } from '../lib/dmath.js';
import { makeLog } from '../lib/events.js';
import { WORLD_PARAMS } from './params.js';

export const WORLD_VERSION = 'world-5';
export const TERRAIN = ['ocean', 'coast', 'plains', 'forest', 'hills', 'mountains'];
const OCEAN = 0, COAST = 1, PLAINS = 2, FOREST = 3, HILLS = 4, MOUNT = 5;
const FERT = [0, 0.8, 1, 0.6, 0.4, 0.1];
const ZONE_BIOMES = { deep: [COAST], slope: [PLAINS], intertidal: [FOREST, PLAINS], highpool: [HILLS] };
const INST = ['dynasty', 'temple', 'law code', 'guild'];
export const MAJOR = new Set(['drought', 'famine', 'war', 'migration', 'split', 'collapse', 'absorbed', 'plague', 'institution',
  'institution-end', 'wild-extinction', 'domestication', 'discovery', 'myth']);

// Roles (SPEC.md "Wildlife", relative thresholds per DECISIONS.md "Phase 3").
export function assignRoles(roster) {
  const alive = roster.species.filter((s) => s.extinct === null);
  const sizes = alive.map((s) => s.traits.size).sort((a, b) => a - b);
  const med = sizes[sizes.length >> 1] ?? 0;
  const q1 = sizes[Math.floor(sizes.length / 4)] ?? 0;
  const peaks = alive.map((s) => s.peakPop).sort((a, b) => a - b);
  const p75 = peaks[Math.floor(peaks.length * 0.75)] ?? 0;
  const score = (s) => s.traits.brain + s.behaviors.schooling + s.behaviors.kinHunting;
  let people = null;
  for (const s of alive) if (!people || score(s) > score(people) || score(s) === score(people) && +s.id.slice(1) < +people.id.slice(1)) people = s;
  const roles = alive.filter((s) => s !== people).map((s) => {
    const t = s.traits;
    const role = t.diet < 0.35 && t.size < med && s.behaviors.fleeing < 0.4 ? 'livestock'
      : t.diet > 0.5 && t.size >= med ? 'predator'
      : s.peakPop > p75 && t.size <= q1 ? 'pest' : 'game';
    return { id: s.id, role, size: t.size, range: s.range, parent: s.parent };
  });
  return { people, roles };
}

export function createWorld(roster, seed, overrides = {}) {
  const P = { ...WORLD_PARAMS, ...overrides };
  const { W, H } = P, N = W * H;
  const root = makeRng(seed);
  const rMap = root.fork('map'), rFos = root.fork('fossil');
  let rng = root.fork('history');
  // cultural memory has its own stream: myths never feed back into history (DECISIONS.md "Phase 4")
  const rMyth = root.fork('myth');
  const log = makeLog('W');

  // ---- map: value noise x radial falloff
  const noiseField = (r, step) => {
    const kw = Math.ceil(W / step) + 2, kh = Math.ceil(H / step) + 2;
    const k = Array.from({ length: kw * kh }, () => r.float());
    return (x, y) => {
      const fx = x / step, fy = y / step, ix = Math.floor(fx), iy = Math.floor(fy);
      let tx = fx - ix, ty = fy - iy; tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
      const a = k[iy * kw + ix], b = k[iy * kw + ix + 1], c = k[(iy + 1) * kw + ix], d = k[(iy + 1) * kw + ix + 1];
      return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
    };
  };
  const n1 = noiseField(rMap, 10), n2 = noiseField(rMap, 4), nm = noiseField(rMap, 8);
  const elev = new Float64Array(N), terrain = new Uint8Array(N), river = new Uint8Array(N), ore = new Uint8Array(N);
  const fert = new Float64Array(N);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const dx = (x - W / 2) / (W / 2), dy = (y - H / 2) / (H / 2);
    const fall = 1 - Math.sqrt(dx * dx + dy * dy) * 0.75;
    elev[y * W + x] = (0.7 * n1(x, y) + 0.3 * n2(x, y)) * clamp(fall, 0, 1) * 1.35;
  }
  const nb4 = (i) => { const x = i % W, y = (i / W) | 0, o = []; if (x > 0) o.push(i - 1); if (x < W - 1) o.push(i + 1); if (y > 0) o.push(i - W); if (y < H - 1) o.push(i + W); return o; };
  for (let i = 0; i < N; i++) {
    const e = elev[i];
    if (e < P.sea) terrain[i] = OCEAN;
    else if (e > P.mountElev) terrain[i] = MOUNT;
    else if (e > P.hillElev) terrain[i] = HILLS;
    else if (nm(i % W, (i / W) | 0) > P.forestMoist) terrain[i] = FOREST;
    else terrain[i] = PLAINS;
  }
  for (let i = 0; i < N; i++) if (terrain[i] !== OCEAN && terrain[i] < HILLS && nb4(i).some((j) => terrain[j] === OCEAN)) terrain[i] = COAST;
  const land = [];
  for (let i = 0; i < N; i++) if (terrain[i] !== OCEAN) land.push(i);
  const high = land.filter((i) => terrain[i] >= HILLS);
  for (let r = 0; r < P.rivers && high.length; r++) {
    let i = rMap.pick(high);
    for (let s = 0; s < 200 && terrain[i] !== OCEAN; s++) {
      river[i] = 1;
      let best = -1;
      for (const j of nb4(i)) if (elev[j] < elev[i] && (best < 0 || elev[j] < elev[best])) best = j;
      if (best < 0) break;
      i = best;
    }
  }
  for (const i of land) {
    fert[i] = FERT[terrain[i]] * (river[i] ? 1.5 : 1);
    if (terrain[i] >= HILLS && rMap.chance(P.ore)) ore[i] = 1;
  }
  const biomeCells = (biomes) => land.filter((i) => biomes.includes(terrain[i]));
  const zoneBiomes = (range) => { const b = new Set(); for (const z of range) for (const t of ZONE_BIOMES[z]) b.add(t); if (!b.size) b.add(PLAINS); return [...b]; };

  // ---- fossils: extinct species buried in their zone's biome, deeper the longer ago they died
  // climate: the map is 4x3 regions; droughts start at random and cut a region's fertility for years
  const RX = 4, RY = 3, regionOf = (c) => Math.min(RX - 1, Math.floor((c % W) / W * RX)) + RX * Math.min(RY - 1, Math.floor(((c / W) | 0) / H * RY));
  let drought = Array.from({ length: RX * RY }, () => ({ until: -1, event: null }));
  const fossils = []; // { cell, species, find (tank fossil id), depth }
  const T = roster.meta.ticks;
  for (const s of roster.species) {
    if (s.extinct === null) continue;
    const cells = biomeCells(zoneBiomes(s.range));
    if (!cells.length) continue;
    for (const f of s.fossils) fossils.push({ cell: rFos.pick(cells), species: s.id, find: f.id, depth: (T - s.extinct) / T });
  }
  // fossils by cell, shallowest first; found ones are skipped
  const fossilAt = new Map(), found = new Uint8Array(fossils.length);
  fossils.forEach((f, i) => { if (!fossilAt.has(f.cell)) fossilAt.set(f.cell, []); fossilAt.get(f.cell).push(i); });
  for (const l of fossilAt.values()) l.sort((a, b) => fossils[a].depth - fossils[b].depth || a - b);
  const spById = new Map(roster.species.map((s) => [s.id, s]));
  const allSizes = roster.species.map((s) => s.traits.size).sort((a, b) => a - b);
  const medSize = allSizes[allSizes.length >> 1] ?? 0;
  const bigHunter = (s) => s.traits.diet > 0.5 && s.traits.size >= medSize;

  // ---- wildlife
  const { people, roles } = assignRoles(roster);
  const wild = roles.map((r) => {
    const cells = biomeCells(zoneBiomes(r.range));
    const mask = new Uint8Array(N); for (const i of cells) mask[i] = 1;
    const cap = P.wildK * (r.role === 'predator' ? 0.25 : 1) / (0.5 + r.size);
    const n = new Float64Array(N); for (const i of cells) n[i] = Math.round(cap / 2);
    return { ...r, mask, cap, n, start: cells.length * Math.round(cap / 2), extinct: null, overhunt: new Map() };
  });
  const parentOf = new Map(roster.species.map((s) => [s.id, s.parent]));
  const chain = (id) => { const c = []; for (let x = id; x; x = parentOf.get(x)) c.push(x); return c; };
  const kinCache = new Map();
  // 1 for the same lineage, falling with each step to the nearest common ancestor
  function kinship(id) {
    if (!id || !people) return 0;
    if (!kinCache.has(id)) {
      const a = chain(people.id), b = chain(id), ia = new Map(a.map((x, i) => [x, i]));
      let steps = Infinity; b.forEach((x, i) => { if (ia.has(x)) steps = Math.min(steps, i + ia.get(x)); });
      kinCache.set(id, steps === Infinity ? 0 : 1 / (1 + steps / 4));
    }
    return kinCache.get(id);
  }
  const wildTotal = (w) => { let t = 0; for (let i = 0; i < N; i++) t += w.n[i]; return t; };

  // ---- people
  const owner = new Int32Array(N).fill(-1);
  const polities = [];
  const pairs = { trade: new Map(), ally: new Map() }; // key a*4096+b -> event id
  const stats = []; // per year: [alive polities, largest share, total pop]
  let year = 0, extinctYear = null;
  const founding = log.add(0, 'founding', { actors: [people ? people.id : 'none'], data: { species: people ? people.id : null } });
  function newPolity(cells, pop, tech, culture, born, capital) {
    const p = { id: polities.length, pop, cells: [], capital, tech, culture, stress: 0, inst: [], livestock: null, domEvent: null,
      born, recent: [], alive: true, surplus: 0, lastMove: year, famine: false, plagueIn: null, K: pop,
      myths: {}, take: {}, totem: null, tongue: null, origin: null, originDue: null };
    polities.push(p);
    for (const c of cells) { owner[c] = p.id; p.cells.push(c); }
    return p;
  }
  if (people) {
    let start = -1;
    for (const i of land) if (terrain[i] === COAST && (start < 0 || fert[i] > fert[start])) start = i;
    if (start < 0) start = land[0];
    const pb = people.behaviors, pt = people.traits, j = () => (rng.float() - 0.5) * 0.2;
    // the people's tank behaviour seeds their culture: kin hunting -> aggression, schooling -> openness, brain -> novelty
    const culture = [0.2 + 0.6 * pb.kinHunting + j(), 0.2 + 0.6 * pb.schooling + j(), 0.3 + 0.4 * rng.float(), 0.2 + 0.6 * pt.brain + j()].map((v) => clamp(v, 0, 1));
    newPolity([start], P.startPop, 1, culture, founding, start);
  }
  // shortcut: pair keys assume < 4096 polities per run; widen if a run ever gets close
  const key = (a, b) => (a < b ? a * 4096 + b : b * 4096 + a);
  const cdist = (a, b) => { let s = 0; for (let k = 0; k < 4; k++) s += (a.culture[k] - b.culture[k]) ** 2; return Math.sqrt(s / 4); };
  const causesOf = (p, extra = []) => [...new Set([p.born, ...p.recent.map((r) => r[1]), ...extra])].filter(Boolean).sort((a, b) => +a.slice(1) - +b.slice(1));
  const stressed = (p, amount, ev) => { p.stress += amount; if (ev) p.recent.push([year, ev]); };
  const xy = (c) => ({ x: c % W, y: (c / W) | 0 });
  const dist2 = (a, b) => { const dx = a % W - b % W, dy = ((a / W) | 0) - ((b / W) | 0); return dx * dx + dy * dy; };

  // institutions end with the realm that founded them: when it dies, is conquered, or breaks up
  function endInstitutions(p, ev) {
    for (const ins of p.inst) if (ins.end === null) { ins.end = year; log.add(year, 'institution-end', { actors: [`P${p.id}`], causes: [ins.event, ev], data: { type: ins.type } }); }
  }
  function kill(p, ev) {
    p.alive = false;
    endInstitutions(p, ev);
    for (const q of polities) if (q.alive && pairs.trade.has(key(p.id, q.id))) {
      const lost = log.add(year, 'trade-lost', { actors: [`P${q.id}`, `P${p.id}`], causes: [pairs.trade.get(key(p.id, q.id)), ev] });
      pairs.trade.delete(key(p.id, q.id)); pairs.ally.delete(key(p.id, q.id));
      stressed(q, P.tradeLossStress, lost);
    }
  }
  function transfer(cell, to) { const from = owner[cell]; if (from >= 0) { const f = polities[from]; f.cells.splice(f.cells.indexOf(cell), 1); } owner[cell] = to.id; to.cells.push(cell); }

  // ---- one year
  function stepWild() {
    const tmp = new Float64Array(N);
    for (const w of wild) {
      if (w.extinct !== null) continue;
      const pred = w.role === 'predator';
      tmp.fill(0);
      for (let i = 0; i < N; i++) {
        if (!w.n[i]) continue;
        let n = w.n[i];
        let cap = w.cap;
        if (pred) { let prey = 0; for (const v of wild) if (v.role !== 'predator' && v.extinct === null) prey += v.n[i]; cap = Math.min(cap, prey / 4); }
        n += Math.round(P.wildR * n * (1 - n / Math.max(1, cap)));
        if (pred) for (const v of wild) if (v.role !== 'predator' && v.n[i]) v.n[i] = Math.max(0, v.n[i] - Math.round(P.predEat * n));
        const out = Math.floor(n * P.wildDiff);
        n = Math.max(0, n);
        if (out > 0) {
          const nb = nb4(i).filter((j) => w.mask[j]);
          if (nb.length) { const each = Math.floor(out / nb.length); for (const j of nb) tmp[j] += each; n -= each * nb.length; }
        }
        tmp[i] += n;
      }
      w.n.set(tmp);
    }
  }

  function stepPolity(p) {
    if (!p.alive) return;
    p.recent = p.recent.filter((r) => year - r[0] < 100).slice(-3);
    p.stress *= P.stressDecay;
    // 1. capacity, hunting, herding
    let K = 0, hunt = 0, herd = 0;
    const want = P.huntRate * p.pop;
    const hit = new Set();
    for (const c of p.cells) { const d = drought[regionOf(c)]; const dry = d.until > year; if (dry) hit.add(d.event); K += fert[c] * P.techFood[p.tech] * P.cellK * (dry ? 1 - P.droughtSev : 1); }
    for (const e of hit) if (!p.recent.some((r) => r[1] === e)) p.recent.push([year, e]);
    let avail = 0;
    for (const w of wild) if (w.extinct === null && (w.role === 'game' || w.role === 'livestock' && w.id !== p.livestock)) for (const c of p.cells) avail += w.n[c];
    if (avail > 0) {
      const f = Math.min(1, want / avail);
      for (const w of wild) {
        if (w.extinct !== null || !(w.role === 'game' || w.role === 'livestock' && w.id !== p.livestock)) continue;
        let took = 0;
        for (const c of p.cells) { const t = Math.round(w.n[c] * f); w.n[c] -= t; took += t; }
        if (took > 0) { hunt += took * (0.5 + w.size); w.overhunt.set(p.id, year); p.take[w.id] = (p.take[w.id] || 0) + took * (0.5 + w.size) * P.meatK; }
      }
    }
    if (p.livestock) { const w = wild.find((v) => v.id === p.livestock); if (w.extinct === null) for (const c of p.cells) herd += w.n[c] * P.herdK * (0.5 + w.size); if (herd > 0) p.take[p.livestock] = (p.take[p.livestock] || 0) + herd; }
    let partners = 0;
    for (const q of polities) if (q !== p && q.alive && pairs.trade.has(key(p.id, q.id))) partners++;
    K += hunt * P.meatK + herd + partners * P.tradeK;
    p.K = Math.max(1, K);
    // 2. growth and famine
    p.pop += P.growth * p.pop * (1 - p.pop / p.K);
    if (p.pop > p.K * 1.05) {
      if (!p.famine) { const ev = log.add(year, 'famine', { actors: [`P${p.id}`], loc: xy(p.capital), causes: causesOf(p), data: { pop: Math.round(p.pop), K: Math.round(p.K) } }); stressed(p, 0, ev); }
      p.famine = true;
      stressed(p, P.famineStress * Math.min(1, p.pop / p.K - 1));
      p.pop -= (p.pop - p.K) * P.famineKill;
    } else p.famine = false;
    p.surplus = p.pop < 0.8 * p.K ? p.surplus + 1 : 0;
    // 3. expand
    if (p.pop / p.cells.length > P.crowd) {
      let best = -1;
      for (const c of p.cells) for (const j of nb4(c)) if (owner[j] < 0 && terrain[j] !== OCEAN && (best < 0 || fert[j] > fert[best])) best = j;
      if (best >= 0) transfer(best, p);
    }
    // 4. migrate
    if (p.stress > P.migrateStress && year - p.lastMove >= P.migrateCool && p.pop > 2 * P.minPop) {
      let best = -1, bs = 0;
      for (const j of land) {
        if (owner[j] >= 0) continue;
        const d = dist2(j, p.capital);
        if (d < 25 || d > 225) continue;
        const s = fert[j] + (river[j] ? 0.5 : 0) + (terrain[j] === COAST ? 0.3 : 0);
        if (s > bs) { bs = s; best = j; }
      }
      if (best >= 0) {
        const share = P.migrateShare, moved = p.pop * share;
        const ev = log.add(year, 'migration', { actors: [`P${p.id}`], loc: xy(best), causes: causesOf(p), data: { share, from: xy(p.capital) } });
        p.pop -= moved; p.lastMove = year; p.stress *= 0.5;
        const q = newPolity([best], moved, p.tech, p.culture.map((v) => clamp(v + (rng.float() - 0.5) * P.drift, 0, 1)), ev, best);
        q.livestock = p.livestock; q.domEvent = p.domEvent; q.lastMove = year; inherit(q, p, ev);
        log.add(year, 'polity', { actors: [`P${q.id}`, `P${p.id}`], causes: [ev] });
      }
    }
    // 5. split
    if (p.cells.length > P.splitCells && rng.chance(P.splitP)) {
      const byD = p.cells.slice().sort((a, b) => dist2(a, p.capital) - dist2(b, p.capital) || a - b);
      const far = byD.slice(byD.length >> 1), share = far.length / byD.length;
      const ev = log.add(year, 'split', { actors: [`P${p.id}`], loc: xy(far[0]), causes: causesOf(p), data: { cells: far.length } });
      const moved = p.pop * share; p.pop -= moved;
      if (moved >= p.pop) endInstitutions(p, ev); // the founding realm kept less than half its people
      for (const c of far) { p.cells.splice(p.cells.indexOf(c), 1); owner[c] = -1; }
      const q = newPolity(far, moved, p.tech, p.culture.map((v) => clamp(v + (rng.float() - 0.5) * 2 * P.drift, 0, 1)), ev, far[0]);
      q.livestock = p.livestock; q.domEvent = p.domEvent; inherit(q, p, ev);
      log.add(year, 'polity', { actors: [`P${q.id}`, `P${p.id}`], causes: [ev] });
    }
    // 9. plague (own outbreak, or carried in by trade last year)
    const dens = p.pop / p.cells.length / P.crowd, lshare = herd / p.K;
    if (p.plagueIn || rng.chance(P.plagueBase * dens * lshare * 2 * kinship(p.livestock))) {
      const causes = p.plagueIn ? causesOf(p, [p.plagueIn]) : causesOf(p, p.domEvent ? [p.domEvent] : []);
      const ev = log.add(year, 'plague', { actors: [`P${p.id}`], loc: xy(p.capital), causes, data: { carried: !!p.plagueIn } });
      p.plagueIn = null;
      p.pop *= 1 - P.plagueKill; stressed(p, P.plagueStress, ev);
      if (!p.plagueOut) p.plagueOut = ev;
    }
    // 10. institutions
    for (const ins of p.inst) if (ins.end === null) {
      ins.stability = Math.min(1, ins.stability - p.stress * P.instDecay + (p.stress < 0.2 ? P.instRecover : 0));
      if (ins.stability <= 0) { ins.end = year; log.add(year, 'institution-end', { actors: [`P${p.id}`], causes: causesOf(p, [ins.event]), data: { type: ins.type } }); }
    }
    // above the threshold an institution may be founded, with a small chance each year
    if (p.tech >= 2) for (let k = 0; k < 4; k++) if (p.pop > P.instPop[k] && !p.inst.some((i) => i.type === INST[k] && i.end === null) && rng.chance(P.instP)) {
      const ev = log.add(year, 'institution', { actors: [`P${p.id}`], loc: xy(p.capital), causes: causesOf(p), data: { type: INST[k] } });
      p.inst.push({ type: INST[k], founded: year, stability: 1, end: null, event: ev, polity: p.id });
      if (INST[k] === 'temple' && !p.origin && !p.originDue) p.originDue = ev; // an origin story is owed; told in stepCulture
      break;
    }
    // 12. tech
    if (p.tech === 1 && rng.chance(P.techP * (0.5 + p.culture[3]))) {
      let meanF = 0; for (const c of p.cells) meanF += fert[c]; meanF /= p.cells.length;
      const tame = wild.find((w) => w.role === 'livestock' && w.extinct === null && p.cells.some((c) => w.n[c] > 0));
      if (tame && meanF >= P.domFert) {
        p.tech = 2; p.livestock = tame.id;
        p.domEvent = log.add(year, 'domestication', { actors: [`P${p.id}`, tame.id], loc: xy(p.capital), causes: causesOf(p), data: { species: tame.id } });
      }
    } else if (p.tech === 2 && rng.chance(P.techP * (0.5 + p.culture[3])) && p.pop >= P.townPop && p.cells.some((c) => ore[c])) {
      p.tech = 3; log.add(year, 'tech', { actors: [`P${p.id}`], causes: causesOf(p, [p.domEvent]), data: { stage: 3 } });
    } else if (p.tech === 3 && rng.chance(P.techP * (0.5 + p.culture[3])) && p.surplus >= 50 && p.inst.some((i) => i.end === null)) {
      p.tech = 4; const t4 = log.add(year, 'tech', { actors: [`P${p.id}`], causes: causesOf(p, p.inst.filter((i) => i.end === null).map((i) => i.event)), data: { stage: 4 } });
      if (!p.origin && !p.originDue) p.originDue = t4;
    }
    // 11. collapse
    const res = P.resBase + P.resTech * p.tech + 0.1 * p.inst.filter((i) => i.end === null).length;
    if (p.stress > res) collapse(p);
  }

  function collapse(p) {
    const ev = log.add(year, 'collapse', { actors: [`P${p.id}`], loc: xy(p.capital), causes: causesOf(p), data: { pop: Math.round(p.pop), stress: +p.stress.toFixed(2) } });
    if (p.pop < P.minPop) { for (const c of p.cells) owner[c] = -1; p.cells = []; kill(p, ev); return; }
    // strongest bordering neighbour may absorb the wreck
    const nbs = neighbours(p);
    let strong = null;
    for (const q of nbs) if (!strong || q.pop * P.techPow[q.tech] > strong.pop * P.techPow[strong.tech]) strong = q;
    if (strong && rng.chance(0.5)) {
      const ab = log.add(year, 'absorbed', { actors: [`P${p.id}`, `P${strong.id}`], causes: [ev], data: { by: `P${strong.id}` } });
      strong.pop += p.pop * 0.5; for (const c of p.cells.slice()) transfer(c, strong);
      carry(p, strong, ab, 1);
      stressed(strong, 0.1, ab); kill(p, ab); return;
    }
    p.pop *= 0.5; p.stress *= 0.5;
    endInstitutions(p, ev); // fragmenting breaks the realm
    const k = Math.min(p.cells.length, 2 + rng.int(2));
    if (k < 2) return;
    const seeds = [p.capital, ...p.cells.filter((c) => c !== p.capital).sort((a, b) => dist2(b, p.capital) - dist2(a, p.capital) || a - b).slice(0, k - 1)];
    const groups = seeds.map(() => []);
    for (const c of p.cells) { let bi = 0; for (let s = 1; s < seeds.length; s++) if (dist2(c, seeds[s]) < dist2(c, seeds[bi])) bi = s; groups[bi].push(c); }
    for (let g = 1; g < groups.length; g++) {
      if (!groups[g].length) continue;
      const share = groups[g].length / p.cells.length, moved = p.pop * share;
      for (const c of groups[g]) { p.cells.splice(p.cells.indexOf(c), 1); owner[c] = -1; }
      p.pop -= moved;
      const q = newPolity(groups[g], moved, p.tech, p.culture.map((v) => clamp(v + (rng.float() - 0.5) * 2 * P.drift, 0, 1)), ev, seeds[g]);
      q.livestock = p.livestock; q.domEvent = p.domEvent; inherit(q, p, ev);
      log.add(year, 'polity', { actors: [`P${q.id}`, `P${p.id}`], causes: [ev] });
    }
  }

  function neighbours(p) {
    const s = new Set();
    for (const c of p.cells) for (const j of nb4(c)) if (owner[j] >= 0 && owner[j] !== p.id) s.add(owner[j]);
    return [...s].sort((a, b) => a - b).map((i) => polities[i]).filter((q) => q.alive);
  }
  const resources = (p) => [p.cells.some((c) => ore[c]), p.cells.some((c) => river[c]), p.livestock];

  function stepContact() {
    const live = polities.filter((p) => p.alive);
    for (const p of live) {
      for (const q of neighbours(p)) {
        if (q.id < p.id || !p.alive || !q.alive) continue;
        const k = key(p.id, q.id), d = cdist(p, q);
        // 6. trade
        if (!pairs.trade.has(k)) {
          const a = resources(p), b = resources(q);
          if ((a[0] !== b[0] || a[1] !== b[1] || a[2] !== b[2]) && (p.culture[1] + q.culture[1]) / 2 > P.tradeOpen)
            pairs.trade.set(k, log.add(year, 'trade-route', { actors: [`P${p.id}`, `P${q.id}`], causes: [p.born, q.born] }));
        }
        // 8. alliance
        if (pairs.trade.has(k) && !pairs.ally.has(k) && d < P.allyDist) pairs.ally.set(k, log.add(year, 'alliance', { actors: [`P${p.id}`, `P${q.id}`], causes: [pairs.trade.get(k)] }));
        if (pairs.ally.has(k) && (p.stress > P.allyBreak || q.stress > P.allyBreak)) {
          log.add(year, 'alliance-broken', { actors: [`P${p.id}`, `P${q.id}`], causes: [pairs.ally.get(k), ...causesOf(p.stress > q.stress ? p : q)] });
          pairs.ally.delete(k);
        }
        // 7. war: the more stressed side attacks
        if (pairs.ally.has(k)) continue;
        const att = p.stress * p.culture[0] >= q.stress * q.culture[0] ? p : q, def = att === p ? q : p;
        if (!rng.chance(P.warBase * att.stress * d * att.culture[0])) continue;
        const ev = log.add(year, 'war', { actors: [`P${att.id}`, `P${def.id}`], loc: xy(def.capital), causes: causesOf(att) });
        const sa = att.pop * P.techPow[att.tech] * (0.5 + rng.float()), sd = def.pop * P.techPow[def.tech] * (0.5 + rng.float());
        const win = sa >= sd ? att : def, lose = win === att ? def : att;
        lose.pop *= 1 - P.warKill; win.pop *= 1 - P.warKill / 3;
        stressed(lose, P.warStress, ev); stressed(win, P.warStress / 3, ev);
        carry(win, lose, ev, P.mythWar); carry(lose, win, ev, P.mythWar);
        const border = lose.cells.filter((c) => nb4(c).some((j) => owner[j] === win.id)).slice(0, 3);
        for (const c of border) if (lose.cells.length > 1) transfer(c, win);
        if (lose.pop < P.absorbPop) {
          const ab = log.add(year, 'absorbed', { actors: [`P${lose.id}`, `P${win.id}`], causes: [ev], data: { by: `P${win.id}` } });
          win.pop += lose.pop; for (const c of lose.cells.slice()) transfer(c, win);
          carry(lose, win, ab, 1);
          kill(lose, ab);
        }
      }
    }
    // trade pulls culture together; plague rides the routes to next year
    for (const [k, ev] of pairs.trade) {
      const p = polities[Math.floor(k / 4096)], q = polities[k % 4096];
      if (!p.alive || !q.alive) continue;
      for (let i = 0; i < 4; i++) { const m = (p.culture[i] + q.culture[i]) / 2; p.culture[i] += (m - p.culture[i]) * P.tradePull; q.culture[i] += (m - q.culture[i]) * P.tradePull; }
      if (p.plagueOut && !q.plagueIn) q.plagueIn = p.plagueOut;
      if (q.plagueOut && !p.plagueIn) p.plagueIn = q.plagueOut;
    }
    for (const p of polities) p.plagueOut = null;
  }

  function checkWild() {
    for (const w of wild) {
      if (w.extinct !== null) continue;
      const tot = wildTotal(w);
      if (tot < w.start * 0.5) for (const [pid, last] of w.overhunt) if (last >= year - 50 && !w.overhuntEv?.has(pid)) {
        w.overhuntEv ??= new Map();
        w.overhuntEv.set(pid, log.add(year, 'overhunt', { actors: [`P${pid}`, w.id], causes: [polities[pid].born] }));
      }
      if (tot < w.start * P.extinctFloor) {
        w.extinct = year; w.n.fill(0);
        log.add(year, 'wild-extinction', { actors: [w.id], causes: w.overhuntEv ? [...w.overhuntEv.values()] : [], data: { role: w.role } });
      }
    }
  }

  function step() {
    for (let r = 0; r < drought.length; r++) if (drought[r].until <= year && rng.chance(P.droughtP)) {
      const len = P.droughtLen + rng.int(P.droughtLen + 1);
      drought[r] = { until: year + len, event: log.add(year, 'drought', { loc: { x: ((r % RX) + 0.5) * W / RX, y: (Math.floor(r / RX) + 0.5) * H / RY }, data: { region: r, years: len } }) };
    }
    stepWild();
    if (extinctYear === null) {
      for (let i = 0; i < polities.length; i++) stepPolity(polities[i]);
      stepContact();
      stepCulture();
      for (const p of polities) if (p.alive && p.pop < 1) { for (const c of p.cells) owner[c] = -1; p.cells = []; kill(p, log.add(year, 'collapse', { actors: [`P${p.id}`], causes: causesOf(p), data: { pop: 0 } })); }
      checkWild();
      const live = polities.filter((p) => p.alive);
      if (!live.length) { extinctYear = year; log.add(year, 'people-extinct', { actors: [people.id], causes: polities.length ? [polities[polities.length - 1].born] : [] }); }
      let tot = 0, top = 0; for (const p of live) { tot += p.pop; top = Math.max(top, p.pop); }
      stats.push([live.length, tot ? +(top / tot).toFixed(4) : 0, Math.round(tot)]);
    } else stats.push([0, 0, 0]);
    year++;
  }

  // ---- cultural memory (SPEC.md section 4). Uses only rMyth, so it never changes the history above.
  const CONS = ['k', 't', 'r', 'n', 'm', 's', 'l', 'v', 'z', 'h', 'q', 'd', 'g', 'b', 'x', 'th', 'sh', 'ch'];
  const VOWS = ['a', 'e', 'i', 'o', 'u', 'ai', 'ou', 'ia', 'ee', 'y'];
  const syllable = () => rMyth.pick(CONS) + rMyth.pick(VOWS) + (rMyth.chance(0.3) ? rMyth.pick(['n', 'r', 'l', 'k', 's']) : '');
  const newTongue = () => Array.from({ length: 6 }, syllable);
  // 2-3 syllables, no syllable twice in a row
  const nameIn = (tongue) => { const ps = []; for (let k = 2 + rMyth.int(2); k > 0; k--) { let x; do x = rMyth.pick(tongue); while (x === ps[ps.length - 1] && new Set(tongue).size > 1); ps.push(x); } const n = ps.join(''); return n[0].toUpperCase() + n.slice(1); };
  // tank behaviours become the monster's power; the strongest behaviour is the likeliest
  const POWERS = { hunting: 'devours the living', ambushing: 'waits inside the stone', schooling: 'comes as a swarm',
    grazing: 'strips the fields bare', fleeing: 'cannot be caught', anchored: 'sleeps under the hills', kinHunting: 'eats its own young' };
  const pickPower = (b, not) => {
    const ks = Object.keys(POWERS).filter((k) => POWERS[k] !== not);
    let tot = 0; for (const k of ks) tot += 0.05 + (b[k] || 0);
    let r = rMyth.float() * tot; for (const k of ks) { r -= 0.05 + (b[k] || 0); if (r <= 0) return POWERS[k]; }
    return POWERS[ks[ks.length - 1]];
  };
  const vdesc = new Map(); // version event id -> description
  // a people that splits off takes its parent's speech, tastes and stories; each story is retold and may drift
  function inherit(q, p, via) {
    q.take = { ...p.take }; q.totem = p.totem;
    q.tongue = p.tongue ? p.tongue.slice() : null;
    if (q.tongue) q.tongue[rMyth.int(q.tongue.length)] = syllable(); // a new people's speech drifts
    for (const m of Object.keys(p.myths).sort()) tell(p, q, m, via);
  }
  function mutate(d, tongue) {
    const n = { ...d }, k = rMyth.int(4);
    if (k === 0) n.size = +(d.size * (rMyth.chance(0.5) ? 1.2 + 0.3 * rMyth.float() : 1 / (1.2 + 0.3 * rMyth.float()))).toFixed(2);
    else if (k === 1) { const part = rMyth.chance(0.5) ? 'segments' : 'limbs'; const by = 1 + rMyth.int(2); n[part] = rMyth.chance(0.5) && d[part] - by >= (part === 'segments' ? 1 : 0) ? d[part] - by : d[part] + by; }
    else if (k === 2) n.power = pickPower(spById.get(d.species).behaviors, d.power);
    else { const parts = d.name.toLowerCase().match(/[^aeiouy]*[aeiouy]+[nrlks]?/g) || [d.name]; const at = rMyth.int(parts.length), alt = tongue.filter((x) => x !== parts[at]); if (alt.length) parts[at] = rMyth.pick(alt); const s2 = parts.join(''); n.name = s2[0].toUpperCase() + s2.slice(1); }
    n.changed = ['size', 'parts', 'power', 'name'][k];
    return n;
  }
  // one polity tells another a myth it holds; the retelling may drift
  function tell(from, to, mythId, via) {
    if (to.myths[mythId] || !to.alive) return;
    const v = from.myths[mythId];
    if (rMyth.chance(P.mythDrift)) {
      const d = mutate(vdesc.get(v), to.tongue || from.tongue);
      const ev = log.add(year, 'myth-version', { actors: [`P${to.id}`, `P${from.id}`, d.species], loc: xy(to.capital), causes: [v, via], data: { myth: mythId, ...d } });
      vdesc.set(ev, d); to.myths[mythId] = ev;
    } else to.myths[mythId] = v;
  }
  function carry(from, to, via, p) { for (const m of Object.keys(from.myths).sort()) if (rMyth.chance(p)) tell(from, to, m, via); }

  function stepCulture() {
    for (const p of polities) {
      if (!p.alive) continue;
      if (!p.tongue) p.tongue = newTongue();
      // discovery: farming and building turn up what lies in the ground
      const dig = P.digP * (p.tech >= 2 ? 1 : P.forageDig); // foragers turn the ground less (DECISIONS.md "Phase 4")
      for (const c of p.cells) {
        const l = fossilAt.get(c); if (!l) continue;
        let fi = -1; for (const i of l) if (!found[i]) { fi = i; break; }
        if (fi < 0 || !rMyth.chance(dig * (1 - fossils[fi].depth))) continue;
        found[fi] = 1;
        const f = fossils[fi], sp = spById.get(f.species);
        const dev = log.add(year, 'discovery', { actors: [`P${p.id}`, f.species], loc: xy(c), causes: [f.find], data: { fossil: fi, find: f.find, species: f.species, depth: +f.depth.toFixed(3) } });
        // a large hunter's bones found a monster myth, unless this people already tell one of that beast
        if (!bigHunter(sp) || Object.values(p.myths).some((v) => vdesc.get(v).species === f.species)) continue;
        const t = sp.traits, part = rMyth.chance(0.5) ? 'segments' : 'limbs';
        const d = { species: f.species, name: nameIn(p.tongue), size: +(t.size * (1.5 + 1.5 * rMyth.float())).toFixed(2),
          segments: t.segments, limbs: t.appendages, armor: +t.armor.toFixed(2), symmetry: t.symmetry, power: pickPower(sp.behaviors) };
        const by = 1 + rMyth.int(3), lo = part === 'segments' ? 1 : 0; // a part miscounted, never to below one segment
        d[part] = rMyth.chance(0.5) && d[part] - by >= lo ? d[part] - by : d[part] + by;
        const mev = log.add(year, 'myth', { actors: [`P${p.id}`, f.species], loc: xy(c), causes: [dev], data: { myth: dev, ...d } });
        vdesc.set(mev, d); p.myths[dev] = mev;
      }
      // sacred animal: the species this people has fed on most over its whole history, even if gone
      if (year % 100 === 0 && year > 0) {
        let best = null; for (const k of Object.keys(p.take).sort()) if (!best || p.take[k] > p.take[best]) best = k;
        if (best && best !== p.totem) {
          const w = wild.find((v) => v.id === best);
          const causes = [p.born]; if (best === p.livestock && p.domEvent) causes.push(p.domEvent);
          if (w.extinct !== null) { const x = log.events.find((e) => e.type === 'wild-extinction' && e.actors[0] === best); if (x) causes.push(x.id); }
          log.add(year, 'totem', { actors: [`P${p.id}`, best], loc: xy(p.capital), causes, data: { species: best, was: p.totem, extinct: w.extinct !== null, role: w.role } });
          p.totem = best;
        }
      }
      // origin story: the true ancestor chain, each trait kept or garbled
      if (p.originDue && !p.origin && people) {
        const anc = chain(people.id).reverse().map((id) => {
          const t = spById.get(id).traits, o = { id };
          o.size = rMyth.chance(0.6) ? t.size : +(t.size * (0.4 + 1.6 * rMyth.float())).toFixed(2);
          o.segments = rMyth.chance(0.6) ? t.segments : Math.max(1, t.segments + (rMyth.chance(0.5) ? 1 : -1) * (1 + rMyth.int(2)));
          o.limbs = rMyth.chance(0.6) ? t.appendages : Math.max(0, t.appendages + (rMyth.chance(0.5) ? 1 : -1) * (1 + rMyth.int(2)));
          o.symmetry = rMyth.chance(0.6) ? t.symmetry : (t.symmetry === 'radial' ? 'bilateral' : 'radial');
          o.diet = rMyth.chance(0.6) ? t.diet : +(1 - t.diet).toFixed(2);
          o.name = nameIn(p.tongue);
          return o;
        });
        p.origin = log.add(year, 'origin-story', { actors: [`P${p.id}`, people.id], loc: xy(p.capital), causes: [p.originDue, founding], data: { ancestors: anc } });
      }
    }
    // trade routes carry stories both ways
    for (const [k, ev] of pairs.trade) {
      const p = polities[Math.floor(k / 4096)], q = polities[k % 4096];
      if (!p.alive || !q.alive) continue;
      carry(p, q, ev, P.mythSpread); carry(q, p, ev, P.mythSpread);
    }
  }

  // ---- snapshots: everything that changes, as plain JSON (restores bit-for-bit)
  function snapshot() {
    return {
      v: WORLD_VERSION, drought: drought.map((d) => ({ ...d })), year, extinctYear, rng: rng.state(), rMyth: rMyth.state(), logSize: log.size,
      owner: Array.from(owner), stats: stats.slice(),
      wild: wild.map((w) => ({ n: Array.from(w.n), extinct: w.extinct, overhunt: [...w.overhunt], overhuntEv: w.overhuntEv ? [...w.overhuntEv] : null })),
      polities: polities.map((p) => ({ ...p, cells: p.cells.slice(), culture: p.culture.slice(), recent: p.recent.map((r) => r.slice()), inst: p.inst.map((i) => ({ ...i })), myths: { ...p.myths }, take: { ...p.take }, tongue: p.tongue && p.tongue.slice() })),
      trade: [...pairs.trade], ally: [...pairs.ally],
    };
  }
  function restore(s, events) {
    if (s.v !== WORLD_VERSION) throw new Error(`snapshot ${s.v} != ${WORLD_VERSION}`);
    drought = s.drought.map((d) => ({ ...d })); year = s.year; extinctYear = s.extinctYear; rng.setState(s.rng);
    owner.set(s.owner); stats.length = 0; stats.push(...s.stats);
    s.wild.forEach((x, i) => { const w = wild[i]; w.n.set(x.n); w.extinct = x.extinct; w.overhunt = new Map(x.overhunt); w.overhuntEv = x.overhuntEv ? new Map(x.overhuntEv) : undefined; });
    polities.length = 0;
    for (const p of s.polities) polities.push({ ...p, cells: p.cells.slice(), culture: p.culture.slice(), recent: p.recent.map((r) => r.slice()), inst: p.inst.map((i) => ({ ...i })), myths: { ...p.myths }, take: { ...p.take }, tongue: p.tongue && p.tongue.slice() });
    rMyth.setState(s.rMyth);
    pairs.trade = new Map(s.trade); pairs.ally = new Map(s.ally);
    log.reset(events.slice(0, s.logSize));
    // myth descriptions and found fossils are rebuilt from the log itself
    vdesc.clear(); found.fill(0);
    for (const e of log.events) {
      if (e.type === 'myth' || e.type === 'myth-version') { const { myth, ...d } = e.data; vdesc.set(e.id, d); }
      else if (e.type === 'discovery') found[e.data.fossil] = 1;
    }
  }

  return {
    P, seed, log, roster, people, wild, polities, fossils, stats,
    map: { W, H, elev, terrain, river, ore, fert }, owner,
    get year() { return year; }, get extinctYear() { return extinctYear; },
    get trade() { return pairs.trade; }, get ally() { return pairs.ally; },
    step, run(n) { for (let i = 0; i < n; i++) step(); }, snapshot, restore,
  };
}
