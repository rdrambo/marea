// Tank sim (SPEC.md section 2). Pure and deterministic: same seed + params + interventions
// = same run, in Node or the browser.
import { makeRng, hashStr } from '../lib/prng.js';
import { dsin, dcos, dtanh, clamp, sigmoid, TAU } from '../lib/dmath.js';
import { makeLog } from '../lib/events.js';
import { TANK_PARAMS } from './params.js';

export const SIM_VERSION = 'tank-4';

// Genome layout
export const G = { SYM: 0, SEG: 1, SIZE: 2, ARMOR: 3, APP: 4, DIET: 5, HUE: 6, BRAIN: 7, W: 8 };
const NIN = 13, NH = 8, NOUT = 10;
// outputs: 0 thrust, 1 wander, 2 eat, 3 attack, 4 mate, 5 stick, then urges 6 forage, 7 flee, 8 school, 9 chase
export const OUT = { THRUST: 0, WANDER: 1, EAT: 2, ATTACK: 3, MATE: 4, STICK: 5, FORAGE: 6, FLEE: 7, SCHOOL: 8, CHASE: 9 };
const W1 = G.W, W2 = W1 + NIN * NH, B2 = W2 + NH * NOUT;
export const GLEN = B2 + NOUT;
const DIST_GENES = [[G.SYM, 1], [G.SEG, 1], [G.SIZE, 1], [G.ARMOR, 1], [G.APP, 1], [G.DIET, 1.5], [G.BRAIN, 0.5]];
export const ZONES = ['deep', 'slope', 'intertidal', 'highpool'];

export function express(g, P) {
  const seg = 1 + Math.floor(g[G.SEG] * 7.99);
  const app = Math.floor(g[G.APP] * 8.99);
  const hidden = 2 + Math.floor(g[G.BRAIN] * 6.99);
  const size = g[G.SIZE], armor = g[G.ARMOR], diet = g[G.DIET];
  const bilateral = g[G.SYM] >= 0.5;
  const turn = P.turnRate * (1 + P.agility * (0.5 - size));
  return {
    seg, app, hidden, size, armor, diet, bilateral,
    r: P.rMin + size * (P.rMax - P.rMin),
    maxE: P.eMax * (0.5 + size),
    meta: P.metaBase + P.metaSize * size * size + P.metaArmor * armor * size + P.metaApp * app + P.metaBrain * hidden + P.metaSeg * seg,
    speedMul: P.speed / (1 + armor * P.armorDrag) * (0.6 + 0.1 * app) * (bilateral ? 1 + P.bilateralSpeed : 1),
    life: P.lifeBase * (0.5 + size),
    turn, turnSin: turn - turn * turn * turn / 6, // agility: small bodies turn faster (sin by small-angle series)
  };
}

export function genomeDist(a, b, P) {
  let s = 0;
  for (const [i, w] of DIST_GENES) { const d = a[i] - b[i]; s += w * d * d; }
  const dh = Math.abs(a[G.HUE] - b[G.HUE]);
  const h = Math.min(dh, 1 - dh) * P.hueWeight;
  return Math.sqrt(s + h * h);
}

function speciesName(seed, id) {
  const r = makeRng(hashStr(`name:${seed}:${id}`));
  const on = ['k', 'th', 'v', 'm', 'r', 'z', 'l', 's', 'ch', 'p', 'gl', 'qu', 'n', 'x', 'dr'];
  const vo = ['a', 'e', 'i', 'o', 'u', 'ae', 'y', 'ou'];
  const end = ['thrix', 'pod', 'ella', 'ops', 'ura', 'idae', 'on', 'ax', 'ula', 'ix', 'yne'];
  let s = '';
  const n = 1 + r.int(2);
  for (let i = 0; i < n; i++) s += r.pick(on) + r.pick(vo);
  s += r.pick(end);
  return s[0].toUpperCase() + s.slice(1);
}

