// Build roster.json from a finished tank (SPEC.md "Roster"). The only thing the world reads.
import { SIM_VERSION, ZONES } from './sim.js';

export function buildRoster(tank) {
  const r2 = (v) => Math.round(v * 100) / 100;
  const species = [...tank.species.values()].filter((s) => s.traits).map((s) => {
    const st = s.stats, n = st.samples || 1, zt = s.zones.reduce((a, b) => a + b, 0) || 1;
    const t = s.traits;
    return {
      id: s.id, name: s.name, parent: s.parent, appeared: s.appeared, extinct: s.extinct,
      traits: { symmetry: t.symmetry, segments: t.segments, size: r2(t.size), armor: r2(t.armor), appendages: t.appendages, diet: r2(t.diet), hue: r2(t.hue), brain: r2(t.brain) },
      behaviors: {
        fleeing: r2(st.fleeing / n), schooling: r2(st.schooling / n), ambushing: r2(st.ambushing / n),
        grazing: r2(Math.min(1, st.grazing / n / tank.P.thinkEvery)), hunting: r2(Math.min(1, st.hunting / n / tank.P.thinkEvery)),
        anchored: r2(st.anchored / n), kinHunting: r2(st.attacks ? st.kinAttacks / st.attacks : 0),
      },
      range: ZONES.filter((_, i) => s.zones[i] / zt >= 0.1),
      peakPop: Math.max(1, s.peak), fossilCount: s.fossilCount, fossils: s.fossils,
    };
  });
  // species that never reached a census have no traits; re-parent their children to the nearest recorded ancestor
  const kept = new Set(species.map((s) => s.id));
  for (const s of species) { let p = s.parent; while (p && !kept.has(p)) p = tank.species.get(p).parent; s.parent = p; }
  return { meta: { seed: tank.seed, ticks: tank.tick, simVersion: SIM_VERSION }, species };
}
