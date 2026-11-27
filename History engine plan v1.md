# History engine plan v1

A phased build plan for an unattended Claude Code run. There are two sims linked by deep time, then a museum of everything that happened. It's built from kickoff brief v2 and the interview on Nov 26-27.

## Decisions from the interview

- **Two sims, one contract.** The aquarium and the history engine are separate sims. A species roster file is the only link between them.
- **Hands-on level.** Nudge is the default in both sims. A separate god mode switch unlocks the dark stuff.
- **No safety net.** The sim never rescues the people. If they war, plague or overhunt themselves into the great filter, that's a valid ending and the museum covers it.
- **Tech ceiling.** Technology climbs through four stages it reaches on its own, capped around medieval. No gunpowder, no industry.
- **Museum tone: slightly off, for real.** The archaeologist only sees what the dig turns up, never the full logs, so the museum really is unsure of its own records. A reveal switch shows what actually happened.
- **One app, three parts**, on GitHub Pages: tank, world, museum. Any exhibit can deep-link to the exact moment it came from.
- **The aquarium is an alien tide pool.** Shallows, rocks and currents, with no fixed body plans.

## Design principles

- **Emergent, not authored.** No story beats are written in. Every exhibit traces back to a logged event id in one of the sims.
- **Rules simple, outcomes complex.** Prefer a few rules that interact over many rules that don't. If a rule only exists to force an outcome, cut it.
- **Legible.** Dustin can watch both sims run, pause, scrub and inspect any creature, cell or polity.
- **Loose coupling.** The roster file is the contract. Define its schema early and keep it small.
- **Deterministic.** Seeded PRNG and a fixed timestep everywhere, so a seed always replays the same world. That makes deep links and the reveal switch possible.
- **Fits Dustin's style.** Vanilla JS and Canvas, no framework, browser-first. Headless Node runs for long sims and tuning.

## Before the run (Dustin)

- Create an empty GitHub repo and give the Claude Code session access to it.
- Turn on GitHub Pages for it.
- Optional: pick the first showcase seed number. Otherwise the run picks one.

## App shape

```
/index.html        landing: pick a run, open tank, world or museum
/tank/             sim 1 viewer and controls
/world/            sim 2 viewer and controls
/museum/           generated museum site, three wings
/lib/              prng, event log, roster schema, shared drawing
/runs/<seed>/      roster.json, events.jsonl, snapshots, museum data
/tools/            headless Node runners, tuners, validators
SPEC.md            frozen rules and schemas
DECISIONS.md       every change to the spec, with the reason
```

The event log is append-only JSONL. Each event has an id, tick, type, actors, location and `causes` (ids of earlier events). Causal chains are what the museum is built from.

## Phase 0 - spec freeze

Write SPEC.md before any sim code: the tick rules for both sims, the roster schema, the event log schema and the scoring formulas below. Freeze it. Later changes go in DECISIONS.md with a reason, never silently.

**Done when:** SPEC.md exists, schemas are written as JSON Schema, and a tiny test proves the seeded PRNG replays identically in the browser and in Node.

## Phase 1 - the aquarium (ships on its own)

### The pool

- 2D tide pool: deep water, shallows, rocks, sand.
- Light falls from above, and algae grows on lit rock.
- Currents drift food and small creatures.
- **A tide cycle.** At low tide the shallows split into isolated pools. That one rule gives the sim real geographic isolation, which is how new species get made.
- Dead creatures settle in sand and sediment. Some fossilize, and each fossil is logged with position, depth layer and tick.

### Creatures

- **Genome, body:** symmetry (radial or bilateral), segment count, size, armor, appendages, diet (a 0-1 slider from grazer to hunter), color.
- **Genome, brain:** a tiny neural net. Inputs: nearest food, nearest threat, nearest kin, energy, light, tide phase. Outputs: thrust, turn, eat, attack, mate, stick to rock.
- **Energy is the whole economy.** Size, armor and appendages all cost energy. Hunting digests better than grazing but costs more to try. Every trait is a tradeoff, so nothing is free.
- Mating mixes genomes, with mutation.
- Species are found by clustering genomes every N ticks. A species is born when a cluster splits and dies when it empties. This gives the family tree.
- Rendering follows the genome, so a radial five-segment armored grazer looks like one.

### Controls

- **Nudge:** add food, shift the tide, drop a rock, warm or cool the water.
- **God mode:** storm, plague on one species, cull a zone, meteor.
- Pause, speed, scrub, and click a creature to see its genome and lineage.

### Tuning loop (headless)

Run many seeds, score them with the aquarium score below, adjust rule parameters (never outcomes), repeat. Time-box the loop. If it runs out, keep the best parameters and log why in DECISIONS.md.

