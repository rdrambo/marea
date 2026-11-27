// Field guide: a page per species, generated from runs/<seed>/roster.json. Every claim links to its tick.
import { portrait, creatureColor } from '../lib/draw.js';

const seed = Number(new URLSearchParams(location.search).get('seed') ?? 55);
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const at = (t) => `<a href="./?seed=${seed}&t=${t}">t&nbsp;${t.toLocaleString()}</a>`;
const pct = (v) => `${Math.round(v * 100)}%`;
const role = (d) => (d > 0.5 ? 'hunter' : d < 0.35 ? 'grazer' : 'omnivore');
const drawT = (t) => ({ bilateral: t.symmetry === 'bilateral', seg: t.segments, app: t.appendages, size: t.size, armor: t.armor, diet: t.diet, hue: t.hue });

$('tanklink').href = `./?seed=${seed}`;
const res = await fetch(`../runs/${seed}/roster.json`);
if (!res.ok) { $('meta').textContent = `No roster for seed ${seed} yet.`; throw new Error('no roster'); }
const roster = await res.json();
const sp = roster.species, byId = new Map(sp.map((s) => [s.id, s])), T = roster.meta.ticks;
const kids = new Map(sp.map((s) => [s.id, []]));
for (const s of sp) if (s.parent) kids.get(s.parent).push(s);

$('meta').textContent = `Seed ${seed} · ${T.toLocaleString()} ticks · ${sp.length} species, ${sp.filter((s) => s.extinct === null).length} alive at the end.`;

// ---- tree: rows in depth-first order, lines from appeared to extinct
const order = [];
const walk = (s) => { order.push(s); kids.get(s.id).sort((a, b) => a.appeared - b.appeared).forEach(walk); };
sp.filter((s) => !s.parent).forEach(walk);
const ROW = 16, PADL = 4, w = Math.max(320, $('tree').parentElement.clientWidth - 30), h = order.length * ROW + 24;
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
$('tree').setAttribute('viewBox', `0 0 ${w} ${h}`);
$('tree').style.height = `${h}px`;
$('tree').innerHTML = svg;

// ---- extinction log
const ext = sp.filter((s) => s.extinct !== null).sort((a, b) => a.extinct - b.extinct);
$('ext').innerHTML = `<tr><th>When</th><th>Species</th><th>Was</th></tr>` + ext.map((s) =>
  `<tr><td>${at(s.extinct)}</td><td><a href="#${s.id}">${esc(s.name)}</a></td><td>${role(s.traits.diet)}, peak ${s.peakPop}</td></tr>`).join('');

// ---- species pages
const BEH = [['grazing', 'Grazing'], ['hunting', 'Attacking'], ['fleeing', 'Fleeing'], ['schooling', 'Schooling'], ['ambushing', 'Ambushing'], ['anchored', 'Anchored'], ['kinHunting', 'Hunts with kin']];
$('list').innerHTML = order.map((s) => {
  const t = s.traits, anc = [];
  for (let p = s.parent && byId.get(s.parent); p; p = p.parent && byId.get(p.parent)) anc.push(p);
  const desc = kids.get(s.id);
  return `<section class="card sp" id="${s.id}">
    <header><canvas width="192" height="128" data-id="${s.id}"></canvas><div>
      <h2>${esc(s.name)}</h2>
      <div class="muted">${role(t.diet)} · ${s.extinct === null ? 'alive at the end' : `<span class="gone">extinct</span> ${at(s.extinct)}`}</div>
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
document.querySelectorAll('canvas[data-id]').forEach((c) => portrait(c, drawT(byId.get(c.dataset.id).traits)));
if (location.hash) document.querySelector(location.hash)?.scrollIntoView();
