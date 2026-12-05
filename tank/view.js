// Tank viewer: watch, pause, scrub, inspect, nudge. URL: ?seed=11&t=12000
import { createTank, G } from './sim.js';
import { drawCreature, portrait } from '../lib/draw.js';
import { makeWater } from './water.js';
import { buildRoster } from './roster.js';
import { renderGuide } from './guide.js';
import { createMotion } from './motion.js';

const qs = new URLSearchParams(location.search);
const seed = Number(qs.get('seed') ?? 55);
const $ = (id) => document.getElementById(id);
const cv = $('cv'), ctx = cv.getContext('2d'), glc = $('gl');

let tank, water, playing = false, speed = 1, zoom = 0, selected = null, armed = null, maxTick = 0, busy = false;
const SPEEDS = [1, 4, 16, 64];
const motion = createMotion(); // visual-only smoothing and gaits; never touches the sim
let lastFrame = 0;
const log = []; // interventions as {tick, kind, args}, replayed on rebuild

function fresh() { tank = createTank(seed); }

// shortcut: scrubbing back replays from tick 0 (deterministic); add in-memory snapshots if this gets slow
async function goTo(target) {
  if (target < tank.tick) fresh();
  busy = true;
  $('busy').hidden = false;
  let pending = log.filter((l) => l.tick >= tank.tick).sort((a, b) => a.tick - b.tick);
  while (tank.tick < target && tank.creatures.length) {
    const stop = Math.min(target, tank.tick + 400);
    while (tank.tick < stop && tank.creatures.length) {
      while (pending.length && pending[0].tick === tank.tick) { const l = pending.shift(); tank.intervene(l.kind, l.args); }
      tank.step();
    }
    $('busy').textContent = `Replaying… t ${tank.tick.toLocaleString()} / ${target.toLocaleString()}`;
    await new Promise((r) => setTimeout(r, 0));
  }
  busy = false;
  $('busy').hidden = true;
  maxTick = Math.max(maxTick, tank.tick);
  if (selected && !tank.creatures.includes(selected)) selected = null;
  dirty = true; ui();
  if (guideOpen) showGuide();
}

// ---- field guide: built live from this tank, so it only knows the past, interventions included
let guideOpen = false, guideAt = 0;
function showGuide() {
  guideAt = performance.now();
  renderGuide($('guideBody'), buildRoster(tank), (t) => `<a href="#" data-t="${t}">t&nbsp;${t.toLocaleString()}</a>`);
}
function openGuide(open) {
  guideOpen = open; $('guidePanel').hidden = !open; $('guide').textContent = open ? 'Hide guide' : 'Field guide';
  if (open) showGuide();
}
$('guide').addEventListener('click', () => { openGuide(!guideOpen); if (guideOpen) $('guidePanel').scrollIntoView({ behavior: 'smooth' }); });
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[data-t], a[data-sp]');
  if (!a) return;
  e.preventDefault();
  if (a.dataset.t) { playing = false; scrollTo({ top: 0, behavior: 'smooth' }); goTo(Number(a.dataset.t)); return; }
  if (!guideOpen) openGuide(true);
  document.getElementById(a.dataset.sp)?.scrollIntoView({ behavior: 'smooth' });
});

// ---- camera: vh tank rows fill the stage height (zoom levels), drag to pan
const ZOOMS = [80, 48, 28];
let x0 = 0, y0 = 0, vw = 160, vh = 80, scale = 1, dpr = 1, dirty = true;
function clamp() { const { W, H } = tank.P; x0 = Math.max(0, Math.min(W - vw, x0)); y0 = Math.max(0, Math.min(H - vh, y0)); }
function size() {
  const st = $('stage'), { W } = tank.P;
  dpr = Math.min(2, devicePixelRatio || 1);
  for (const c of [glc, cv]) { c.width = Math.round(st.clientWidth * dpr); c.height = Math.round(st.clientHeight * dpr); }
  const cx = x0 + vw / 2, cy = y0 + vh / 2;
  vh = ZOOMS[zoom];
  scale = Math.max(cv.height / vh, cv.width / W); // never show past the tank's ends
  vh = cv.height / scale; vw = cv.width / scale;
  x0 = cx - vw / 2; y0 = cy - vh / 2; clamp();
}
addEventListener('resize', () => { size(); });

