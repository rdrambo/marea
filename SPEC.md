# SPEC

Frozen at the end of phase 0. Changes go in DECISIONS.md with a reason. **Rules** are frozen here.
**Parameters** (every number marked `P.name`) live in `tank/params.js` and `world/params.js`, and the
tuning loops may change them. A rule that only exists to force an outcome is not allowed.

## 1. Shared contracts

### Determinism

- All randomness comes from `lib/prng.js` (sfc32). Each sim has one root stream from its seed and
  forks named substreams (`rng.fork('label')`) so subsystems don't disturb each other.
- Sim state uses only `+ - * /`, `Math.sqrt`, `floor/abs/min/max`, and `lib/dmath.js`
  (`dsin`, `dcos`, `dtanh`). Never `Math.random`, `Math.sin/exp/tanh`, `Date`, or unordered iteration
  over objects with numeric-looking keys in sim code. Rendering may use anything.
- Fixed timestep: tank = 1 tick per step, world = 1 tick = 1 year.
- Entities are updated in ascending id order.
- Interventions (nudge and god mode) are recorded as events and replay at their tick. A run with no
  interventions is fully defined by `(sim version, seed, params)` - plus the roster for the world.

### Event log (`schemas/event.schema.json`)

Append-only JSONL, one file per sim per run (`runs/<seed>/tank-events.jsonl`, `world-events.jsonl`).

```
{ id: "T123" | "W45", tick: int, type: string, actors: [string], loc: {x,y} | null,
  causes: [event id], data: {} }
```

Ids are sequential per log, prefix `T` (tank) or `W` (world). `causes` only names earlier events.
**Causal depth** of an event = 1 + max causal depth of its causes (0 causes = depth 1).

### Roster (`schemas/roster.schema.json`)

The only thing the world reads from the tank. Written at the end of a tank run.

```
{ meta: { seed, ticks, simVersion },
  species: [{ id, name, parent: id|null, appeared: tick, extinct: tick|null,
              traits: { symmetry: "radial"|"bilateral", segments, size, armor, appendages,
                        diet, hue, brain },            // means over members, size/armor/diet/brain 0-1
              behaviors: { fleeing, schooling, ambushing, grazing, hunting, anchored, kinHunting },
                                                       // share of member-ticks, 0-1
              range: [zone], peakPop, fossilCount,
              fossils: [{ id, tick, x, layer }] }] }    // up to 8 samples
```

Zones: `deep`, `slope`, `intertidal`, `highpool`. Validator rules beyond the schema: every
`parent` exists and appeared no later than its child; `extinct` is null or ≥ `appeared` and ≤ `ticks`.

## 2. Tank (phase 1)

### The pool

- Side-view grid `P.W × P.H` cells; y grows downward. Each column has a seabed height. The left part
  is deep, the right part rises into a rocky intertidal shelf with bumps and basins (value noise from
  the seed). Cells below the seabed are ground: `rock` where the local slope is steep or on a bump,
  `sand` elsewhere.
- **Tide:** water surface `y = P.tideMid + P.tideAmp · dsin(2π · tick / P.tidePeriod)`. A cell is
  water if it is above ground and below the surface. A creature may only move into water cells.
  At low tide, basins on the shelf become isolated pools - nothing crosses between them.
- **Light** at a water cell = `max(0, 1 - depthBelowSurface / P.lightDepth)²`.
- **Algae** grows on each ground cell that touches water: `+= P.algaeGrowth · light` up to `P.algaeCap`
  (light measured at the water cell above it). Rock grows at full rate, sand at `P.sandAlgae`.
- **Plankton** lives in water cells and grows `+= P.planktonGrowth · light` up to `P.planktonCap`.
- **Current:** horizontal flow `vx(y, tick) = P.currentStrength · dsin(2π·tick/P.tidePeriod + y/P.H·π)`
  (ebbs and floods with the tide, shears with depth). Every `P.advectEvery` ticks plankton shifts one
  cell along the current where the target is water. Creatures drift by `vx · P.drift / (1 + 3·size)`
  unless anchored.