**Aquarium score (0-1 per part, averaged):**

- Species alive at once stays in a target band (around 6-25) for most of the run.
- The family tree is at least 5 generations of species deep and branches more than once.
- At least one hunter lineage and one grazer lineage coexist for a long stretch.
- At least 3 extinctions, including at least one large hunter (this feeds the myths later).
- Body plan variety: species differ on symmetry, segments or armor, not only on color.
- No species holds more than 70% of all creatures for more than a fifth of the run.

### Field guide

A generated page per species: drawing from the genome, size, diet, behaviors measured from the logs (time spent fleeing, schooling, ambushing, grazing), range, ancestors and descendants, and when it appeared and died. Plus the full family tree and an extinction log. Every claim links to the tick in the tank.

**Done when:** replay is deterministic, 3 of 5 seeds score above the target, the field guide builds, and the tank is live on GitHub Pages. This is a finished toy. Ship it before starting phase 2.

## Phase 2 - roster export

- An exporter writes `roster.json` at the end of an aquarium run.
- **Per species:** id, generated name, parent id, appeared tick, extinct tick or null, traits, measured behaviors, range zones, peak population, fossil count and fossil samples.
- **Run metadata:** seed, ticks, sim version.
- A validator checks the schema, that every parent exists, and that ticks are in order.
- Produce about 10 rosters from different seeds. Phase 3 tunes against all of them, not one.

**Done when:** 10 valid rosters exist and the validator runs in tests.

## Phase 3 - the history engine

### Seeding the world from a roster

- Generate a continent from the seed: coast, plains, forest, hills, mountains and rivers.
- **Surviving species become wildlife.** Traits decide the role: small calm grazers can become livestock, big hunters become predators, fast breeders become pests. Each gets a biome range that follows its tide pool zones.
- **Extinct species become the fossil record.** They're buried in sediment cells at depths that follow how long ago they died out.
- **The people.** One surviving lineage is chosen by a fixed rule: the one with the most complex brains and the most social behavior (schooling, kin cooperation). It's never hand-picked. Their body plan carries into the world, so the people might be radial.

### The people and their rules

Keep it to these, and let them collide.

- **Groups:** a band, village or polity has population, territory, food sources, a tech stage and a culture vector (aggression, openness to trade, piety, appetite for new ideas).
- **Growth:** population grows toward what the land and their food sources can carry.
- **Hunting and herding:** taking from wildlife lowers wildlife numbers. Overhunting can drive a species extinct for real, and that gets logged.
- **Migration:** when crowded or starving, groups move along rivers and coasts first.
- **Splitting:** a large group can split. The new group's culture drifts, and that's how new peoples are born.
- **Trade:** neighbors with different resources form routes. Trade carries goods, ideas and disease.
- **Conflict:** the chance of war rises with resource stress, culture distance and aggression.
- **Alliances** form from trade plus similar culture, and break under stress.
- **Plague:** dense populations plus close contact with livestock breed outbreaks. The livestock descend from aquarium species, so the deep past can kill them.
- **Institutions:** a dynasty, temple, law code or guild appears once a polity passes size and tech thresholds, then persists with a stability counter.
- **Collapse:** when stress (famine, war, plague, lost trade) passes a polity's resilience, it breaks apart, is absorbed or dies out.
- **Tech stages**, each unlocked by conditions rather than a timer:
  1. Foraging
  2. Herding and farming, which needs a domesticable species and good land
  3. Metalworking, which needs ore and settled towns
  4. Writing, cities and states, which needs surplus and institutions. This is the cap.

One tick is one year. A run lasts about 5,000 years. The world saves a snapshot every 100 years, so the browser can jump to any era without re-running everything.

### Controls

- **Nudge:** drought, a good harvest, move a river, open a mountain pass.
- **God mode:** famine, plague, flood, earthquake, smite a city.
- Watch the map run, scrub through eras, and click a polity for its history.

### The interesting history score

This is what the tuning loop optimizes. Each part scores 0-1 on a band: full marks inside the target, sliding to zero outside it. That way the tuner can't win by making pure chaos or pure calm. All targets are starting points, tuned in DECISIONS.md if needed.

