// Tank viewer: watch, pause, scrub, inspect, nudge. URL: ?seed=11&t=12000
import { createTank, G } from './sim.js';
import { drawCreature, portrait } from '../lib/draw.js';
import { buildRoster } from './roster.js';
import { renderGuide } from './guide.js';

const qs = new URLSearchParams(location.search);
const seed = Number(qs.get('seed') ?? 55);
const $ = (id) => document.getElementById(id);
const cv = $('cv'), ctx = cv.getContext('2d');

let tank, playing = false, speed = 1, zoom = 1, selected = null, armed = null, maxTick = 0, busy = false;
const SPEEDS = [1, 4, 16, 64];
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
  render(); ui();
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

// ---- layout
function size() {
  const w = Math.min(document.querySelector('main').clientWidth - 2, 960) * zoom;
  const dpr = devicePixelRatio || 1;
  cv.style.width = `${w}px`; cv.style.height = `${w / 2}px`;
  cv.width = Math.round(w * dpr); cv.height = Math.round(w / 2 * dpr);
}
addEventListener('resize', () => { size(); render(); });

// ---- rendering
const off = document.createElement('canvas');
function render() {
  const { W, H } = tank.P, s = cv.width / W;
  off.width = W; off.height = H;
  const octx = off.getContext('2d'), img = octx.createImageData(W, H), d = img.data;
  for (let x = 0; x < W; x++) {
    for (let y = 0; y < H; y++) {
      const i = (y * W + x) * 4;
      let r, g, b;
      if (y >= tank.g[x]) {
        const deep = Math.min(1, (y - tank.g[x]) / 20), k = 1 - deep * 0.55;
        [r, g, b] = tank.rock[x] ? [92 * k, 90 * k, 96 * k] : [128 * k, 112 * k, 84 * k];
        if (y === tank.g[x] && tank.algae[x] > 0.5) { const a = Math.min(1, tank.algae[x] / 10); r = r * (1 - a) + 50 * a; g = g * (1 - a) + 150 * a; b = b * (1 - a) + 60 * a; }
      } else if (y >= tank.surfY[x]) {
        const dep = (y - tank.surfY[x]) / H, p = Math.min(1, tank.plankton[y * W + x] / 3);
        r = 14 + 20 * (1 - dep) + p * 20; g = 60 + 90 * (1 - dep) + p * 40; b = 90 + 100 * (1 - dep) - p * 30;
        if (tank.isolated[x]) { r += 10; g += 10; }
      } else { r = 18 + y; g = 26 + y; b = 40 + y * 1.5; }
      d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255;
    }
  }
  octx.putImageData(img, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(off, 0, 0, cv.width, cv.height);
  for (const c of tank.creatures) {
    const t = { bilateral: c.bilateral, seg: c.seg, app: c.app, size: c.size, armor: c.armor, diet: c.diet, hue: c.g[G.HUE] };
    drawCreature(ctx, t, c.x * s, c.y * s, Math.max(1.5, c.r * s * 0.9), c.hx, c.hy);
  }
  if (selected) {
    ctx.strokeStyle = '#ffd27a'; ctx.lineWidth = 2 * (devicePixelRatio || 1);
    ctx.beginPath(); ctx.arc(selected.x * s, selected.y * s, selected.r * s + 6, 0, Math.PI * 2); ctx.stroke();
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

// ---- input
cv.addEventListener('click', (e) => {
  const rect = cv.getBoundingClientRect();
  const x = (e.clientX - rect.left) / rect.width * tank.P.W, y = (e.clientY - rect.top) / rect.height * tank.P.H;
  if (armed) {
    record(armed, { x: Math.round(x), y: Math.round(y) });
    armed = null; document.querySelectorAll('button.armed').forEach((b) => b.classList.remove('armed'));
    $('hint').textContent = 'Tap a creature to inspect it.';
    return;
  }
  let best = null, bd = 9;
  for (const c of tank.creatures) { const d = (c.x - x) ** 2 + (c.y - y) ** 2; if (d < bd) { bd = d; best = c; } }
  selected = best; render(); inspect();
});

function record(kind, args) {
  // intervening in the past discards the future after this point
  for (let i = log.length - 1; i >= 0; i--) if (log[i].tick > tank.tick) log.splice(i, 1);
  maxTick = tank.tick;
  log.push({ tick: tank.tick, kind, args });
  tank.intervene(kind, args);
  render(); ui();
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
$('zoom').addEventListener('click', () => {
  zoom = zoom === 1 ? 2 : zoom === 2 ? 4 : 1; $('zoom').textContent = `Zoom ${zoom}x`; size(); render();
  if (zoom > 1) $('stage').scrollLeft = $('stage').scrollWidth * 0.55; // the shelf is where the pools are
});
$('scrub').addEventListener('change', (e) => { playing = false; goTo(Number(e.target.value)); });

let last = 0;
function frame(now) {
  if (playing && !busy && tank.creatures.length && now - last > 1000 / 30) {
    last = now;
    for (let i = 0; i < speed; i++) tank.step();
    maxTick = Math.max(maxTick, tank.tick);
    render();
    if (tank.tick % 10 < speed) ui(); else $('clock').textContent = `t ${tank.tick.toLocaleString()}`;
    if (guideOpen && now - guideAt > 3000) showGuide();
  }
  requestAnimationFrame(frame);
}

fresh(); size(); render(); ui();
const t0 = Number(qs.get('t') || 0);
if (t0) goTo(t0);
requestAnimationFrame(frame);
