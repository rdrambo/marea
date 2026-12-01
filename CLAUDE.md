# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Status

`History engine plan v1.md` is the plan; `SPEC.md` is the frozen rule set; `DECISIONS.md` logs every change and open call. Read SPEC.md before touching sim code.

## Commands

- `npm test` - all tests (`node --test`, files in `test/*.test.js`). One file: `node --test test/prng.test.js`.
- `node tools/serve.mjs 8080` - local static server for the browser app.
- Browser tests use Playwright via `tools/browser.mjs`, which falls back to the cached Chromium by path.

## What this is

Two sims linked by deep time, then a museum of what happened, in one app on GitHub Pages:

1. **Tank** - an alien tide pool. Creatures with genome-driven bodies and tiny neural-net brains evolve; species come from genome clustering; fossils are logged.
2. **World** - a history engine. A continent seeded from the tank's `roster.json`: surviving species become wildlife and livestock, extinct ones become buried fossils, one lineage (picked by a fixed rule) becomes the people. One tick = one year, ~5,000 years, capped at medieval tech.
3. **Museum** - built only from what a dig turns up (a preservation filter over the logs), so it is plausibly wrong. A reveal switch shows the truth.

## Architecture invariants

- **The roster file is the only link between tank and world.** Keep its schema small; never let the world read tank internals.
- **Deterministic everywhere.** Seeded PRNG and fixed timestep in both sims, identical in browser and Node. Deep links, snapshots and the reveal switch all depend on this - never use `Math.random()` or wall-clock time in sim code.
- **Event log is append-only JSONL.** Each event: id, tick, type, actors, location, `causes` (ids of earlier events). The museum is built from causal chains, so every major event must carry its causes.
- **Everything traces to a logged event.** No authored story beats, species, events or exhibit facts. Every exhibit cites find ids; a validator checks finds exist and trace to real events.
- **The curator never reads the logs directly** - only the finds that survive the dig filter.
- World saves a snapshot every 100 years so the browser can jump to any era.

## Planned layout

```
/index.html   landing: pick a run, open tank, world or museum
/tank/ /world/ /museum/   the three parts
/lib/         prng, event log, roster schema, shared drawing
/runs/<seed>/ roster.json, events.jsonl, snapshots, museum data
/tools/       headless Node runners, tuners, validators
SPEC.md       frozen rules and schemas (JSON Schema)
DECISIONS.md  every spec change, with the reason
```

## Stack

Marea is PC first (Dustin mostly runs it on a desktop browser) - this overrides the phone-first rule in the global CLAUDE.md. Keep it usable on a phone. Battery and GPU cost are not a concern (Dustin, 2026-11-30).


Vanilla JS and Canvas, no framework, browser-first. Headless Node for long runs and tuning. Spatial hashing in the tank and snapshots in the world to keep the browser smooth.

## Working rules from the plan

- Phases run in order (0 spec freeze -> 1 tank -> 2 roster export -> 3 world -> 4 cultural memory -> 5 museum -> 6 report). Don't start a phase until the last one's "done when" passes or its time box ends with the gap logged in DECISIONS.md.
- SPEC.md is frozen after phase 0. Changes go in DECISIONS.md with a reason, never silently.
- Tuning adjusts rule parameters, never outcomes. Score the median across all rosters and world seeds, not the best one. Every tuning loop has a time box and iteration cap.
- If output is boring, tune the rules and rerun - don't hand-author.
- Yardstick fixes only for a broken measurement: state the flaw, write the new definition, then re-score once. Never tweak a definition after seeing its score. Log each in DECISIONS.md (Dustin, 2026-11-28).
- The world has no score target - 0.7 was copied from the tank. The score is a smoke alarm for boring history; the museum is the real test (Dustin, 2026-11-28).
- Git: commit and push to `main` after each phase passes its "done when" (Dustin approved, 2026-11-27). Repo is `rdrambo/marea`, Pages serves `main` from the root.
- Tests run before every commit. Never skip or weaken a test to get green.
- No safety net: the sim never rescues the people. Extinction after 1,000 years is a valid ending.
