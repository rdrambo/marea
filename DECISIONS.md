# DECISIONS

Every change to SPEC.md, and every call the plan left open, with the reason.

## Phase 0

- **Tank is a side view.** The plan wants light from above, sediment layers and pools that split at
  low tide. A cross-section gives all three with one heightmap: when the water drops below a rock
  crest, the basin behind it is cut off.
- **Own sin/tanh (`lib/dmath.js`).** `Math.sin`/`Math.tanh` aren't guaranteed identical across JS
  engines; the brain and currents feed sim state, so replay needs math built from IEEE-exact ops.
  Max error: sin 1e-6, tanh 1e-4 - irrelevant to behavior.
- **Approximate normal from 4 uniforms** instead of Box-Muller, for the same reason (no log/cos).
- **Budding** added alongside mating, so a founding population survives before mating behavior evolves.
- **Event ids are prefixed strings** (`T12`, `W40`) so a museum citation names its sim.
- **Rules vs parameters.** SPEC.md freezes rules; numbers marked `P.*` are tunable parameters.
- **Browser test runs a local cached Chromium** by path, because this machine's cached build is older
  than the installed Playwright expects (`tools/browser.mjs`).

## Phase 1

- **Senses are in the creature's own frame** (ahead, sideways) instead of world dx/dy. With world
  coordinates, a brain can't learn "turn toward food" without knowing its heading; every founding
  population starved. SPEC said "dx, dy"; this is the same information, rotated.
- **Founders get two reflexes and default biases**: steer toward food, away from threats; eat and swim by
  default; don't anchor. Random brains alone died out within ~1,300 ticks on every seed. Every weight
  still mutates, so evolution can rewire them. This sets the starting state, not an outcome.
- **Attacks may target any creature it couldn't mate with** (genome distance ≥ `mateDist`), not only
  other species. With one founding species, the old rule made predation impossible until a split, and
  splits needed predation-driven divergence - no hunter ever evolved.
- **Hue of a species = hue of its oldest member**, not a circular mean, to avoid `atan2` (display only).
- **Plankton can pile above its cap** where currents carry it (cap only limits growth). Left in: pockets
  of drifted food are a real feature of tide pools.
- **Tuning run 1** (45 min, 41 iterations, `runs/tuning/tank.jsonl`): median 0.444 → 0.704, 3 of 5 seeds
  ≥ 0.7. Biggest wins: lower budding threshold (`budAt` 0.6 → 0.27), fewer members to count as a species
  (`minSpecies` 8 → 6). **Gap:** the passing scores come from tree, extinctions and body plans maxing
  out; "6-25 species alive" holds only 0-27% of the time and hunter/grazer coexistence is short on
  every seed.
