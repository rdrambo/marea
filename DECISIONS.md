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
- **Bug fix: a dead pool listed species as alive.** Runs stop at the last death, which usually falls
  between censuses, so the last species was never marked extinct and the roster handed the world
  survivors that didn't exist. A pool that dies now gets one final census. Test added.
- **Survivor gate in the aquarium score** (Dustin's call, 2026-11-28): a run ending with 2 or fewer
  species alive has its score halved, so it can't pass. Reason: the world inherits only survivors, so
  a pool that ends with one species gives it almost nothing to build from. It scores the outcome; it
  doesn't change any rule the creatures live by. SPEC.md "Aquarium score" updated.
- **Train and hold out.** Run 2's 5 seeds didn't generalize (4 of 7 fresh seeds ended with 1 species).
  Tuning run 3 trains on 10 seeds (11, 22, 33, 44, 55, 1-5) and is judged on 8 it never sees
  (6-9, 101-104): pass = held-out median ≥ 0.7 and 5 of 8 held-out seeds ending with 3+ species.
- **Tuning run 3 - gap, not passed** (90 min box hit at 185 of 300 rounds; survivor gate on).
  Training (10 seeds): median 0.671 → 0.775, 6 of 10 ≥ 0.7. Kept: `attackCost` 0.113 → 0.121,
  `armorDef` 1.68 → 1.58, `tideAmp` 7 → 5, `atkK` 8.24 → 8.18, `mateDist` 0.3 → 0.267.
  Held-out (8 unseen seeds): median 0.335, 1 of 8 ≥ 0.7, 3 of 8 end with 3+ species (needed 0.7 and
  5 of 8). Seeds 8, 102 and 103 died out completely. The search fit the training seeds; it didn't
  find settings that hold up in general. Not committed; phase 2 not started.
  What the dying pools show: they run on tens to ~150 creatures (cap 1,400) with every creature at
  ~15% energy, so one bad stretch ends them - e.g. seed 8: a hunter species appears, eats the last
  grazers, then starves. Suggests the next fix is the pool's carrying capacity or energy economy,
  a rule question, not more parameter search.
- **Diagnosis: why pools stay tiny** (run 2 values, seeds 8, 11, 102, measured every 4,000 ticks).
  Food is not the limit: standing plankton is 9,000-32,000 units and *rises* while the population
  falls (seed 102: 14k → 32k as the pool shrinks to ~70 creatures). Creatures harvest 10-80 units a
  tick out of that. At tick 20,000, 165 of 195 creatures (seed 11) sat in a near-empty cell with
  "eat" switched on, while 77-80% of the food was in the deep zone, which held 9-47% of creatures.
  Starvation is the top cause of death. Cause: a creature eats only the one cell under its centre,
  so a crowd grazes its own patch bare and starves next to full water.
  Cloning (`budAt` 0.266) is a second, smaller driver: creatures split at 27% energy, so average
  energy sits at 0.15 and mating never happens (0 matings on all three seeds). At `budAt` 0.6,
  energy is 0.33, matings return, and more seeds keep 3+ species - but the score drops (below).
  That one is a **parameter bound** (budding below `mateMin` shuts off sex), not a rule; noted,
  not applied.
- **New rule: filter feeding.** After its own cell, a feeder takes the rest of its bite from the other
  water cells its body covers (within its rounded radius). Bigger bodies sweep more water. Why it is
  not a rescue: it applies to every creature by body size, protects no species, and changes nothing
  about predation, age or extinction. SPEC.md section 2 "Eat" updated. `SIM_VERSION` → `tank-3`.
  Chosen by experiment on the 10 training seeds, run 2 values, no re-tune:
  | Candidate | Median | Pass | 3+ species | Died out | Mean pop |
  |---|---|---|---|---|---|
  | none | 0.671 | 4/10 | 6/10 | 2 | 169 |
  | `budAt` 0.6 (parameter bound, for comparison) | 0.558 | 3/10 | 8/10 | 1 | 197 |
  | plankton mixes between neighbouring cells | 0.658 | 4/10 | 8/10 | 1 | 194 |
  | **filter feeding over the body** | **0.782** | **7/10** | 7/10 | 1 | 211 |
  | food sense sees twice as far | 0.335 | 3/10 | 3/10 | 1 | 155 |
  Least sure: mean population rose only 169 → 211, so pools are still small; this fixes the
  starving-in-a-crowd part, not all of it.
- **Tuning run 4 - passed** (filter feeding in, yardsticks frozen, survivor gate on; 90 min box hit at
  74 of 300 rounds). Training (10 seeds): median 0.782 → 0.927, 9 of 10 ≥ 0.7. Kept:
  `weightSigma` 0.335 → 0.356, `speed` 0.301 → 0.192, `mutSigma` 0.0675 → 0.0868, `metaSize`
  0.0748 → 0.0581, `algaeGrowth` 0.648 → 0.838, `budAt` 0.266 → 0.277, `mateDist` 0.3 → 0.302,
  `bodyFood` 32.8 → 20.2.
  Held-out (8 unseen seeds; score, species alive at end): 6 0.364 (2) | 7 0.765 (6) | 8 0.876 (8) |
  9 0.790 (29) | 101 0.904 (26) | 102 0.894 (14) | 103 0.844 (27) | 104 0.704 (3).
  Median 0.817, 7 of 8 ≥ 0.7, 7 of 8 end with 3+ species - bar met. **Gap:** hunter/grazer
  coexistence is still 0.24-0.35 on 4 held-out seeds; seed 6 ends with 2 species.

## Phase 3

- **Livestock and pest roles use the roster's own size scale.** SPEC said livestock need size < 0.5 and
  pests < 0.4, but tank tuning made every survivor big: across the 10 rosters only roster 2 had any
  species under 0.5, so 9 of 10 worlds could never herd, never reach tech 2, never found an
  institution. The plan says "small calm grazers", so small now means below the roster's median size
  (livestock) or in its bottom quarter (pests). Predators were already relative. SPEC "Wildlife"
  changed accordingly. Dustin approved keeping this rule, 2026-11-28.
- **Cultural memory is left out of the score until phase 4** builds myths and totems. The other eight
  parts keep their weights (sum 12). It comes back with its weight of 2 in phase 4.
- **Target: median ≥ 0.7** over all 10 rosters × 3 training world seeds, and the same on 2 held-out
  world seeds (4, 5). The plan names no number for the world; 0.7 matches the tank.
- **Yardsticks frozen before tuning:** score bands, weights and the major-event list live in
  `world/score.js` and `world/sim.js`, not in params. Run settings `W`, `H`, `years`, `budgetMs`,
  `snapEvery` and the starting band `startPop` are excluded from the tuner. Everything else in
  `world/params.js` is a rule parameter.
- **Starting values were set by hand once** (war, plague, split and institution rates divided down
  after the first runs produced 100+ polities and thousands of wars), then left to the tuner.
- **Snapshots are built, not shipped.** `tools/world-run.mjs --save` writes `runs/<seed>/world/snap-<year>.json`
  every 100 years, but one snapshot is ~140 KB (wildlife per cell), ~7 MB a run, so they're
  gitignored. The browser viewer runs the same sim (2-8 s for 5,000 years), keeps a snapshot every
  100 years in memory and scrubs by restoring the nearest one. Tests check that restoring from a
  JSON round-tripped snapshot replays the rest of the run exactly, and that the browser matches Node.
- **Calls the SPEC left open:** the attacker in a war is the side with more stress × aggression; a
  collapsing polity with a neighbour is absorbed by the strongest one with p 0.5, otherwise it
  fragments; split-off and migrant polities inherit tech and herds; trade pulls culture together but
  not tech (no tech diffusion yet); a famine is logged when one starts, not every famine year; new
  polities get a `polity` event (not major) so every polity traces to its cause.
- **Parked:** nudge and god-mode controls, polity names (phase 4 syllable sets), linking the world
  from the landing page (`index.html` has another thread's uncommitted work).
- **Diagnosis: why three score parts sat at 0** (30 runs, 10 rosters × 3 world seeds, medians).
  Turnover 32 collapses/absorptions (band 4-15), 43 institutions lasting 500+ years (band 2-8),
  27 polities at peak (band 6-20): the world splits into many small polities and every one of them
  founds lasting institutions. Contact was 0 because wars were rare (median 3 against 44 trade
  routes): war needs stress, and with no bad years stress stayed near zero once land filled up.
  The first tuning run (78 rounds before roci restarted) only took ±30% steps, too small to bring
  counts that are 2-5x outside their band back into it.
- **New rule: regional droughts.** The map is 4 × 3 regions; each year a region not already in
  drought starts one with p `P.droughtP`, lasting `P.droughtLen`-`2·P.droughtLen` years and cutting
  farmland yield there by `P.droughtSev`. The drought is logged and becomes a cause of whatever it
  stresses. It singles out no polity and protects none. Compared on the same 30 runs:
  | Rule | Median | Contact | Wars | Turnover |
  |---|---|---|---|---|
  | none | 0.456 | 0 | 3 | 32 |
  | regional droughts | 0.522 | 1 | 39 | 78 |
  | populations overshoot (growth undamped below K) | 0.425 | 0 | 5 | 54 |
  Droughts fix contact and migrations; turnover and institution counts still need the tuner, which
  now takes an occasional large step (×e^(±1.2)) as well as small ones.
- **Can the people die out?** Yes - nothing floors population or protects the last polity: with
  `cellK` 12 the first band starved in year 1. But in 120 runs it never happened, because after the
  first few centuries there are 15-40 polities spread across the continent and every killer
  (famine, war, plague, drought) is local or hits a fraction at a time. Extinction after year ~500
  would need a continent-wide shock, and the rules have none. Left as is: forcing it would be an
  authored outcome. Flagged for Dustin.
- **World tuning run 2 - gap, not passed.** The tuner process stopped on its own at 16:04 CST, 50 min
  into its 90-minute box after 146 rounds, without its final summary or write-back (cause unknown; roci
  had not restarted). Best settings rebuilt from the round log into `runs/tuning/world-best-run2.json`;
  `world/params.js` keeps the hand-set start. Training median 0.522 → 0.608, 0 of 30 runs ≥ 0.7.
  Held-out world seeds 4, 5: median 0.521, 0 of 20. People extinct in 0 of 50 runs.
  Stuck parts: institutions (median 67 lasting 500+ years against a band of 2-8 - every polity founds
  up to four and few end) and turnover. This is now a rule or yardstick question, not a tuning one.
- **New rule: institutions end with the realm that founded them.** They already ended when their
  polity died or was absorbed; now they also end when it fragments in a collapse, or splits and the
  founding side keeps less than half its people. SPEC "Groups" step 10 amended. `WORLD_VERSION` →
  `world-2`. Test added; it fails on the old rules.
  Compared on the same 30 training runs (run 2's best values): median 0.608 → 0.576, institutions
  lasting 500+ years 55.5 → 58, turnover 50 → 63. **It barely moves the count**, because most
  polities never split after founding. The diagnostic that did move it: founding thresholds
  (`instPop`) ×4 → 7.5 lasting institutions (in band) and 6 of 30 runs ≥ 0.7. So the count was a
  parameter gap; the tuner can reach it with its large steps. Turnover is too *high*, not too low
  (50-80 collapses+absorptions against a band of 4-15).
- **Why world tuning run 2 died (most likely - its error output was lost, so unconfirmed):** a worker that throws (a parameter set the sim can't run) rejected
  the whole pool and killed the tuner, and its error output went nowhere. Now a crashing run scores 0
  and is counted in the log; stderr goes to `runs/tuning/world.err`.
- **World tuning run 3 - gap, not passed** (institutions rule in; hit the 300-round cap at ~85 min;
  no crashes). Training (10 rosters × world seeds 1-3): median 0.576 → 0.750, 17 of 30 ≥ 0.7.
  Held-out world seeds 4-7 (40 runs): median 0.555, 6 of 40 ≥ 0.7. People extinct in 0 of 70.
  Held-out part medians: diversity 0.7, turnover 0.67, migrations 0.33, institutions 0, contact 0,
  depth 1, no runaway 1, pulse 1. What the tuner found is a map trick, not a general fix: it raised
  `domFert` to 1.29 (domestication needs mean fertility above what most maps have), so on most maps
  nobody herds, nobody passes tech 1, and there are no institutions at all; on maps with rich river
  land everyone does and there are 50-70. Institutions are all-or-nothing either way. Also, runs with
  the same world seed score the same across rosters (e.g. world 5: rosters 1, 5, 7, 8 all 0.679):
  the map decides the history far more than the tank does.
- **Parameter bound: `domFert` ≤ 1.0** (ordinary plains). Run 3 pushed it to 1.29, which only river
  valleys meet, switching off herding on most maps. That fit 3 training maps and failed on new ones.
  A bound on a setting, not a rule; enforced in the tuner.
- **New rule: institutions are founded by chance.** Above the population threshold, a polity founds
  each kind with p `P.instP` per year instead of the moment it qualifies. SPEC "Groups" step 10
  amended; `WORLD_VERSION` → `world-3`. Test added; it fails on the old rule. Compared on 80 runs
  (10 rosters × world seeds 1-8, run 3 values with the bound): median 0.617 → 0.601, lasting
  institutions 34.5 → 23 at `instP` 0.005 - moving, still above the 2-8 band; the tuner owns `instP`.
- **Tuning now trains on 8 maps** (world seeds 1-8) and holds out 9-12, since the map was deciding
  history more than the roster.
- **World tuning run 4 (A + B) - gap, not passed.** 8 training maps, `domFert` ≤ 1, institutions by
  chance. Time box hit at 152 rounds. Training (80 runs): median 0.601 → 0.670, 31 of 80 ≥ 0.7.
  Held-out maps 9-12 (40 runs): median 0.592, 9 of 40. Settings in `runs/tuning/world-best-run4.json`.
- **New rules: the tank shapes history** (option C). (1) The people's starting culture comes from
  their roster behaviour: kin hunting → aggression, schooling → openness, brain → novelty (each
  0.2 + 0.6·trait, ±0.1 jitter); piety stays random. (2) Novelty speeds every tech step
  (`P.techP·(0.5 + novelty)`). (3) Meat and herd yield scale with the animal's size (`×(0.5 + size)`).
  (4) Plague risk scales with how closely the herd animal is related to the people in the roster tree
  (`×2·kinship`, kinship = 1/(1 + steps to the common ancestor/4)): the deep past can kill them, as the
  plan says. None names a species or polity; all read the roster. SPEC "From the roster" and
  "Groups" steps 9 and 12 amended. `WORLD_VERSION` → `world-4`. Test added; fails without (1).
  Compared on 80 runs, run 4 values: median 0.670 → 0.613 untuned, turnover 31 → 122, and the people
  died out in 4 runs (all on map 2, years 1961-3499) - the first extinctions in any world run.
  Rosters now matter more: on the same map, 8-9 of 10 rosters score differently (6-8 before).
- **Curiosity:** every roster's people are strong schoolers and kin hunters (≥ 0.8), because the tank's
  survivors all school. So cultures start similar; the tank's variety is in size, brain and lineage.
- **World tuning run 5 (A + B + C) - gap, not passed; stopped to talk with Dustin.** Time box hit at
  127 rounds. Training (80 runs): median 0.613 → 0.663, 27 of 80 ≥ 0.7; people extinct in 6.
  Held-out maps 9-12 (40 runs): median 0.548, 9 of 40, people extinct in 3. Held-out part medians:
  diversity 0.9, turnover 0, migrations 0.33, institutions 0, contact 0, depth 1, no runaway 1,
  pulse 1. Map 10 fails on every roster (one polity holds >70% for 1,000+ years, shallow causes);
  map 9 scores well on most. Settings in `runs/tuning/world-best-run5.json`. Three rule rounds and
  five tuning runs have moved the held-out median 0.52 → 0.59 → 0.55; the next step is a look at the
  yardstick with Dustin, not another rule.

## Phase 3 - yardstick review with Dustin (2026-11-28)

- **Rule for every yardstick fix (Dustin):** state the measurement flaw first, write the new
  definition before re-scoring, then re-score once. No tweaking a definition after seeing how it
  scores. Each fix is logged here.
- **0.7 is not a world gate (Dustin).** The plan never set a world target; 0.7 was copied from the
  tank. The score is a smoke alarm for boring history, not the goal. Plan: finish the yardstick
  fixes, re-tune once inside a time box, then move to phase 4 at whatever score that lands on. The
  real test of the world is whether the museum built from it is interesting.
- **Yardstick fix: contact.** Flaw: the part compared *event* counts, and events are not
  relationships. One war between two neighbours logs every time they fight, and a trade route logs
  again every time it is lost and re-formed, so the ratio tracked how chatty the log was, not how
  mixed the neighbourhood was. New definition, written before re-scoring: T = distinct neighbour
  pairs with at least one `trade-route` event, F = distinct pairs with at least one `war` event (a
  pair that did both counts in each). Contact = 1 if T > 0, F > 0 and neither exceeds 80% of T + F,
  else 0. Weight unchanged (1). SPEC score table amended.
  Re-scored once, held-out maps 9-12 × 10 rosters, run 5 settings: median 0.548 → 0.548, contact
  passes 6 of 40 (same as before). **The flaw I named was wrong:** trade-route events already equal
  distinct trading pairs on every run (e.g. 263 events, 263 pairs), because a route rarely re-forms.
  The pair definition is still the right measure and stays. What the numbers really show: on most
  maps hundreds of neighbour pairs trade and only 1-13 ever fight, and 8 of 40 runs have neither.
  That is a rule question (war is rare), not a yardstick one - logged, not tuned around.
- **Institutions end with their realm** was already in (`world-2`, above): split, conquest or
  collapse ends them. It did not settle turnover: held-out runs swing
  from 0-2 to 95+ against a band of 4-15.
- **World tuning run 6 - the one re-tune after the yardstick review.** Contact by pairs; 90-minute
  time box hit at 118 rounds, no crashes. Training (maps 1-8, 80 runs): median 0.663 → 0.750, 48 of
  80 ≥ 0.7. Held-out maps 9-12 (40 runs): median 0.548 → 0.617, 15 of 40 ≥ 0.7 (was 9), people extinct
  in 4. Held-out part medians: diversity 0.8, turnover 0.87, migrations 0.42, institutions 0, contact 0,
  depth 1, no runaway 1, pulse 1. Map 10 no longer grows a runaway empire on most rosters. Contact
  still fails nearly everywhere (maps either trade or fight, rarely both). Per Dustin, there is no
  world target: phase 3 closes here and phase 4 starts. Settings in `world/params.js` (copy in
  `runs/tuning/world-params-run6.js`; previous in `world-params-before-run6.js`).

## Visuals (2026-11-30)

- **Night bloom look, PC first (Dustin).** The tank fills the window; the water, light and ground are one
  WebGL2 shader (`tank/water.js`) fed the tank's cells as a texture. Render only: no sim code, state or
  determinism changes. Stays 2D because the sim is a 2D side slice; WebGL2 rather than WebGPU for reach.
- **Creatures are gelatinous forms from the real ocean** (`lib/draw.js`), picked by genome traits only:
  radial 1/2/3/4+ segments → moon / box / helmet / lion's mane jelly, no appendages → sea gooseberry;
  bilateral 1/2/3+ → comb jelly / Venus girdle / siphonophore chain (armour > 0.3 → salp chain). The hue
  gene's lower digits pick plain, two-tone or speckled colouring; hunters get lures or a wide mouth.
  Crowded creatures (neighbours within 5 cells) draw shorter, fainter tentacles so crowds stay readable.
  Dustin asked for more variety than one jelly shape ("nature is amazing").
- **Phone camera-hole padding** (40px top) now applies only under 760px wide.
- **Motion layer, stage 1 (Dustin, 2026-12-05): "creatures spin around all crazy".** Cause: brains turn up
  to 0.35 rad a tick and the renderer drew the sim heading raw (mean 283°/s, p99 1,200°/s on seed 55).
  `tank/motion.js` gives each creature a drawn body that chases its sim position with inertia, faces its
  averaged direction of travel, and turns no faster than its gait allows (mean 57°/s, cap 172°/s).
  Gaits: radial grazers pulse and coast in time with the bell; bilateral grazers glide with a slow
  meander; hunters (diet > 0.5) creep, then dart and stretch when near full thrust or striking.
  Render only: reads the sim, never writes it; `test/motion.test.js` checks the sim fingerprint is
  byte-identical with the layer running. Stage 2 (real intent and steering in the sim) is a rule change
  and gets its own entry.

## Phase 4 (2026-12-01)

- **Thin-bestiary check, before building.** 10 rosters × 5 world seeds on phase 3 code. Fossils are
  not thin: 36-89 extinct species per roster, and settlement reaches nearly every fossil cell.
  Extinct large hunters reachable in 9 of 10 rosters (roster 9: none). Living animals are thin in
  three: rosters 3 and 6 have one wild species besides the people and no livestock, roster 7 no
  livestock; roster 3's one animal dies out in 3 of 5 worlds.
- **Lost animals stay sacred (Dustin).** SPEC says "the wildlife species a polity took most from". Read
  as: food taken over the polity's whole history (hunting + herding, in food units), carried into
  every polity that splits or migrates off it. So an animal hunted to extinction keeps its place until
  something else has fed the people more. Not a rescue: it changes no animal or person, only who is
  revered. The totem event cites the polity's birth, the domestication (if livestock) and the
  wild-extinction (if gone).
- **Cultural memory has its own PRNG stream** (`fork('myth')`). Myths, totems, names and stories never
  feed back into the history, so phase 3 histories are unchanged event for event (tested).
  `WORLD_VERSION` → `world-5` (snapshots carry the new stream and per-polity myths).
- **Rules where SPEC section 4 was silent:**
  - "Size ≥ median" for a monster myth = the median size of all roster species (the find is a fossil,
    so survivors' median makes no sense).
  - A people founds one myth per beast: a second find of a species they already tell of is logged as
    a discovery only.
  - A retelling happens on trade (`P.mythSpread` per myth per route per year), war (`P.mythWar`, both
    ways), absorption (all myths pass) and when a group splits, migrates or fragments off (all myths
    pass). Each may drift with `P.mythDrift`; a drift is a `myth-version` citing the parent version
    and the trade/war/split event. Splits count as retellings because trade contact is near zero on
    most maps; without them myths would barely move.
  - A drift changes one of: size (×/÷ 1.2-1.5), a part count (±1-2), the power, or one syllable of the
    name (taken from the hearer's tongue).
  - The monster's power comes from the fossil species's own tank behaviours, weighted by strength
    (hunting → "devours the living", ambushing → "waits inside the stone", and so on). Fixed vocabulary
    of 7, one per behaviour: rule-level, not authored per myth.
  - Origin story: told once per polity, when it founds a temple or reaches tech 4. Each ancestor in the
    true chain keeps size, segments, limbs, symmetry and diet each with p 0.6; garbled otherwise. Each
    ancestor gets a name in the teller's tongue.
  - Tongues: 6 syllables per culture; a polity that splits off swaps one. Names are 2-3 syllables.
- **Starting values, untuned:** `digP` 0.002, `mythDrift` 0.3, `mythSpread` 0.01, `mythWar` 0.3.
- **Score: cultural memory joins with its SPEC weight (2).** It was left out in phase 3 because nothing
  produced it. Count = monster myths founded + distinct sacred animal species, written before
  scoring with it.
- **Foragers find fossils too, at half the rate (Dustin, 2026-12-02).** SPEC gated discovery on
  tech ≥ 2, and tech 2 needs livestock, so rosters 3, 6 and 7 never found a fossil in 5,000 years. The
  plan says "dig, farm or build", and tech 1 peoples already farm. New rule: tech 1 digs with
  `P.digP · P.forageDig · (1 − depth)`, `forageDig` 0.5.

## Phase 5 - the museum

- **The dig is two files.** `runs/<roster>/museum/w<world>/finds.json` is all the curator may read: no
  event ids at all (tested). `key.json` maps find id → world event id (and survey id → roster species)
  for the validator and the reveal switch only. SPEC said `runs/<seed>/finds.json`; one folder per world
  seed instead, since a roster has many worlds.
- **Own PRNG stream** (`fork('dig-<roster>')` off the world seed), so digging never touches history.
  Every candidate event draws its roll and dating error whether or not it survives, so the streams stay
  stable.
- **Rules where SPEC section 5 was silent:**
  - Events with no place (alliance) are found at the first actor's capital at the time.
  - "City" = a cell that was ever the capital of a polity with pop ≥ `P.townPop`.
  - Regions = the 4×3 drought regions; `undugShare` 0.25 → 3 of 12 never dug.
  - Weapons and seals are metal from tech 3, stone before. Grave goods are metal from tech 3, cloth/wood
    before.
  - Dating: the find gets a date range from its layer, centred on the true year plus error with
    sd = 0.06·age + 20 years, half-width 0.04·age + 25. The true year can fall outside it: a confident
    mistake that comes from the dirt, not from the curator.
  - What a find shows: scripts (the makers' syllables, so the curator can group finds by tongue without
    knowing polities), bodies as bones (no colour, brain or behaviour; teeth hint diet), a frieze's
    beast, a ledger's shortfall, a seal's kind.
- **Artifacts added beyond SPEC's list**, because the anthropology wing needs them: myth-version →
  temple frieze (retellings), origin-story → origin frieze, totem → animal figure, domestication →
  penned animal bones, plague → mass grave. New material bone (0.4, same as metal).
- **Field survey:** the museum stands at year 5,000, so the animals still alive (and the people, if
  they are) can be observed directly. Listed in finds.json as `survey`, keyed to roster species.
- **Archaeologist's names for peoples (Dustin, 2026-12-02).** A people is named for the find most
  over-represented among its finds against the whole dig ("Frieze Folk", "Pit People", "Bone
  Gatherers"). The best-known people keep the plain name; on a clash, the next most telling find, then
  place ("of the North") and time ("Late"). Replaces names built from script syllables.
- **Showcase prose (Dustin chose "rules curator + Claude prose", voice "stuffy 19th century").**
  `runs/8/museum/w2/prose.json` re-words exhibits as the Keeper. Written from finds.json and museum.json
  only. A plaque must cite exactly its exhibit's finds (`validateProse`, tested); a stale plaque falls
  back to the rules text. Showcase = roster 8 world 2 (recommended; people die out in 4137).
- **Mystery fix:** "What happened to X?" said "no mass grave" while citing mass graves. Now it cites the
  people's latest finds and, if any, their mass graves, and says so.

## Stage 2 - aquarium behavior (tank-4, 2026-12-11)

- **Why (Dustin):** creatures "just exist". Measured on tank-3 (seeds 55, 1, 8): 95-100% at full thrust
  with random turns, fleeing in 1-6% of samples, and hunters had no sense of where prey was (catches
  were bumps). The schooling measure was high only because families hatch in clumps.
- **Brain sets urges, steering executes (Dustin chose this over "senses only" and "fixed instincts").**
  Outputs become thrust, wander, eat, attack, mate, stick + forage, flee, school, chase; turn is gone.
  A prey-direction input is added (NIN 11→13, NOUT 6→10). Founders start as grazers with forage 1.2,
  flee 1, wander 0.4, school 0.3, chase 0 biases. Rules in SPEC.md "Steering". Genome length changes,
  so this is a new sim version, tank-4.
- **Agility:** turn rate scales with size (`P.agility` 1.2), so small prey can out-turn big hunters.
- **Confusion effect** (`P.confusion`): a target among kin is harder to kill. Without it, aimed hunters
  set off a size arms race (every lineage to size ≈1) and pools collapsed. Proposed to Dustin; he
  went ahead to regeneration with it in.
- **Handling time** (`P.handleTicks` 40): after a kill a hunter can't attack again for a while. Round 1
  of tuning (45 min on roci, without it) overfit: training 0.82→0.88 but held-out median 0.697 vs
  tank-3's 0.817, and seeds 4, 5, 103 died out completely. Traced: aimed hunters eat nearly everything
  (seed 4: ~1,500 kills in the first 1,000 ticks), then starve. Handling time caps the kill rate (the
  textbook brake on predator overshoot); with it all three survive to 40,000 ticks.
- **Tuning round 2** (roci, tank-tune.mjs, stopped at iteration 5 when all 10 training seeds passed):
  tidePeriod 1280, currentStrength 0.196, attackCost 0.0821, kinBonus 0.653 (round 1 had set confusion
  0.405, speed 0.231, metaSize 0.0595, atkK 7.41, lifeBase 846). Yardsticks untouched. Training median
  0.886 (10/10). **Held-out once: median 0.845, 8/8 pass, none die out** (tank-3: 0.817, 7/8). Species
  alive at the end across the 18 seeds: 6-57. Weak spots: seeds 5 and 9 have coexistence 0.11 and 0.06.
- **Regenerated (Dustin chose "regenerate everything"):** all 10 rosters. Alive at end: 1:12 2:16 3:27
  4:12 5:24 6:25 7:18 8:19 9:33 55:31 (tank-3: 11 11 2 5 15 2 6 8 29 7). The thin rosters 3 and 6 are
  thin no more.
- **New showcase: roster 7 world 2**, picked by the same rule as before (people die out, all five wings
  filled): the only one of 30 roster × world runs that does (people end 4507). Roster 8 world 2 now ends
  in 639 with 25 finds. The Keeper's prose is rewritten for it (`runs/7/museum/w2/prose.json`).
- **Test fixture:** "a lost animal stays sacred" needs a people whose only game animal dies out. Tank-4
  rosters keep their wildlife alive (0 extinct wild animals in 49 of 50 roster × world runs), so the
  test now runs on roster 3 as tank-3 left it (`test/fixtures/roster3-tank3.json`). Same assertion.
- **Visual motion layer** (stage 1, see "Visuals") still draws on top: the sim heading still moves about
  0.17 rad a tick, so the drawn body smooths it.

