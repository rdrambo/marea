// Visual motion layer: how creatures LOOK like they move. Reads the sim, never writes to it.
// The sim's heading jitters (the brain can turn ~20 degrees a tick), so drawing it raw makes
// creatures spin. Here each creature gets a smoothed body that chases its sim position with
// inertia, faces where it is actually going, and turns no faster than its style allows.
// Gaits by style: jellies pulse and coast, grazers meander, hunters stalk then lunge.
// Sim state and outcomes are untouched: this module only keeps its own Map of visual state.

const TAU = Math.PI * 2;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// gait: 'pulse' radial jellies, 'glide' bilateral grazers/omnivores, 'stalk' hunters
export function gaitOf(c) {
  if (c.diet > 0.5) return 'stalk';
  return c.bilateral ? 'glide' : 'pulse';
}

const TURN = { pulse: 0.8, glide: 1.3, stalk: 1.5 }; // max visual turn, rad/s (a lunge doubles it)
const HEAD_LAG = 0.6; // seconds: heading follows the travel direction averaged over about this long
const FOLLOW = { pulse: 3, glide: 5, stalk: 4 };     // how hard the body chases the sim position, 1/s
export const PULSE_RATE = 2.2;                         // matches the bell pulse in lib/draw.js

export function createMotion() {
  const m = new Map(); // id -> visual state

  // dt in seconds (clamped), time in seconds, tick = sim tick now, simRate = sim ticks per second right now
  function update(creatures, dt, time, tick, simRate) {
    dt = Math.min(0.1, Math.max(0, dt));
    const seen = new Set();
    for (const c of creatures) {
      seen.add(c.id);
      let s = m.get(c.id);
      const gait = gaitOf(c);
      if (!s) { s = { x: c.x, y: c.y, vx: 0, vy: 0, ang: Math.atan2(c.hy, c.hx), lunge: 0, gait, speed: 0, px: c.x, py: c.y, tick, simV: 0 }; m.set(c.id, s); continue; }
      if (tick < s.tick) { s.px = c.x; s.py = c.y; s.tick = tick; } // scrubbed back
      if (tick > s.tick) { s.simV = Math.hypot(c.x - s.px, c.y - s.py) / (tick - s.tick); s.px = c.x; s.py = c.y; s.tick = tick; } // sim speed, cells/tick
      const ph = c.id * 0.7;
      let dx = c.x - s.x, dy = c.y - s.y;
      const jump = 6 + simRate * 0.02; // what counts as a teleport grows with sim speed
      if (dx * dx + dy * dy > jump * jump) { s.x = c.x; s.y = c.y; s.vx = s.vy = 0; continue; } // teleport (scrub, nudge): snap
      // follow gain, shaped by gait
      let k = FOLLOW[gait] * (1 + simRate / 60); // faster sim, tighter follow so nobody falls behind
      if (gait === 'pulse') { const p = Math.sin(time * PULSE_RATE + ph); k *= p > 0 ? 0.6 + 2.2 * p * p : 0.25; } // thrust on contraction, coast between
      if (gait === 'stalk') {
        const fast = s.simV > 0.7 * c.speedMul || (c.out && c.out[3] > 0); // near full thrust, or striking
        s.lunge += ((fast ? 1 : 0) - s.lunge) * Math.min(1, dt * (fast ? 8 : 2));
        k *= 0.45 + 1.8 * s.lunge; // creep, then dart
      }
      // critically damped spring toward the sim position
      const a = Math.min(1, k * dt);
      const tvx = dx * k, tvy = dy * k;
      s.vx += (tvx - s.vx) * Math.min(1, a * 2); s.vy += (tvy - s.vy) * Math.min(1, a * 2);
      s.x += s.vx * dt; s.y += s.vy * dt;
      // face the direction of travel; hold heading when nearly still (or anchored)
      const h = Math.min(1, dt / HEAD_LAG);
      s.hx = (s.hx ?? 0) * (1 - h) + s.vx * h; s.hy = (s.hy ?? 0) * (1 - h) + s.vy * h; // slow average of travel
      const sp = Math.hypot(s.vx, s.vy);
      if (Math.hypot(s.hx, s.hy) > 0.3 && !c.anchored) {
        const want = Math.atan2(s.hy, s.hx);
        let d = wrap(want - s.ang);
        d = Math.sign(d) * Math.max(0, Math.abs(d) - 0.12); // small wobbles don't turn the body
        const max = TURN[gait] * (gait === 'stalk' ? 1 + s.lunge : 1) * dt;
        s.ang = wrap(s.ang + Math.max(-max, Math.min(max, d)));
      }
      s.speed = sp;
      s.gait = gait;
    }
    for (const id of m.keys()) if (!seen.has(id)) m.delete(id);
  }

  // where to draw creature c: position, heading angle, body stretch
  function pose(c, time) {
    const s = m.get(c.id);
    if (!s) return { x: c.x, y: c.y, ang: Math.atan2(c.hy, c.hx), stretch: 1 };
    let x = s.x, y = s.y, stretch = 1;
    const ph = c.id * 0.7, moving = Math.min(1, s.speed / 2);
    if (s.gait === 'glide' && moving > 0) { // a slow side-to-side meander while it travels
      const w = Math.sin(time * 1.3 + ph) * 0.35 * moving;
      x += -Math.sin(s.ang) * w; y += Math.cos(s.ang) * w;
    }
    if (s.gait === 'stalk') stretch = 1 + 0.18 * s.lunge * moving;
    return { x, y, ang: s.ang, stretch };
  }

  return { update, pose, state: m };
}