- Dead creatures sink straight down to the seabed and add `P.corpseFood · size` algae there. A corpse
  **fossilizes** with probability `P.fossilBase · (sand ? 1 : P.rockFossil) · (0.5 + armor + size)`.
  Its sediment layer is `floor(tick / P.layerTicks)`. Logged as `fossil`.

### Creatures

**Genome** (all floats, mutated by `+ normal · P.mutSigma`, then clamped):

| Gene | Range | Expressed as |
| --- | --- | --- |
| symmetry | 0-1 | radial if < 0.5, else bilateral |
| segments | 0-1 | `1 + floor(s · 7.99)` (1-8) |
| size | 0-1 | radius `P.rMin + size · (P.rMax - P.rMin)` |
| armor | 0-1 | defense, slows thrust |
| appendages | 0-1 | `floor(a · 8.99)` (0-8): reach and attack power |
| diet | 0-1 | 0 grazer → 1 hunter |
| hue | 0-1 | color only |
| brainSize | 0-1 | active hidden neurons `2 + floor(b · 6.99)` (2-8) |
| weights | -3..3 | 13 inputs × 8 hidden + 8 hidden × 10 outputs + biases (tank-4) |

**Brain:** inputs = nearest food (dx, dy scaled by proximity), nearest threat (dx, dy), nearest kin
(dx, dy), energy (0-1), light, tide phase (sin, cos), constant 1, nearest prey (dx, dy; tank-4). Hidden =
`dtanh`, masked to the active count. Outputs (`dtanh`): thrust, wander, eat, attack, mate, stick, forage,
flee, school, chase. An action fires when its output > 0. The last four plus wander are **urges** (tank-4,
DECISIONS.md "Stage 2 - aquarium behavior"): each pulls with weight max(0, output).
A threat is a creature of another species with `diet > 0.5` and radius > 0.8× own. Kin = same species.
Sensing radius `P.sense`. Brain ticks every `P.thinkEvery` ticks, staggered by id.

