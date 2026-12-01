// Interesting-history score (SPEC.md section 3). Bands and weights are the yardstick: fixed here,
// never tuned. Each part is 1 inside [lo, hi], falling linearly to 0 at lo/2 and 2*hi.
import { causalDepth } from '../lib/events.js';
import { MAJOR } from './sim.js';

const band = (v, lo, hi) => (v >= lo && v <= hi ? 1 : v < lo ? Math.max(0, (v - lo / 2) / (lo / 2)) : Math.max(0, 1 - (v - hi) / hi));
const atLeast = (v, lo, zero) => (v >= lo ? 1 : Math.max(0, (v - zero) / (lo - zero)));
// Cultural memory joined in phase 4: monster myths founded + distinct sacred animal species (DECISIONS.md "Phase 4").
const WEIGHTS = { diversity: 2, turnover: 2, migrations: 1, institutions: 2, contact: 1, depth: 2, memory: 2, noRunaway: 1, pulse: 1 };

export function scoreWorld(w, ms = 0) {
  const ev = w.log.events, years = w.stats.length;
  const count = (t) => ev.reduce((n, e) => n + (e.type === t), 0);
  const peak = Math.max(0, ...w.stats.map((s) => s[0]));
  const trade = count('trade-route'), war = count('war');
  // contact counts relationships (distinct neighbour pairs), not log lines (DECISIONS.md "yardstick review")
  const pairs = (t) => new Set(ev.filter((e) => e.type === t).map((e) => [...e.actors].sort().join('|'))).size;
  const T = pairs('trade-route'), F = pairs('war');
  const insts = w.polities.flatMap((p) => p.inst).filter((i) => (i.end ?? years) - i.founded >= 500).length;
  const byId = new Map(ev.map((e) => [e.id, e])), memo = new Map();
  const major = ev.filter((e) => MAJOR.has(e.type));
  const depth = major.length ? major.reduce((s, e) => s + causalDepth(byId, e.id, memo), 0) / major.length : 0;
  const memory = count('myth') + new Set(ev.filter((e) => e.type === 'totem').map((e) => e.data.species)).size;
  const windows = Math.ceil(years / 100), hit = new Set(major.map((e) => Math.floor(e.tick / 100)));
  let runaway = 0, run = 0;
  for (const s of w.stats) { run = s[0] && s[1] > 0.7 ? run + 1 : 0; runaway = Math.max(runaway, run); }
  const parts = {
    diversity: band(peak, 6, 20),
    turnover: band(count('collapse') + count('absorbed'), 4, 15),
    migrations: band(count('migration'), 3, 12),
    institutions: band(insts, 2, 8),
    contact: T > 0 && F > 0 && T / (T + F) <= 0.8 && F / (T + F) <= 0.8 ? 1 : 0,
    depth: atLeast(depth, 4, 1),
    memory: atLeast(memory, 3, 0),
    noRunaway: runaway > 1000 ? 0 : 1,
    pulse: atLeast(windows ? hit.size / windows : 0, 0.6, 0),
  };
  const single = w.stats.filter((s) => s[0] === 1).length;
  const gates = {
    historyHappened: w.extinctYear === null || w.extinctYear >= 1000,
    notFrozen: single <= years / 2,
    finished: ms <= w.P.budgetMs && years >= w.P.years,
  };
  let sum = 0, wsum = 0;
  for (const [k, wt] of Object.entries(WEIGHTS)) { sum += parts[k] * wt; wsum += wt; }
  const pass = gates.historyHappened && gates.notFrozen && gates.finished;
  return { score: pass ? sum / wsum : 0, parts, gates, raw: { peak, trade, war, tradePairs: T, warPairs: F, insts, depth: +depth.toFixed(2), memory, extinct: w.extinctYear } };
}