| Part | What it measures | Target band | Weight |
| --- | --- | --- | --- |
| Polity diversity | Peak polities alive at once | 6-20 | 2 |
| Turnover | Collapses (lost half its people, or absorbed or gone) | 4-15 | 2 |
| Migrations | Mass moves: at least 30% of a polity moving at least 5 cells | 3-12 | 1 |
| Long-lived institutions | Institutions lasting 500 years or more | 2-8 | 2 |
| Contact | Trade routes and wars both happen, neither above 80% of contact events | balanced | 1 |
| Causal depth | Average length of cause chains behind major events | 4 or more | 2 |
| Cultural memory | Myths tied to fossils, plus sacred animals from the roster | 3 or more | 2 |
| No runaway | No polity holds over 70% of all people for over 1,000 years | true | 1 |
| Pulse | Share of 100-year windows with at least one major event | 60% or more | 1 |

**Score = weighted average of the parts, then multiplied by the gates:**

- **History happened:** at least 1,000 years pass before the people die out. Dying out after that is allowed, because that's the great filter.
- **Not frozen:** the polity count isn't stuck at one for over half the run.
- **Finished:** the run completes inside its time budget.

Fail any gate and the score is zero.

**Tuning rules:** tune rule parameters, never events. Score the median across all 10 rosters and several world seeds, not the best one, so the rules work in general. Only after tuning, pick the top-scoring seeds as showcase worlds.

**Done when:** the median score passes the target, the world viewer runs in the browser, and replay from a snapshot matches the headless run.

## Phase 4 - cultural memory

All of it comes from logged data on both sides, by rules, so the museum can show the real link.

- **Fossils seed myths.** When people dig, farm or build in a cell with fossils, a discovery event is logged. A fossil of an extinct large hunter becomes a monster myth tied to that fossil's id. The myth distorts the fossil: bigger, missing parts filled in wrong, given powers.
- **Myths mutate as they spread.** Trade and conquest carry myths, and each retelling can drift. Every version is logged, so the museum can show a myth's family tree.
- **Sacred animals.** The species a people depends on most (livestock, main prey) becomes a totem.
- **Origin stories half-remember the ancestors.** They're generated from the people's real lineage in the roster, with some traits kept and others garbled. The reveal switch shows the true ancestor.
- Names come from a syllable generator per culture, so each people sounds like itself.

**Done when:** a showcase world has at least 3 fossil myths, a myth with at least 3 logged versions, and an origin story that traces back to the roster.

## Phase 5 - the museum

### The dig

The archaeologist never reads the logs directly. A preservation filter decides what survives:

- Stone outlasts wood.
- Old things are rarer than recent ones.
- Cities and river mud preserve more.
- Some regions are never dug.

The surviving finds become artifacts: a treaty tablet from an alliance event, a grain ledger from a famine, a weapons cache from a battle, a temple frieze from a myth.

### The curator

Claude, during the run, reads only the finds and writes the museum: exhibit text, dates, interpretations and confident mistakes. It's allowed to be wrong, as long as each error comes from missing evidence and not invention. Every exhibit lists the find ids it's based on. A validator checks that every find exists and traces to real events.

### Three wings and two extras

- **Natural history:** fossils as found, and the tree of life as the museum reconstructs it.
- **Anthropology:** the people's lineage, their origin stories, their sacred animals.
- **History:** maps of the world at different eras, exhibits for empires that rose and fell, artifacts, a timeline.
- **Mysteries:** gaps and contradictions the finds can't explain.
- **The last exhibit,** only if the people died out: what the finds say about the end.

The best exhibits cross wings, like a monster myth frieze next to the fossil that inspired it.

### The reveal switch

Flip it on any exhibit to see what actually happened: the real events, the real ancestor, the real cause. The museum's version and the truth sit side by side, and each one links to the moment in the tank or world.

**Done when:** the museum builds for a showcase seed, all three wings have exhibits, at least one exhibit crosses wings, and every claim passes the citation validator.

## Phase 6 - report

A short REPORT.md and a landing page section covering:

- What emerged in the best worlds.
- What the tuning taught: which rules mattered, which were dead weight.
- The seeds that produced the best worlds, with one line on each.
- What to try first.
- Known gaps and next ideas.

## Guardrails for the unattended run

- Commit after each phase. Don't start a phase until the last one's done-when passes, or until its time box ends and the gap is logged.
- Tests run before every commit. Never skip or weaken a test to get green.
- Never hand-author an event, a species or an exhibit fact. If the output is boring, tune the rules and rerun.
- Every tuning loop has a time box and an iteration cap.
- Spec changes go in DECISIONS.md with the reason.
- Keep the browser at a smooth frame rate: spatial hashing in the tank, snapshots in the world.

## Done means

Dustin can watch the tank, watch a world grow from what lived there, and open a museum where a myth exhibit points to the real fossil behind it. He can flip the reveal switch and verify both in the logs.

## Parked for later

- Sound.
- Sharing a run as a link someone else can open.
- Letting Dustin plant his own species in the tank before a run.
- Going past the medieval cap.