**Steering (tank-4):** when the brain ticks, the urges sum to a desired direction: forage toward the
nearest food; flee away from the nearest threat, ×(1 + 2·closeness); chase toward the nearest prey (another
species with radius < 1.2× own); school = 0.5·toward the kin centroid + kin mean heading + 1.5·separation
from kin closer than r + r' + 0.5; wander = the heading swung by `0.9·sin(tick·P.wanderRate + 1.7·id) +
0.4·sin(2.3·tick·P.wanderRate + 0.6·id)`. Low thrust is rest.

**Movement:** heading is a unit vector, turned toward the desired direction by at most the creature's
turn rate `P.turnRate · (1 + P.agility · (0.5 − size))` per tick (small bodies turn faster); small-angle
rotation then renormalize, snapping to the desired direction when it is within reach. A move blocked on
one axis slides along the other and flips the heading on the blocked axis. Speed = `thrust · P.speed / (1 + armor · P.armorDrag) · (0.6 + 0.1·appendages)`
(bilateral +`P.bilateralSpeed`). Blocked moves stop. A creature stranded in a non-water cell loses
`P.strandCost` energy per tick.

**Energy is the whole economy.** Max energy = `P.eMax · (0.5 + size)`. Per tick it pays:
`P.metaBase + P.metaSize·size² + P.metaArmor·armor·size + P.metaApp·appendages + P.metaBrain·hidden
+ P.metaSeg·segments + P.thrustCost·thrust·size`. Anchored creatures pay ×`P.anchorDiscount` metabolism.

- **Eat:** takes plankton in its cell, then from the other water cells within its rounded radius (filter
  feeding, DECISIONS.md "Phase 1 - tuning"), and algae on adjacent ground: `min(food, P.biteSize·(0.5+size))`,
  gained at `(1 - diet) · P.grazeEff`. Anchored creatures eat plankton only.
- **Attack:** costs `P.attackCost · (0.5+size)` whether it lands or not. Target = nearest other-species
  creature within reach (`r + 0.3·appendages`); creatures anchored on a rock column can't be targeted
  (refuge, DECISIONS.md "Phase 1 - tuning"). Lands with probability
  `sigmoid(P.atkK · (power − defense))`, power = `size·(1 + 0.15·appendages)·diet·(1 + kinHelp)`,
  defense = `size·(1 + P.armorDef·armor)·(1 + P.confusion·min(kin, 4)/4)` where kin = the target's
  same-species neighbours within `P.sense/2` (confusion effect, tank-4); `kinHelp = P.kinBonus` if a kin attacked the same target
  within the last `P.kinWindow` ticks. A landed attack kills; attacker gains
  `targetEnergy·diet·P.huntEff + P.bodyFood·targetSize`. After a kill a hunter can't attack for
  `P.handleTicks` ticks (handling time, tank-4).
- **Mate:** two touching same-species creatures both firing mate, both with energy ≥ `P.mateMin` share,
  and genome distance < `P.mateDist`: child genome = uniform crossover + mutation; each parent gives
  `P.mateGive` of its energy to the child.
- **Bud:** a creature with energy ≥ `P.budAt` share clones itself with mutation ×`P.budMut`, giving half
  its energy. This keeps life going before mating evolves.
- **Death:** energy ≤ 0, or age > `P.lifeBase · (0.5 + size)`. Killed creatures leave no corpse food.
- **Population cap:** `P.maxPop` - births are skipped while at cap (a hardware guard, not an outcome rule).

**Genome distance:** weighted Euclidean over symmetry, segments, size, armor, appendages, diet,
brainSize, plus `P.hueWeight` × hue.

### Species

Every `P.clusterEvery` ticks, for each species with ≥ `2·P.minSpecies` members (ascending id): run
2-means (seeded from the two most distant members, 5 iterations) on the distance genes. If the
centroids are farther apart than `P.splitDist` and both halves have ≥ `P.minSpecies` members, the
smaller half becomes a new species with `parent` = the old one (`speciation` event). A species with
0 members is extinct (`extinction` event). The founding population is one species.

### Measured behaviors (per creature-tick, sampled when the brain ticks)

fleeing = moving away from a visible threat; schooling = ≥ 2 kin within `P.sense/2`; ambushing =
hunter (diet > 0.5) with thrust ≤ 0 and prey visible; grazing = eating; hunting = attacking;
anchored = stuck; kinHunting = attacks that got the kin bonus ÷ attacks.

### Controls

Nudge: add food (patch of plankton), shift the tide (phase +¼), drop a rock (raise a seabed column),
warm/cool (×1.3 / ×0.7 growth for `P.tempTicks`). God mode: storm (strong current + strands
shallows), plague on one species (each member dies with p 0.5), cull a zone, meteor (kills a radius
and makes a crater). Each is logged as an `intervention` event and becomes a cause of the deaths and
extinctions it produces.

### Tank events

`founding`, `speciation`, `extinction`, `fossil`, `intervention`, `census` (every `P.clusterEvery`:
species counts). An extinction's causes: the species' speciation event, plus the intervention if one
killed the last member.

### Aquarium score

Six parts, 0-1 each, averaged:

1. **Band:** share of census samples with 6-25 species alive.
2. **Tree:** `min(1, depth/5) · min(1, branchingNodes/2)`, depth = longest parent chain.
3. **Coexistence:** longest stretch where a hunter species (diet > 0.5) and a grazer (diet < 0.35)
   are both alive ÷ (half the run), capped at 1.
4. **Extinctions:** `min(1, extinctions/3) · (a large hunter went extinct ? 1 : 0.5)`;
   large hunter = diet > 0.5 and size above the median species size.
5. **Body plans:** distinct (symmetry, segment-band, armor-band) combos among all species that
   reached `P.minSpecies` ÷ 4, capped at 1. Bands: segments 1-2/3-5/6-8, armor < 0.33/< 0.66/else.
6. **No monopoly:** 1 if no species held > 70% of creatures for > 20% of census samples, else
   `1 - excess share`.

**Survivor gate:** a run ending with 2 or fewer species alive has its score halved, so it can't
pass (DECISIONS.md "Phase 1 - tuning", 2026-11-28).

Target: score ≥ 0.7 on 3 of 5 tuning seeds; from tuning run 3, held-out median ≥ 0.7 with 5 of 8
held-out seeds ending with 3+ species.

## 3. World (phase 3)

### Map

`P.W × P.H` cells. Elevation = value noise × radial falloff. Ocean < `P.sea`, coast = land next to
ocean, then plains, forest (moisture noise > `P.forestMoist`), hills, mountains by elevation. Rivers
start from `P.rivers` high cells and walk downhill to the sea. **Fertility** per cell from terrain
(river +50%). **Ore** on hills/mountains with p `P.ore`.

### From the roster

- **Fossil record:** each extinct species's fossil samples are buried in cells in the biome that
  matches its zone (deep → coast, slope → plains, intertidal → forest/plains near rivers,
  highpool → hills), at `depth = (ticks − extinct) / ticks` (0 shallow, 1 deep).
- **Wildlife:** each surviving species gets a role:
  livestock if diet < 0.35 and size below the median survivor size and fleeing < 0.4; predator if
  diet > 0.5 and size ≥ median; pest if peakPop above the 75th percentile and size in the bottom quarter;
  otherwise game (relative sizes: DECISIONS.md "Phase 3"). Its biome follows its zones.
  Density per cell grows logistically (`P.wildR`, capacity by biome), diffuses to neighbors, and
  predators eat game and livestock.
- **The people:** the surviving species with the highest `brain + schooling + kinHunting`
  (ties → lowest id). Removed from wildlife. Their body plan is shown on the map and in the museum.
  They start as one band on the most fertile coast cell, with culture from their behaviour: aggression
  0.2 + 0.6·kinHunting, openness 0.2 + 0.6·schooling, novelty 0.2 + 0.6·brain (±0.1), piety random.
  Meat and herd yield scale ×(0.5 + animal size); plague risk ×2·kinship(people, herd animal);
  tech chances ×(0.5 + novelty) (DECISIONS.md "Phase 3").

### Groups

A polity: `pop`, `cells`, `tech` (1-4), `culture` = [aggression, openness, piety, novelty] in 0-1,
`stress` (decays ×`P.stressDecay` per year), `resilience` = `P.resBase + P.resTech·tech +
0.1·institutions`, `stability` per institution. Updated each year in ascending id:

1. **Capacity** `K = Σ cells fertility · techFood[tech] + hunt + herd`. Hunting takes
   `P.huntRate · pop` from game/livestock density in its cells; that wildlife drops. A wildlife
   species whose total density falls below `P.extinctFloor` goes extinct (`wild-extinction`,
   causes: the overhunting polities' `overhunt` events).
2. **Growth:** `pop += P.growth · pop · (1 − pop/K)`. If `pop > K` → `famine` (stress +, pop shrinks).
3. **Expand:** if `pop/cells > P.crowd`, claim the best adjacent unclaimed land cell.
4. **Migrate:** if stress > `P.migrateStress`, ≥ 30% of the polity moves ≥ 5 cells, preferring
   river and coast cells; it founds a new polity there (`migration`).
5. **Split:** if cells > `P.splitCells`, with p `P.splitP`, the half farther from the capital splits
   off with culture drift `± P.drift` (`split`).
6. **Contact:** polities that border each other are neighbors. **Trade** forms if their resources
   differ (ore, river, a livestock species) and mean openness > `P.tradeOpen` (`trade-route`); it adds
   `P.tradeK` to K, pulls culture and tech together, carries plague and myths.
7. **War:** p = `P.warBase · stress · cultureDist · aggression`; strength = pop · techPow[tech]; the
   loser loses cells and pop, and is absorbed below `P.absorbPop` (`war`, `absorbed`).
8. **Alliance:** trade partners with cultureDist < `P.allyDist` (`alliance`); breaks when either's
   stress > `P.allyBreak` (`alliance-broken`).
9. **Plague:** p = `P.plagueBase · density · livestockShare`; kills `P.plagueKill` of pop; spreads to
   trade partners next year (`plague`, causes include the `domestication` event).
10. **Institutions:** when pop > `P.instPop[k]` and tech ≥ 2 a dynasty/temple/law code/guild is founded
    with p `P.instP` per year
    (`institution`); stability drops with stress and it ends at 0 (`institution-end`). Institutions
    also end when their polity dies, is absorbed, fragments, or splits keeping less than half its people
    (DECISIONS.md "Phase 3").
11. **Collapse:** stress > resilience → loses half its people and fragments into 2-3 polities, or is
    absorbed by the strongest neighbor, or dies out if pop < `P.minPop` (`collapse`).
12. **Tech:** 2 needs a livestock species in reach and fertile land (`domestication`), 3 needs ore and
    ≥ `P.townPop`, 4 needs surplus (`pop < 0.8·K` for 50 years) and an institution. 4 is the cap.

Every major event lists its causes: the stress events (famine, war, plague, lost trade, drought)
that pushed it, the event that created the actors involved, and any intervention.

Snapshots every 100 years (`runs/<seed>/world/snap-<year>.json`). A run lasts `P.years` (5,000).

### Controls

Nudge: drought, good harvest, move a river, open a mountain pass. God mode: famine, plague, flood,
earthquake, smite a city. Logged as `intervention` events.

### Interesting history score

Each part maps to 0-1 with a band: 1 inside `[lo, hi]`, falling linearly to 0 at `lo/2` and `2·hi`.

| Part | Measure | Band | Weight |
| --- | --- | --- | --- |
| Polity diversity | peak polities alive at once | 6-20 | 2 |
| Turnover | collapse + absorbed events | 4-15 | 2 |
| Migrations | migration events | 3-12 | 1 |
| Institutions | institutions lasting ≥ 500 years | 2-8 | 2 |
| Contact | neighbour pairs that traded (T) and pairs that fought (F) both > 0, neither > 80% of T + F | 1 or 0 | 1 |
| Causal depth | mean causal depth of major events | ≥ 4 (0 at 1) | 2 |
| Cultural memory | fossil myths + sacred animals | ≥ 3 (0 at 0) | 2 |
| No runaway | no polity > 70% of people for > 1,000 years | 1 or 0 | 1 |
| Pulse | share of 100-year windows with a major event | ≥ 0.6 (0 at 0) | 1 |

Major events: famine, war, migration, split, collapse, absorbed, plague, institution,
institution-end, wild-extinction, domestication, discovery, myth.

**Gates** (fail any → 0): the people survive ≥ 1,000 years; polity count is not stuck at 1 for > half
the run; the run finishes inside `P.budgetMs`.

Tuning scores the **median** over all rosters × several world seeds.

## 4. Cultural memory (phase 4)

- **Discovery:** each year, a polity with tech ≥ 2 working a cell with fossils finds one with p
  `P.digP · (1 − depth)` (`discovery`, causes: the tank `fossil` event id).
- **Myths:** a find of a large hunter (diet > 0.5, size ≥ median) founds a monster myth (`myth`). The
  myth's description is the fossil's traits distorted: size ×1.5-3, a random part miscounted, one
  power. Myths spread along trade and conquest; each retelling mutates one attribute with p
  `P.mythDrift` (`myth-version`, causes: the parent version and the trade/war event).
- **Sacred animal:** every 100 years, the wildlife species a polity took most from becomes its totem
  if it isn't already (`totem`).
- **Origin story:** once a polity reaches tech 4 (or when it founds a temple), it gets an origin
  story: the people's true ancestor chain from the roster, with each trait kept with p 0.6 and
  garbled otherwise (`origin-story`).
- **Names:** each culture gets a syllable set from its seed; names are 2-3 syllables.

## 5. Museum (phase 5)

- **Preservation filter** over world events: an event leaves a find with p = material (stone 0.6,
  metal 0.4, wood/cloth 0.1) × age (`1 − 0.7 · age/years`) × place (city or river ×1.5) × dug
  (`P.undugShare` of regions are never dug). Event → artifact: alliance → treaty tablet, famine →
  grain ledger, war → weapons cache, myth → temple frieze, institution → seal or law stone, migration
  → grave goods far from home, collapse → burned layer, discovery → the fossil itself.
- Tank fossils found by `discovery` events go in the natural history wing as found.
- `runs/<seed>/finds.json` holds the finds; the curator reads only that file.
- Every exhibit lists `finds: [id]`. The citation validator checks each find exists and traces to a
  real event (which traces to a real event in the logs).
