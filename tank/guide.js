// Field guide renderer: a page per species, from a roster. The tank passes a roster built live from
// the running sim, so the guide only knows what has happened - including your interventions.
import { portrait, creatureColor } from '../lib/draw.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const pct = (v) => `${Math.round(v * 100)}%`;
const role = (d) => (d > 0.5 ? 'hunter' : d < 0.35 ? 'grazer' : 'omnivore');
const drawT = (t) => ({ bilateral: t.symmetry === 'bilateral', seg: t.segments, app: t.appendages, size: t.size, armor: t.armor, diet: t.diet, hue: t.hue });

// root: element to fill. at(tick) returns the link html for a moment in the tank.
export function renderGuide(root, roster, at) {
const sp = roster.species, byId = new Map(sp.map((s) => [s.id, s])), T = Math.max(1, roster.meta.ticks);
const kids = new Map(sp.map((s) => [s.id, []]));
for (const s of sp) if (s.parent) kids.get(s.parent).push(s);
root.innerHTML = `<p class="muted">Seed ${roster.meta.seed} · t ${roster.meta.ticks.toLocaleString()} · ${sp.length} species so far, ${sp.filter((s) => s.extinct === null).length} alive.</p>
  <section class="card"><h2>Tree of life</h2><p class="hint">Each line is a species, left to right through time. Tap one to jump to it.</p><svg class="tree"></svg></section>
  <section class="card"><h2>Extinctions</h2><table class="ext"></table></section>
  <div class="splist-pages"></div>`;
const q = (sel) => root.querySelector(sel);

// ---- tree: rows in depth-first order, lines from appeared to extinct
const order = [];
const walk = (s) => { order.push(s); kids.get(s.id).sort((a, b) => a.appeared - b.appeared).forEach(walk); };
sp.filter((s) => !s.parent).forEach(walk);
const ROW = 16, PADL = 4, w = Math.max(300, q('.tree').parentElement.clientWidth - 30), h = order.length * ROW + 24;
const xOf = (t) => PADL + (t / T) * (w - PADL - 8);
const row = new Map(order.map((s, i) => [s.id, i]));
let svg = `<line x1="${PADL}" x2="${w - 8}" y1="${h - 14}" y2="${h - 14}" stroke="#1f3446"/>`;
for (const k of [0, 0.25, 0.5, 0.75, 1]) svg += `<text x="${Math.min(xOf(k * T), w - 40)}" y="${h - 2}">t ${Math.round(k * T / 1000)}k</text>`;
for (const s of order) {
  const y = row.get(s.id) * ROW + 8, x0 = xOf(s.appeared), x1 = xOf(s.extinct ?? T), col = creatureColor(drawT(s.traits));
  if (s.parent) svg += `<path d="M${x0} ${row.get(s.parent) * ROW + 8} V${y}" stroke="#2c4a60" fill="none"/>`;
  svg += `<a href="#${s.id}"><line x1="${x0}" x2="${Math.max(x1, x0 + 2)}" y1="${y}" y2="${y}" stroke="${col}" stroke-width="${s.traits.diet > 0.5 ? 5 : 3}" stroke-linecap="round"><title>${esc(s.name)}</title></line>`;
  if (s.extinct === null) svg += `<circle cx="${x1}" cy="${y}" r="3.5" fill="${col}"/>`;
  svg += `</a>`;
}
q('.tree').setAttribute('viewBox', `0 0 ${w} ${h}`);
q('.tree').style.height = `${h}px`;
q('.tree').innerHTML = svg;

// ---- extinction log
const ext = sp.filter((s) => s.extinct !== null).sort((a, b) => a.extinct - b.extinct);
q('.ext').innerHTML = `<tr><th>When</th><th>Species</th><th>Was</th></tr>` + ext.map((s) =>
  `<tr><td>${at(s.extinct)}</td><td><a href="#${s.id}">${esc(s.name)}</a></td><td>${role(s.traits.diet)}, peak ${s.peakPop}</td></tr>`).join('');

// ---- species pages
const BEH = [['grazing', 'Grazing'], ['hunting', 'Attacking'], ['fleeing', 'Fleeing'], ['schooling', 'Schooling'], ['ambushing', 'Ambushing'], ['anchored', 'Anchored'], ['kinHunting', 'Hunts with kin']];
q('.splist-pages').innerHTML = order.map((s) => {
  const t = s.traits, anc = [];
  for (let p = s.parent && byId.get(s.parent); p; p = p.parent && byId.get(p.parent)) anc.push(p);
  const desc = kids.get(s.id);
  return `<section class="card sp" id="${s.id}">
    <header><canvas width="192" height="128" data-id="${s.id}"></canvas><div>
      <h2>${esc(s.name)}</h2>
      <div class="muted">${role(t.diet)} · ${s.extinct === null ? 'alive' : `<span class="gone">extinct</span> ${at(s.extinct)}`}</div>
    </div></header>
    <dl class="kv">
      <dt>Body</dt><dd>${t.symmetry}, ${t.segments} segment${t.segments > 1 ? 's' : ''}, ${t.appendages} appendage${t.appendages === 1 ? '' : 's'}</dd>
      <dt>Size</dt><dd>${pct(t.size)} · armor ${pct(t.armor)} · brain ${pct(t.brain)}</dd>
      <dt>Appeared</dt><dd>${at(s.appeared)}${s.parent ? '' : ' (founders)'}</dd>
      <dt>Peak</dt><dd>${s.peakPop} at once</dd>
      <dt>Range</dt><dd>${s.range.join(', ') || '-'}</dd>
      <dt>Fossils</dt><dd>${s.fossilCount ? `${s.fossilCount}: ${[...s.fossils].sort((a, b) => a.tick - b.tick).map((f) => at(f.tick)).join(', ')}` : 'none found'}</dd>
    </dl>
    <div class="bars">${BEH.map(([k, l]) => `<span>${l}</span><i style="width:${Math.max(1, s.behaviors[k] * 100)}%"></i><span>${pct(s.behaviors[k])}</span>`).join('')}</div>
    <div class="lineage">Ancestors: ${anc.length ? anc.map((a) => `<a href="#${a.id}">${esc(a.name)}</a>`).join(' ← ') : 'none - the founders'}</div>
    <div class="lineage">Descendants: ${desc.length ? desc.map((d) => `<a href="#${d.id}">${esc(d.name)}</a>`).join(', ') : 'none'}</div>
  </section>`;
}).join('');
root.querySelectorAll('canvas[data-id]').forEach((c) => portrait(c, drawT(byId.get(c.dataset.id).traits)));
if (!ext.length) q('.ext').innerHTML = '<tr><td class="muted">None yet.</td></tr>';
}