// ---- rendering: shader water and ground, creatures drawn on top every frame so they keep moving
let grid = new Map();
const cell = (x, y) => (Math.floor(x / 5) << 8) | Math.floor(y / 5);
function crowd(c) { // neighbours within 5 cells thin the tentacles
  let n = 0;
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const o of grid.get(cell(c.x + dx * 5, c.y + dy * 5)) ?? []) if (o !== c && (o.x - c.x) ** 2 + (o.y - c.y) ** 2 < 25) n++;
  return Math.min(1, n / 4);
}
function render(now = performance.now()) {
  const time = now / 1000;
  motion.update(tank.creatures, lastFrame ? time - lastFrame : 0, time, tank.tick, playing && !busy ? speed * 30 : 0);
  lastFrame = time;
  if (dirty && water) { water.upload(tank); dirty = false; }
  if (water) water.draw(x0, vw, y0, vh, time);
  ctx.clearRect(0, 0, cv.width, cv.height);
  if (!water) { ctx.fillStyle = '#020814'; ctx.fillRect(0, 0, cv.width, cv.height); }
  grid = new Map(); for (const c of tank.creatures) { const k = cell(c.x, c.y); (grid.get(k) ?? grid.set(k, []).get(k)).push(c); }
  for (const c of tank.creatures) {
    const p = motion.pose(c, time);
    const px = (p.x - x0) * scale, py = (p.y - y0) * scale, r = Math.max(3, c.r * scale * 1.1);
    if (px < -r * 5 || px > cv.width + r * 5 || py < -r * 5 || py > cv.height + r * 5) continue;
    const t = { bilateral: c.bilateral, seg: c.seg, app: c.app, size: c.size, armor: c.armor, diet: c.diet, hue: c.g[G.HUE] };
    drawCreature(ctx, t, px, py, r, Math.cos(p.ang), Math.sin(p.ang), time, c.id * 0.7, crowd(c), p.stretch);
  }
  if (selected) {
    ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = '#ffd27a'; ctx.lineWidth = 2 * dpr;
    const sp = motion.pose(selected, time);
    ctx.beginPath(); ctx.arc((sp.x - x0) * scale, (sp.y - y0) * scale, selected.r * scale * 1.1 + 14 * dpr, 0, Math.PI * 2); ctx.stroke();
  }
}

// ---- panels
function speciesTraits(sp) { return sp.traits && { bilateral: sp.traits.symmetry === 'bilateral', seg: sp.traits.segments, app: sp.traits.appendages, size: sp.traits.size, armor: sp.traits.armor, diet: sp.traits.diet, hue: sp.traits.hue }; }
function lineage(id) { const out = []; let s = tank.species.get(id); while (s) { out.push(s); s = s.parent && tank.species.get(s.parent); } return out; }
const pct = (v) => `${Math.round(v * 100)}%`;
const role = (diet) => (diet > 0.5 ? 'hunter' : diet < 0.35 ? 'grazer' : 'omnivore');

function ui() {
  $('clock').textContent = `t ${tank.tick.toLocaleString()}`;
  $('play').textContent = playing ? 'Pause' : 'Play';
  $('scrub').max = maxTick; $('scrub').value = tank.tick;
  const alive = [...tank.species.values()].filter((s) => s.extinct === null && s.count > 0).sort((a, b) => b.count - a.count);
  $('spcount').textContent = `(${alive.length}, ${tank.creatures.length} creatures)`;
  const ul = $('species');
  ul.replaceChildren(...alive.map((s) => {
    const li = document.createElement('li');
    const c = document.createElement('canvas'); c.width = 80; c.height = 56;
    const t = speciesTraits(s); if (t) portrait(c, t);
    const a = document.createElement('a'); a.href = `#${s.id}`; a.dataset.sp = s.id; a.textContent = s.name;
    const n = document.createElement('span'); n.className = 'n'; n.textContent = `${s.count} · ${t ? role(t.diet) : ''}`;
    li.append(c, a, n);
    return li;
  }));
  inspect();
}

