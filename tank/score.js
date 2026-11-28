// Aquarium score (SPEC.md section 2). Each part 0-1, averaged.
export function scoreTank(tank) {
  const sp = [...tank.species.values()];
  const census = tank.census;
  const n = census.length || 1;
  const aliveAt = (c) => Object.keys(c.counts).filter((k) => c.counts[k] > 0);

  const band = census.filter((c) => { const k = aliveAt(c).length; return k >= 6 && k <= 25; }).length / n;

  const byId = new Map(sp.map((s) => [s.id, s]));
  const depthOf = (s) => { let d = 1; while (s.parent) { s = byId.get(s.parent); d++; } return d; };
  const depth = Math.max(...sp.map(depthOf));
  const kids = new Map();
  for (const s of sp) if (s.parent) kids.set(s.parent, (kids.get(s.parent) || 0) + 1);
  const branching = [...kids.values()].filter((k) => k >= 2).length;
  const tree = Math.min(1, depth / 5) * Math.min(1, branching / 2);

  const traits = (id) => byId.get(id).traits;
  let run = 0, bestRun = 0;
  for (const c of census) {
    const ids = aliveAt(c).filter((id) => traits(id));
    const both = ids.some((id) => traits(id).diet > 0.5) && ids.some((id) => traits(id).diet < 0.35);
    run = both ? run + 1 : 0;
    bestRun = Math.max(bestRun, run);
  }
  const coexist = Math.min(1, bestRun / (n / 2));

  const withTraits = sp.filter((s) => s.traits);
  const sizes = withTraits.map((s) => s.traits.size).sort((a, b) => a - b);
  const median = sizes[Math.floor(sizes.length / 2)] ?? 0;
  const extinct = sp.filter((s) => s.extinct !== null);
  const bigHunterDied = extinct.some((s) => s.traits && s.traits.diet > 0.5 && s.traits.size > median);
  const extinctions = Math.min(1, extinct.length / 3) * (bigHunterDied ? 1 : 0.5);

  const band3 = (v, a, b) => (v < a ? 0 : v < b ? 1 : 2);
  const plans = new Set(withTraits.filter((s) => s.peak >= tank.P.minSpecies).map((s) => `${s.traits.symmetry}|${band3(s.traits.segments, 3, 6)}|${band3(s.traits.armor, 0.33, 0.66)}`));
  const bodyPlans = Math.min(1, plans.size / 4);

  let monoSamples = 0, worstShare = 0;
  for (const c of census) {
    const top = Math.max(0, ...Object.values(c.counts));
    const share = c.total ? top / c.total : 0;
    if (share > 0.7) monoSamples++;
    worstShare = Math.max(worstShare, share);
  }
  const noMonopoly = monoSamples / n > 0.2 ? Math.max(0, 1 - (monoSamples / n - 0.2)) : 1;

  const parts = { band, tree, coexist, extinctions, bodyPlans, noMonopoly };
  const vals = Object.values(parts);
  // gate: the world inherits only survivors, so a pool ending with 2 or fewer species can't pass
  const alive = sp.filter((s) => s.extinct === null).length;
  const gate = alive >= 3 ? 1 : 0.5;
  return { score: gate * vals.reduce((a, b) => a + b, 0) / vals.length, parts, alive, depth, branching };
}
