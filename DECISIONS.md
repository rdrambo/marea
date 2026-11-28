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

## Phase 1 - tuning

- **The tuner may only change rules, never the yardstick** (plan: "tuning adjusts rule parameters,
  never outcomes"). Tuning run 1 lowered `minSpecies` 8 → 6, which bought part of its 0.704 by
  changing what counts as a species, not what the creatures do. Yardsticks are now reset to their
  phase 0 values and removed from `tools/tank-tune.mjs`.

  | Parameter | Kind | Why |
  |---|---|---|
  | `minSpecies` | yardstick | Min members to split a species (`sim.js` doCensus) and to count a body plan (`score.js`) |
  | `splitDist` | yardstick | Genome gap needed to split a species (`sim.js` doCensus) |
  | `clusterEvery` | yardstick | How often species are counted and split; not in the tuner's list |
  | `planktonGrowth`, `algaeGrowth`, `lightDepth` | rule | Food supply |
  | `tideAmp`, `tidePeriod`, `currentStrength` | rule | Water, tide and currents |
  | `mutSigma`, `weightSigma` | rule | Mutation size |
  | `mateDist` | rule | Who can mate, and who is off the menu |
  | `attackCost`, `atkK`, `armorDef`, `huntEff`, `bodyFood`, `kinBonus` | rule | Hunting |
  | `metaSize`, `metaArmor`, `speed`, `lifeBase` | rule | Body costs, speed, lifespan |
  | `budAt` | rule | Energy share needed to clone |

  Caveat: species labels also feed two behaviors (no eating a same-species possible mate; kin hunting
  bonus), so the yardsticks are not perfectly inert. They stay frozen regardless.
- **Re-score with yardsticks frozen** (`minSpecies` 8, run 1's rule values kept): median 0.704 → 0.610,
  0 of 5 seeds ≥ 0.7. Phase 1 "done when" is not met on honest scoring.
- **Diagnosis: why hunters and grazers don't coexist** (yardsticks frozen, 5 seeds, counted every
  4,000 ticks). Hunters do evolve on 4 of 5 seeds, but they boom and crash within one or two counts:
  seed 11 went 0 → 111 → 25 hunters, seed 55 went 29 → 1. They die of starvation and of being eaten.
  Seeds 33 and 44 never had more than 2 hunters for the first half of the run. Most kills come from
  omnivores (diet 0.35-0.5), not hunters. The species count is low from the very first count
  (1-5 alive at tick 4,000), not a late collapse. Every class sits at 10-20% energy on average.
  Cause: a well-mixed pool with nowhere for prey to hide, so a hunter boom eats the prey out and
  then starves - the textbook predator-prey crash.
- **New rule: rock refuge.** A creature anchored on a rock column can't be targeted by an attack.
  Any creature can use it, hunters included. It costs something: an anchored creature can't move
  or graze algae, only plankton in its own cell, and rock covers only part of the shore.
  **Why this is not a rescue:** it names no species, protects no one who doesn't evolve to cling,
  and does nothing against starvation, age or other hunters in the open. Species still go extinct
  with it (every seed ended with 2-4 alive in the test). SPEC.md section 2 "Attack" updated.
  `SIM_VERSION` → `tank-2` (old runs no longer replay).
- **Picked by experiment, not by taste.** Three candidate rules ran on the same 5 seeds, same values:
  | Rule | Median | Mean | Pass | Coexist per seed |
  |---|---|---|---|---|
  | none | 0.610 | 0.601 | 0 | 0.11 0.62 0 0 0.22 |
  | rock refuge | 0.617 | 0.681 | 2 | 0.51 0.15 0.50 0.10 1.00 |
  | convex diet (specialists digest better) | 0.357 | 0.374 | 0 | 0 on all; no hunters at all |
  | handling time after a kill | 0.540 | 0.528 | 1 | 0 0 0 0.07 0.10 |
- **Tuning run 2** (rock refuge in, yardsticks frozen; 45 min box hit at 78 of 300 rounds;
  `runs/tuning/tank.jsonl`): median 0.617 → 0.825, mean 0.808, 4 of 5 seeds ≥ 0.7. Kept:
  `algaeGrowth` 0.5 → 0.648, `planktonGrowth` 0.0459 → 0.043, `atkK` 6 → 8.24, `lifeBase` 1600 → 1060,
  `mutSigma` 0.06 → 0.0675, `weightSigma` 0.25 → 0.335, `attackCost` 0.0942 → 0.113,
  `currentStrength` 0.366 → 0.239, `speed` 0.28 → 0.301.
  Per seed (score, species alive at end): 11 0.825 (4), 22 0.657 (1), 33 0.753 (4), 44 0.895 (2),
  55 0.908 (5). Counting a seed that ends with 2 or fewer species as a failure, 3 of 5 pass
  (11, 33, 55) - phase 1 done-when met. **Gap:** hunter/grazer coexistence is 0.24 and 0.26 on
  seeds 11 and 33; "6-25 species alive" holds 4-71% of the time. 5 seeds is a small sample for
  78 tries, so some of this is fit to these seeds; phase 2's rosters are the out-of-sample check.