function inspect() {
  const el = $('inspect');
  if (!selected) { el.hidden = true; return; }
  const c = selected, sp = tank.species.get(c.sp);
  el.hidden = false;
  el.innerHTML = `<h2>${sp.name} <span class="muted">#${c.id}</span></h2>
    <dl class="kv">
      <dt>Body</dt><dd>${c.bilateral ? 'bilateral' : 'radial'}, ${c.seg} segments, ${c.app} appendages</dd>
      <dt>Size</dt><dd>${pct(c.size)} · armor ${pct(c.armor)}</dd>
      <dt>Diet</dt><dd>${role(c.diet)} (${pct(c.diet)} hunter)</dd>
      <dt>Brain</dt><dd>${c.hidden} neurons</dd>
      <dt>Energy</dt><dd>${Math.round(c.e)} / ${Math.round(c.maxE)}</dd>
      <dt>Age</dt><dd>${c.age} / ${Math.round(c.life)} ticks</dd>
    </dl>
    <div class="lineage">Lineage: ${lineage(c.sp).map((s) => `<a href="#${s.id}" data-sp="${s.id}">${s.name}</a>`).join(' ← ')}</div>`;
}

// ---- input: drag pans, a tap inspects (or places an armed nudge)
let drag = null;
cv.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, x0, y0, moved: false }; cv.setPointerCapture(e.pointerId); });
cv.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (Math.abs(dx) + Math.abs(dy) > 6) drag.moved = true;
  if (drag.moved) { x0 = drag.x0 - dx * dpr / scale; y0 = drag.y0 - dy * dpr / scale; clamp(); }
});
cv.addEventListener('pointerup', (e) => { const d = drag; drag = null; if (d && !d.moved) tap(e); });
function tap(e) {
  const rect = cv.getBoundingClientRect();
  const x = x0 + (e.clientX - rect.left) * dpr / scale, y = y0 + (e.clientY - rect.top) * dpr / scale;
  if (armed) {
    record(armed, { x: Math.round(x), y: Math.round(y) });
    armed = null; document.querySelectorAll('button.armed').forEach((b) => b.classList.remove('armed'));
    $('hint').textContent = 'Tap a creature to inspect it. Drag to look around.';
    return;
  }
  let best = null, bd = 9;
  for (const c of tank.creatures) { const d = (c.x - x) ** 2 + (c.y - y) ** 2; if (d < bd) { bd = d; best = c; } }
  selected = best; inspect();
}

function record(kind, args) {
  // intervening in the past discards the future after this point
  for (let i = log.length - 1; i >= 0; i--) if (log[i].tick > tank.tick) log.splice(i, 1);
  maxTick = tank.tick;
  log.push({ tick: tank.tick, kind, args });
  tank.intervene(kind, args);
  dirty = true; ui();
}

document.querySelectorAll('#nudges button, #gods button').forEach((b) => b.addEventListener('click', () => {
  const k = b.dataset.k;
  if (b.dataset.sp) { if (!selected) { $('hint').textContent = 'Select a creature first - plague hits its species.'; return; } record(k, { sp: selected.sp }); return; }
  if (b.dataset.tap) { armed = k; b.classList.add('armed'); $('hint').textContent = `Tap the tank to place: ${b.textContent.toLowerCase()}.`; return; }
  record(k, {});
}));
$('godmode').addEventListener('change', (e) => { $('gods').hidden = !e.target.checked; });
$('play').addEventListener('click', () => { playing = !playing; ui(); });
$('speed').addEventListener('click', () => { speed = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]; $('speed').textContent = `${speed}x`; });
$('zoom').addEventListener('click', () => { zoom = (zoom + 1) % ZOOMS.length; $('zoom').textContent = `Zoom ${zoom + 1}x`; size(); });
$('panelBtn').addEventListener('click', () => { document.body.classList.toggle('nopanel'); size(); });
$('scrub').addEventListener('change', (e) => { playing = false; goTo(Number(e.target.value)); });

let last = 0;
function frame(now) {
  if (playing && !busy && tank.creatures.length && now - last > 1000 / 30) {
    last = now;
    for (let i = 0; i < speed; i++) tank.step();
    maxTick = Math.max(maxTick, tank.tick); dirty = true;
    if (tank.tick % 10 < speed) ui(); else $('clock').textContent = `t ${tank.tick.toLocaleString()}`;
    if (guideOpen && now - guideAt > 3000) showGuide();
  }
  render(now);
  requestAnimationFrame(frame);
}

fresh();
water = makeWater(glc, tank.P.W, tank.P.H);
x0 = tank.P.W * 0.55 - vw / 2; // start over the shelf, where the pools are
size(); ui();
const t0 = Number(qs.get('t') || 0);
if (t0) goTo(t0);
requestAnimationFrame(frame);
