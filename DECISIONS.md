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