export function createTank(seed, overrides = {}) {
  const P = { ...TANK_PARAMS, ...overrides };
  const { W, H } = P;
  const root = makeRng(seed);
  const rTerrain = root.fork('terrain'), rLife = root.fork('life'), rFossil = root.fork('fossil'), rGod = root.fork('god');
  const log = makeLog('T');

  // ---- terrain: g[x] = first ground row (y down). Deep left, slope, rocky shelf, beach.
  const g = new Int32Array(W);
  const knots = Array.from({ length: Math.ceil(W / 8) + 2 }, () => rTerrain.float());
  const noise = (x) => { const i = Math.floor(x / 8), t = (x % 8) / 8, s = t * t * (3 - 2 * t); return knots[i] * (1 - s) + knots[i + 1] * s; };
  const knots2 = Array.from({ length: Math.ceil(W / 3) + 2 }, () => rTerrain.float());
  const noise2 = (x) => { const i = Math.floor(x / 3), t = (x % 3) / 3; return knots2[i] * (1 - t) + knots2[i + 1] * t; };
  for (let x = 0; x < W; x++) {
    const f = x / W;
    let y;
    if (f < 0.3) y = H - 5 - noise(x) * 4;
    else if (f < 0.52) { const t = (f - 0.3) / 0.22; y = (H - 5) * (1 - t) + (P.tideMid + P.tideAmp + 4) * t - noise(x) * 3; }
    else if (f < 0.94) y = P.tideMid + 3 + (noise(x) - 0.5) * 18 + (noise2(x) - 0.5) * 4 - (f - 0.52) * 14;
    else y = P.tideMid - P.tideAmp - 3 - (f - 0.94) * 40;
    g[x] = clamp(Math.round(y), 2, H - 2);
  }
  const rock = new Uint8Array(W);
  let trapH, zoneOf;
  function recomputeTerrain() {
    for (let x = 0; x < W; x++) {
      const l = g[Math.max(0, x - 1)], r = g[Math.min(W - 1, x + 1)];
      rock[x] = Math.abs(l - r) >= 2 || g[x] < Math.min(l, r) || x / W > 0.52 && (x * 7 + seed) % 5 === 0 ? 1 : 0;
    }
    // Pools: water held up to the lower of the highest crests on each side.
    trapH = new Float64Array(W);
    const maxL = new Float64Array(W), maxR = new Float64Array(W);
    for (let x = 0; x < W; x++) maxL[x] = Math.max(x ? maxL[x - 1] : 0, H - g[x]);
    for (let x = W - 1; x >= 0; x--) maxR[x] = Math.max(x < W - 1 ? maxR[x + 1] : 0, H - g[x]);
    for (let x = 0; x < W; x++) trapH[x] = Math.min(maxL[x], maxR[x]);
    zoneOf = new Uint8Array(W);
    for (let x = 0; x < W; x++) zoneOf[x] = g[x] > 0.55 * H ? 0 : g[x] > P.tideMid + P.tideAmp + 3 ? 1 : g[x] > P.tideMid ? 2 : 3;
  }
  recomputeTerrain();

  const surfY = new Float64Array(W); // y of the water top per column (>= g[x] means dry)
  const isolated = new Uint8Array(W);
  let seaY = P.tideMid, tidePhaseOff = 0;
  function updateWater(tick) {
    seaY = P.tideMid + P.tideAmp * dsin(TAU * tick / P.tidePeriod + tidePhaseOff);
    const seaH = H - seaY;
    for (let x = 0; x < W; x++) {
      const wh = Math.max(seaH, trapH[x]);
      surfY[x] = H - wh;
      isolated[x] = trapH[x] > seaH && trapH[x] > H - g[x] ? 1 : 0;
    }
  }
  const isWater = (x, y) => { const xi = x | 0, yi = y | 0; return xi >= 0 && xi < W && y >= 0 && yi < g[xi] && y >= surfY[xi]; };
  const light = (x, y) => { const d = 1 - (y - surfY[x | 0]) / P.lightDepth; return d > 0 ? d * d : 0; };

  const plankton = new Float64Array(W * H), plankTmp = new Float64Array(W * H);
  const algae = new Float64Array(W);
  for (let x = 0; x < W; x++) algae[x] = P.algaeCap * 0.5;
  plankton.fill(P.planktonCap * 0.5);
  let growMul = 1, growUntil = -1, stormUntil = -1;

  // ---- creatures and species
  const creatures = [];
  let nextId = 0;
  const species = new Map(); // id -> record
  let nextSp = 0;
  function newSpecies(parent, tick, causes) {
    const id = 'S' + nextSp++;
    const rec = {
      id, name: speciesName(seed, id), parent, appeared: tick, extinct: null, count: 0, peak: 0,
      stats: { samples: 0, fleeing: 0, schooling: 0, ambushing: 0, grazing: 0, hunting: 0, anchored: 0, attacks: 0, kinAttacks: 0 },
      zones: [0, 0, 0, 0], traits: null, fossilCount: 0, fossils: [], event: null,
    };
    rec.event = log.add(tick, parent ? 'speciation' : 'founding', { actors: parent ? [id, parent] : [id], causes });
    species.set(id, rec);
    return rec;
  }

  function makeCreature(genome, sp, x, y, e, tick) {
    const c = { id: nextId++, sp, x, y, hx: 1, hy: 0, dx: 0, dy: 0, kin: 0, fedTick: -1e9, e, age: 0, born: tick, g: genome, ...express(genome, P), out: new Float64Array(NOUT), anchored: false, hitTick: -999, hitSp: null, mated: -1, dead: false };
    return c;
  }

  function mutate(src, rng, mul) {
    const out = Float64Array.from(src);
    for (let i = 0; i < GLEN; i++) {
      if (!rng.chance(P.mutRate)) continue;
      if (i < G.W) out[i] = i === G.HUE ? (out[i] + rng.normal() * P.mutSigma * mul + 1) % 1 : clamp(out[i] + rng.normal() * P.mutSigma * mul, 0, 1);
      else out[i] = clamp(out[i] + rng.normal() * P.weightSigma * mul, -3, 3);
    }
    return out;
  }

  // Founders: one species of small, mostly grazing drifters with random brains.
  const founding = newSpecies(null, 0, []);
  {
    const base = new Float64Array(GLEN);
    base[G.SYM] = rLife.float(); base[G.SEG] = rLife.range(0.1, 0.4); base[G.SIZE] = rLife.range(0.15, 0.35);
    base[G.ARMOR] = rLife.range(0, 0.2); base[G.APP] = rLife.range(0.1, 0.3); base[G.DIET] = rLife.range(0.1, 0.3);
    base[G.HUE] = rLife.float(); base[G.BRAIN] = rLife.range(0.1, 0.4);
    for (let i = G.W; i < GLEN; i++) base[i] = rLife.normal() * 0.6;
    // Founders are grazers with a temperament, set as urge biases: forage, flee, a little wander and
    // schooling, no chasing. Evolution may rewire any of it.
    base[B2 + OUT.EAT] = 1.5; base[B2 + OUT.THRUST] = 1.2; base[B2 + OUT.STICK] = -1;
    base[B2 + OUT.FORAGE] = 1.2; base[B2 + OUT.FLEE] = 1; base[B2 + OUT.WANDER] = 0.4; base[B2 + OUT.SCHOOL] = 0.3; base[B2 + OUT.CHASE] = 0;
    updateWater(0);
    for (let i = 0; i < P.founders; i++) {
      let x, y;
      do { x = rLife.range(0.3 * W, 0.9 * W); y = rLife.range(0, H); } while (!isWater(x, y));
      const gnm = mutate(base, rLife, 3);
      const c = makeCreature(gnm, founding.id, x, y, 0, 0);
      c.e = c.maxE * 0.6;
      creatures.push(c);
    }
  }

  // ---- spatial hash
  const BS = 8, BW = Math.ceil(W / BS), BH = Math.ceil(H / BS);
  const buckets = Array.from({ length: BW * BH }, () => []);
  function rehash() {
    for (const b of buckets) b.length = 0;
    for (const c of creatures) buckets[clamp((c.y / BS) | 0, 0, BH - 1) * BW + clamp((c.x / BS) | 0, 0, BW - 1)].push(c);
  }
  function near(c, rad, fn) {
    const x0 = Math.max(0, ((c.x - rad) / BS) | 0), x1 = Math.min(BW - 1, ((c.x + rad) / BS) | 0);
    const y0 = Math.max(0, ((c.y - rad) / BS) | 0), y1 = Math.min(BH - 1, ((c.y + rad) / BS) | 0);
    for (let by = y0; by <= y1; by++) for (let bx = x0; bx <= x1; bx++) for (const o of buckets[by * BW + bx]) if (o !== c && !o.dead) fn(o);
  }

  const inp = new Float64Array(NIN), hid = new Float64Array(NH);
  let tick = 0;
  const census = []; // { tick, counts: {sp: n}, total }
  const deathsByIntervention = new Map(); // creature id -> intervention event id
  let lastIntervention = null;

  function think(c) {
    const R = P.sense;
    // nearest food: best cell in a coarse window
    let fx = 0, fy = 0, best = 0.05;
    const cx = c.x | 0, cy = c.y | 0;
    for (let dy = -6; dy <= 6; dy += 2) for (let dx = -6; dx <= 6; dx += 2) {
      const x = cx + dx, y = cy + dy;
      if (x < 0 || x >= W || y < 0 || y >= H) continue;
      let f = y < g[x] ? plankton[y * W + x] : 0;
      if (y === g[x] - 1) f += algae[x] * 0.5;
      const v = f / (1 + Math.abs(dx) + Math.abs(dy));
      if (v > best) { best = v; fx = dx; fy = dy; }
    }
    let tx = 0, ty = 0, td = R * R, kx = 0, ky = 0, kd = R * R, kin = 0, prey = false, px = 0, py = 0, pd = R * R;
    let ksx = 0, ksy = 0, khx = 0, khy = 0, kn = 0, sepx = 0, sepy = 0; // kin centroid, kin heading, crowding
    const half = (R / 2) * (R / 2);
    near(c, R, (o) => {
      const dx = o.x - c.x, dy = o.y - c.y, d = dx * dx + dy * dy;
      if (d > R * R) return;
      if (o.sp === c.sp) {
        if (d < kd) { kd = d; kx = dx; ky = dy; } if (d < half) kin++;
        ksx += dx; ksy += dy; khx += o.hx; khy += o.hy; kn++;
        const close = c.r + o.r + 0.5; if (d < close * close && d > 0) { sepx -= dx / d; sepy -= dy / d; }
      } else {
        if (o.diet > 0.5 && o.r > 0.8 * c.r && d < td) { td = d; tx = dx; ty = dy; }
        if (o.r < c.r * 1.2) { prey = true; if (d < pd) { pd = d; px = dx; py = dy; } }
      }
    });
    const sc = 1 / R;
    // senses are in the creature's own frame: (ahead, side), side > 0 means a positive turn faces it
    const hx = c.hx, hy = c.hy;
    inp[0] = (fx * hx + fy * hy) / 6; inp[1] = (fy * hx - fx * hy) / 6;
    inp[2] = (tx * hx + ty * hy) * sc; inp[3] = (ty * hx - tx * hy) * sc;
    inp[4] = (kx * hx + ky * hy) * sc; inp[5] = (ky * hx - kx * hy) * sc;
    inp[6] = c.e / c.maxE; inp[7] = isWater(c.x, c.y) ? light(c.x, c.y) : 0;
    const ph = TAU * tick / P.tidePeriod + tidePhaseOff;
    inp[8] = dsin(ph); inp[9] = dsin(ph + TAU / 4); inp[10] = 1;
    inp[11] = (px * hx + py * hy) * sc; inp[12] = (py * hx - px * hy) * sc;
    const gg = c.g;
    for (let h = 0; h < NH; h++) {
      if (h >= c.hidden) { hid[h] = 0; continue; }
      let s = 0;
      for (let i = 0; i < NIN; i++) s += inp[i] * gg[W1 + h * NIN + i];
      hid[h] = dtanh(s);
    }
    for (let o = 0; o < NOUT; o++) {
      let s = gg[B2 + o];
      for (let h = 0; h < c.hidden; h++) s += hid[h] * gg[W2 + o * NH + h];
      c.out[o] = dtanh(s);
    }
    c.kin = kin;
    steer(c, fx, fy, tx, ty, px, py, kn, ksx, ksy, khx, khy, sepx, sepy);
    // behavior sampling
    const st = species.get(c.sp).stats;
    st.samples++;
    const threat = tx !== 0 || ty !== 0;
    if (threat && (c.hx * tx + c.hy * ty) < 0 && c.out[0] > 0) st.fleeing++;
    if (kin >= 2) st.schooling++;
    if (c.diet > 0.5 && c.out[0] <= 0 && prey) st.ambushing++;
    if (c.anchored) st.anchored++;
    species.get(c.sp).zones[zoneOf[clamp(cx, 0, W - 1)]]++;
  }

  // Steering (tank-4): the brain sets urges, this turns them into one desired direction (c.dx, c.dy).
  // Each urge contributes its weight (output > 0) times a unit vector; the body then turns toward the
  // sum at no more than P.turnRate a tick.
  const unit = (x, y) => { const n = Math.sqrt(x * x + y * y); return n > 1e-9 ? [x / n, y / n] : [0, 0]; };
  function steer(c, fx, fy, tx, ty, px, py, kn, ksx, ksy, khx, khy, sepx, sepy) {
    const o = c.out, w = (k) => (o[k] > 0 ? o[k] : 0);
    let dx = 0, dy = 0;
    if (fx || fy) { const [ux, uy] = unit(fx, fy); dx += w(OUT.FORAGE) * ux; dy += w(OUT.FORAGE) * uy; }
    if (tx || ty) { const [ux, uy] = unit(tx, ty), near = 1 - Math.sqrt(tx * tx + ty * ty) / P.sense; dx -= w(OUT.FLEE) * ux * (1 + 2 * near); dy -= w(OUT.FLEE) * uy * (1 + 2 * near); }
    if (px || py) { const [ux, uy] = unit(px, py); dx += w(OUT.CHASE) * ux; dy += w(OUT.CHASE) * uy; }
    if (kn) { // school: move toward kin, match their heading, keep a body's length apart
      const [cx, cy] = unit(ksx, ksy), [ax, ay] = unit(khx, khy), ws = w(OUT.SCHOOL);
      dx += ws * (0.5 * cx + ax + 1.5 * sepx); dy += ws * (0.5 * cy + ay + 1.5 * sepy);
    }
    // wander: a slow, smooth swing either side of the current heading, unique per creature
    const wa = 0.9 * dsin(tick * P.wanderRate + c.id * 1.7) + 0.4 * dsin(tick * P.wanderRate * 2.3 + c.id * 0.6);
    const ca = dcos(wa), sa = dsin(wa);
    dx += w(OUT.WANDER) * (c.hx * ca - c.hy * sa); dy += w(OUT.WANDER) * (c.hx * sa + c.hy * ca);
    c.dx = dx; c.dy = dy;
  }

  function kill(c, cause) {
    if (c.dead) return;
    c.dead = true;
    if (cause) deathsByIntervention.set(c.id, cause);
  }

  function settle(c, killed) {
    // corpse sinks to the seabed
    const x = clamp(c.x | 0, 0, W - 1);
    if (!killed) algae[x] = Math.min(P.algaeCap * 2, algae[x] + P.corpseFood * c.size);
    const sand = !rock[x];
    if (rFossil.chance(P.fossilBase * (sand ? 1 : P.rockFossil) * (0.5 + c.armor + c.size))) {
      const sp = species.get(c.sp);
      const layer = Math.floor(tick / P.layerTicks);
      const id = log.add(tick, 'fossil', { actors: [c.sp], loc: { x, y: g[x] }, causes: [sp.event], data: { layer, sand, size: c.size, armor: c.armor, seg: c.seg, app: c.app, bilateral: c.bilateral, diet: c.diet } });
      sp.fossilCount++;
      // reservoir-free sampling: keep evenly spaced samples (first 4, then replace by tick order)
      if (sp.fossils.length < 8) sp.fossils.push({ id, tick, x, layer });
      else if (sp.fossilCount % 4 === 0) sp.fossils[4 + (sp.fossilCount / 4) % 4] = { id, tick, x, layer };
    }
  }

  function step() {
    updateWater(tick);
    const gm = tick < growUntil ? growMul : 1;
    // growth
    for (let x = 0; x < W; x++) {
      const top = g[x] - 1;
      if (top >= surfY[x]) algae[x] = Math.min(P.algaeCap, algae[x] + P.algaeGrowth * gm * light(x, top) * (rock[x] ? 1 : P.sandAlgae));
      for (let y = Math.max(0, Math.ceil(surfY[x])); y < g[x]; y++) {
        const i = y * W + x;
        if (plankton[i] < P.planktonCap) plankton[i] = Math.min(P.planktonCap, plankton[i] + P.planktonGrowth * gm * light(x, y));
      }
    }
    const storm = tick < stormUntil ? 4 : 1;
    const phase = TAU * tick / P.tidePeriod + tidePhaseOff;
    if (tick % P.advectEvery === 0) {
      plankTmp.set(plankton);
      for (let y = 0; y < H; y++) {
        const v = P.currentStrength * storm * dsin(phase + (y / H) * Math.PI);
        const dir = v > 0 ? 1 : -1, f = Math.min(0.5, Math.abs(v) * 0.5);
        for (let x = 0; x < W; x++) {
          if (isolated[x] || !isWater(x, y)) continue;
          const nx = x + dir;
          if (nx < 0 || nx >= W || isolated[nx] || !isWater(nx, y)) continue;
          const m = plankton[y * W + x] * f;
          plankTmp[y * W + x] -= m; plankTmp[y * W + nx] += m;
        }
      }
      plankton.set(plankTmp);
    }

    rehash();
    const births = [];
    for (const c of creatures) {
      if (c.dead) continue;
      c.age++;
      if ((c.id + tick) % P.thinkEvery === 0) think(c);
      const o = c.out;
      const inWater = isWater(c.x, c.y);
      // anchoring
      const nearGround = (c.y + 1.2) >= g[clamp(c.x | 0, 0, W - 1)] || (c.x | 0) > 0 && c.y >= g[(c.x | 0) - 1] - 1 || (c.x | 0) < W - 1 && c.y >= g[(c.x | 0) + 1] - 1;
      c.anchored = o[5] > 0 && nearGround;
      let cost = c.meta * (c.anchored ? P.anchorDiscount : 1);
      if (!c.anchored) {
        // turn toward the steering direction, at most P.turnRate: small-angle rotation, renormalize
        const dn = Math.sqrt(c.dx * c.dx + c.dy * c.dy);
        if (dn > 1e-6) {
          const ux = c.dx / dn, uy = c.dy / dn, cross = c.hx * uy - c.hy * ux, dot = c.hx * ux + c.hy * uy;
          if (dot > 0 && Math.abs(cross) <= c.turnSin) { c.hx = ux; c.hy = uy; } // within reach this tick
          else {
            const a = cross < 0 ? -c.turn : c.turn, ca = 1 - a * a / 2, sa = a - a * a * a / 6;
            const hx = c.hx * ca - c.hy * sa, hy = c.hx * sa + c.hy * ca, n = Math.sqrt(hx * hx + hy * hy);
            c.hx = hx / n; c.hy = hy / n;
          }
        }
        const thrust = o[0] > 0 ? o[0] : 0;
        cost += P.thrustCost * thrust * c.size;
        let vx = c.hx * thrust * c.speedMul, vy = c.hy * thrust * c.speedMul;
        if (inWater) {
          const xi = c.x | 0;
          if (!isolated[xi]) vx += P.currentStrength * storm * dsin(phase + (c.y / H) * Math.PI) * P.drift / (1 + 3 * c.size);
        } else { vx = 0; vy = 0.5; } // stranded: falls
        const nx = c.x + vx, ny = c.y + vy;
        if (isWater(nx, ny) || !inWater && ny < g[clamp(nx | 0, 0, W - 1)]) { c.x = nx; c.y = ny; }
        else if (isWater(c.x, ny)) { c.y = ny; c.hx = -c.hx; } // bumped a wall: turn away from it
        else if (isWater(nx, c.y)) { c.x = nx; c.hy = -c.hy; }
      }
      if (!inWater) cost += P.strandCost * (c.anchored ? 0.2 : 1);
      // eat
      if (o[2] > 0 && inWater) {
        const xi = c.x | 0, yi = c.y | 0, i = yi * W + xi;
        const bite = P.biteSize * (0.5 + c.size);
        let got = Math.min(plankton[i], bite);
        plankton[i] -= got;
        // filter feeding: the rest of the bite comes from other water cells the body covers
        const rr = Math.round(c.r);
        for (let dy = -rr; dy <= rr && got < bite; dy++) for (let dx = -rr; dx <= rr && got < bite; dx++) {
          const x2 = xi + dx, y2 = yi + dy;
          if ((dx || dy) && dx * dx + dy * dy <= rr * rr && isWater(x2, y2)) { const j = y2 * W + x2, a = Math.min(plankton[j], bite - got); plankton[j] -= a; got += a; }
        }
        if (!c.anchored && yi >= g[xi] - 2 && got < bite) { const a = Math.min(algae[xi], bite - got); algae[xi] -= a; got += a; }
        if (got > 0) { c.e += got * (1 - c.diet) * P.grazeEff; species.get(c.sp).stats.grazing++; }
      }
      // attack
      if (o[3] > 0 && tick - c.fedTick >= P.handleTicks) { // handling time: a hunter that just ate is busy digesting
        cost += P.attackCost * (0.5 + c.size);
        const st = species.get(c.sp).stats;
        st.hunting++;
        const reach = c.r + 0.3 * c.app;
        let tgt = null, bd = Infinity;
        near(c, reach + P.rMax, (t) => {
          if (t.anchored && rock[t.x | 0]) return; // refuge: anything clinging to rock can't be reached
          if (t.sp === c.sp && genomeDist(c.g, t.g, P) < P.mateDist) return; // never eats a possible mate
          const dx = t.x - c.x, dy = t.y - c.y, d = dx * dx + dy * dy, rr = reach + t.r;
          if (d < rr * rr && d < bd) { bd = d; tgt = t; }
        });
        if (tgt) {
          st.attacks++;
          const kinHelp = tgt.hitSp === c.sp && tick - tgt.hitTick <= P.kinWindow ? P.kinBonus : 0;
          if (kinHelp) st.kinAttacks++;
          tgt.hitSp = c.sp; tgt.hitTick = tick;
          const power = c.size * (1 + 0.15 * c.app) * c.diet * (1 + kinHelp);
          // confusion effect: a target in a school is harder to pick off
          const defense = tgt.size * (1 + P.armorDef * tgt.armor) * (1 + P.confusion * Math.min(tgt.kin, 4) / 4);
          if (rLife.chance(sigmoid(P.atkK * (power - defense)))) {
            c.e += Math.max(0, tgt.e) * c.diet * P.huntEff + P.bodyFood * tgt.size * c.diet;
            kill(tgt, null); tgt.killed = true; c.fedTick = tick;
          }
        }
      }
      // mate
      if (o[4] > 0 && c.mated !== tick && c.e >= P.mateMin * c.maxE && creatures.length + births.length < P.maxPop) {
        let mate = null;
        near(c, c.r + P.rMax, (m) => {
          if (mate || m.sp !== c.sp || m.mated === tick || m.out[4] <= 0 || m.e < P.mateMin * m.maxE) return;
          const dx = m.x - c.x, dy = m.y - c.y, rr = c.r + m.r;
          if (dx * dx + dy * dy < rr * rr && genomeDist(c.g, m.g, P) < P.mateDist) mate = m;
        });
        if (mate) {
          const child = new Float64Array(GLEN);
          for (let i = 0; i < GLEN; i++) child[i] = rLife.chance(0.5) ? c.g[i] : mate.g[i];
          const kid = makeCreature(mutate(child, rLife, 1), c.sp, c.x, c.y, 0, tick);
          kid.e = Math.min(kid.maxE, P.mateGive * (c.e + mate.e));
          c.e *= 1 - P.mateGive; mate.e *= 1 - P.mateGive;
          c.mated = mate.mated = tick;
          births.push(kid);
        }
      }
      // bud
      if (c.e >= P.budAt * c.maxE && creatures.length + births.length < P.maxPop) {
        const kid = makeCreature(mutate(c.g, rLife, P.budMut), c.sp, c.x, c.y, 0, tick);
        c.e /= 2;
        kid.e = Math.min(kid.maxE, c.e);
        births.push(kid);
      }
      c.e = Math.min(c.e, c.maxE) - cost;
      if (c.e <= 0 || c.age > c.life) kill(c, null);
    }
    for (const c of creatures) if (c.dead) settle(c, c.killed);
    const had = creatures.length;
    let w = 0;
    for (const c of creatures) if (!c.dead) creatures[w++] = c;
    creatures.length = w;
    for (const b of births) creatures.push(b);

    tick++;
    // a pool that just died gets a last census, so no species is left marked alive
    if (tick % P.clusterEvery === 0 || !creatures.length && had) doCensus();
  }

  // ---- species clustering
  function doCensus() {
    const members = new Map();
    for (const c of creatures) { let m = members.get(c.sp); if (!m) members.set(c.sp, m = []); m.push(c); }
    const ids = [...species.keys()].filter((id) => species.get(id).extinct === null).sort((a, b) => +a.slice(1) - +b.slice(1));
    for (const id of ids) {
      const m = members.get(id);
      if (!m || m.length < 2 * P.minSpecies) continue;
      // seed: member farthest from m[0], then farthest from that
      let a = m[0], b = m[0], bd = -1;
      for (const c of m) { const d = genomeDist(m[0].g, c.g, P); if (d > bd) { bd = d; a = c; } }
      bd = -1;
      for (const c of m) { const d = genomeDist(a.g, c.g, P); if (d > bd) { bd = d; b = c; } }
      let ca = Float64Array.from(a.g.subarray(0, G.W)), cb = Float64Array.from(b.g.subarray(0, G.W));
      let side = new Uint8Array(m.length);
      for (let it = 0; it < 5; it++) {
        for (let i = 0; i < m.length; i++) side[i] = genomeDist(m[i].g, ca, P) <= genomeDist(m[i].g, cb, P) ? 0 : 1;
        const sa = new Float64Array(G.W), sb = new Float64Array(G.W); let na = 0, nb = 0;
        for (let i = 0; i < m.length; i++) { const t = side[i] ? sb : sa; for (let k = 0; k < G.W; k++) t[k] += m[i].g[k]; side[i] ? nb++ : na++; }
        if (!na || !nb) break;
        for (let k = 0; k < G.W; k++) { sa[k] /= na; sb[k] /= nb; }
        ca = sa; cb = sb;
      }
      let na = 0; for (const s of side) if (!s) na++;
      const nb = m.length - na;
      if (Math.min(na, nb) < P.minSpecies || genomeDist(ca, cb, P) < P.splitDist) continue;
      const small = na < nb ? 0 : 1;
      const parent = species.get(id);
      const child = newSpecies(id, tick, [parent.event]);
      for (let i = 0; i < m.length; i++) if (side[i] === small) m[i].sp = child.id;
    }
    // counts, traits, extinctions
    const counts = {};
    for (const c of creatures) counts[c.sp] = (counts[c.sp] || 0) + 1;
    for (const [id, rec] of species) {
      if (rec.extinct !== null) continue;
      rec.count = counts[id] || 0;
      if (rec.count > rec.peak) rec.peak = rec.count;
      if (rec.count === 0) {
        rec.extinct = tick;
        const causes = [rec.event];
        if (rec.lastKiller && rec.lastKillTick > tick - P.clusterEvery) causes.push(rec.lastKiller);
        log.add(tick, 'extinction', { actors: [id], causes });
      }
    }
    // trait means (for alive species)
    const sums = new Map();
    for (const c of creatures) {
      let s = sums.get(c.sp);
      if (!s) sums.set(c.sp, s = { n: 0, sym: 0, seg: 0, size: 0, armor: 0, app: 0, diet: 0, hue: 0, brain: 0 });
      if (!s.n) s.hue = c.g[G.HUE]; // hue of the oldest member: a circular mean would need atan2
      s.n++; s.sym += c.bilateral ? 1 : 0; s.seg += c.seg; s.size += c.size; s.armor += c.armor; s.app += c.app; s.diet += c.diet; s.brain += c.g[G.BRAIN];
    }
    for (const [id, s] of sums) {
      const hue = s.hue;
      species.get(id).traits = {
        symmetry: s.sym / s.n >= 0.5 ? 'bilateral' : 'radial', segments: Math.round(s.seg / s.n), size: s.size / s.n,
        armor: s.armor / s.n, appendages: Math.round(s.app / s.n), diet: s.diet / s.n, hue, brain: s.brain / s.n,
      };
    }
    census.push({ tick, counts, total: creatures.length });
    log.add(tick, 'census', { data: { counts, total: creatures.length } });
  }

  // creatures killed by interventions: remember the cause on their species for extinction causes
  function interventionKill(c, ev) { kill(c, ev); c.killed = true; const s = species.get(c.sp); s.lastKiller = ev; s.lastKillTick = tick; }

  // ---- interventions (nudge + god). Applied immediately and logged.
  function intervene(kind, args = {}) {
    const ev = log.add(tick, 'intervention', { data: { kind, ...args }, loc: args.x !== undefined ? { x: args.x, y: args.y ?? 0 } : null });
    lastIntervention = ev;
    const { x = W / 2, y = H / 2, sp } = args;
    switch (kind) {
      case 'food': for (let yy = -4; yy <= 4; yy++) for (let xx = -4; xx <= 4; xx++) { const X = (x | 0) + xx, Y = (y | 0) + yy; if (X >= 0 && X < W && Y >= 0 && Y < H && isWater(X, Y)) plankton[Y * W + X] = P.planktonCap * 3; } break;
      case 'tide': tidePhaseOff += TAU / 4; break;
      case 'rock': { const X = clamp(x | 0, 1, W - 2); for (let d = -1; d <= 1; d++) g[X + d] = Math.max(2, g[X + d] - 6 + Math.abs(d) * 2); recomputeTerrain(); break; }
      case 'warm': growMul = 1.3; growUntil = tick + P.tempTicks; break;
      case 'cool': growMul = 0.7; growUntil = tick + P.tempTicks; break;
      case 'storm': stormUntil = tick + 300; for (const c of creatures) if (zoneOf[c.x | 0] >= 2 && rGod.chance(0.3)) interventionKill(c, ev); break;
      case 'plague': for (const c of creatures) if (c.sp === sp && rGod.chance(0.5)) interventionKill(c, ev); break;
      case 'cull': for (const c of creatures) if (Math.abs(c.x - x) < 10) interventionKill(c, ev); break;
      case 'meteor': {
        for (const c of creatures) { const dx = c.x - x, dy = c.y - y; if (dx * dx + dy * dy < 144) interventionKill(c, ev); }
        const X = clamp(x | 0, 3, W - 4); for (let d = -3; d <= 3; d++) g[X + d] = Math.min(H - 2, g[X + d] + 4 - Math.abs(d)); recomputeTerrain(); break;
      }
    }
    for (const c of creatures) if (c.dead) settle(c, true);
    let w = 0; for (const c of creatures) if (!c.dead) creatures[w++] = c; creatures.length = w;
    return ev;
  }

  doCensus();
  return {
    P, seed, log, species, creatures, census, g, rock, plankton, algae, surfY, isolated, zoneOf,
    get tick() { return tick; }, get seaY() { return seaY; },
    step, intervene, isWater,
    run(n) { for (let i = 0; i < n; i++) step(); },
  };
}
