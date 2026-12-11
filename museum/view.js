// Museum viewer. The exhibits come from museum.json (the curator saw only finds.json). The reveal
// switch is the only part that opens the key and the real logs, and it never changes an exhibit.
import { drawCreature } from '../lib/draw.js';
import { createWorld } from '../world/sim.js';
import { parseJSONL } from '../lib/events.js';

const q = new URLSearchParams(location.search);
const rs = q.get('seed') ?? '7', ws = Number(q.get('w') ?? 2);
const $ = (id) => document.getElementById(id);
const base = `../runs/${rs}/museum/w${ws}`;
const get = async (p, json = true) => { const r = await fetch(p); if (!r.ok) throw new Error(p); return json ? r.json() : r.text(); };

let museum, finds, key, events, roster;
try {
  [museum, finds, key, events, roster] = await Promise.all([get(`${base}/museum.json`), get(`${base}/finds.json`), get(`${base}/key.json`),
    get(`${base}/world-events.jsonl`, false).then(parseJSONL), get(`../runs/${rs}/roster.json`)]);
} catch {
  $('intro').textContent = `No museum built for roster ${rs}, world ${ws}. Run: node tools/museum-build.mjs ${rs} ${ws}`;
  throw new Error('no museum');
}
// Claude's showcase prose, if any: used only where a plaque cites exactly its exhibit's finds
const prose = await fetch(`${base}/prose.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
const plaque = (x) => { const p = prose?.plaques[x.id]; return p && p.finds.length === x.finds.length && p.finds.every((f) => x.finds.includes(f)) ? p.text : null; };
const map = createWorld(roster, ws).map; // today's geography: the survey can see the land, not its past
const findById = new Map([...finds.finds, ...finds.survey].map((f) => [f.id, f]));
const evById = new Map(events.map((e) => [e.id, e]));
const spById = new Map(roster.species.map((s) => [s.id, s]));
const fossilTick = new Map(roster.species.flatMap((s) => s.fossils.map((f) => [f.id, f.tick])));
$('where').textContent = `roster ${rs} · world ${ws}`;

// ---- drawing
const TEETH = { blades: 0.85, grinders: 0.15, mixed: 0.45 };
const toT = (b, hue) => ({ bilateral: b.symmetry === 'bilateral', seg: b.segments, app: b.limbs, size: Math.min(1.2, b.size), armor: b.armor ?? 0.4,
  diet: b.teeth ? TEETH[b.teeth] : 0.5, hue });
const off = document.createElement('canvas');
function creature(ctx, b, x, y, r, look) {
  if (look === 'fossil') { // stone: draw the glow form off-screen, then press it into the rock as bone
    off.width = r * 6; off.height = r * 6;
    const o = off.getContext('2d'); o.clearRect(0, 0, off.width, off.height);
    drawCreature(o, toT(b, 0.1), r * 3, r * 3, r, 1, 0, 1.5, 3);
    ctx.save(); ctx.filter = 'grayscale(1) sepia(0.5) brightness(1.1) contrast(1.3)'; ctx.globalAlpha = 0.85;
    ctx.drawImage(off, x - r * 3, y - r * 3); ctx.restore();
  } else {
    ctx.save(); drawCreature(ctx, toT(b, look === 'myth' ? 0.09 : look === 'people' ? 0.58 : 0.45), x, y, r, 1, 0, performance.now() / 1000, x); ctx.restore();
  }
}
const STONE = '#b9ab92', METAL = '#d7b26a', BONE = '#e8e0cc', WOOD = '#8a6a48';
const MAT = { stone: STONE, metal: METAL, bone: BONE, wood: WOOD };
function glyph(ctx, f, x, y, s) {
  const c = MAT[f.material] || STONE;
  ctx.save(); ctx.translate(x, y); ctx.strokeStyle = c; ctx.fillStyle = c; ctx.lineWidth = 1.5; ctx.lineCap = 'round';
  ctx.shadowColor = c; ctx.shadowBlur = 8;
  const A = f.artifact;
  if (A === 'treaty tablet' || A === 'law stone') {
    ctx.globalAlpha = 0.25; ctx.beginPath(); ctx.roundRect(-s * 0.4, -s * 0.5, s * 0.8, s, s * 0.12); ctx.fill(); ctx.globalAlpha = 1; ctx.stroke();
    for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.moveTo(-s * 0.28, -s * 0.32 + i * s * 0.16); ctx.lineTo(s * (0.1 + 0.18 * ((i * 7) % 3) / 2), -s * 0.32 + i * s * 0.16); ctx.stroke(); }
  } else if (A === 'grain ledger') {
    ctx.strokeRect(-s * 0.45, -s * 0.3, s * 0.9, s * 0.6);
    for (let i = 0; i < 9; i++) { ctx.beginPath(); ctx.moveTo(-s * 0.35 + i * s * 0.085, -s * 0.18); ctx.lineTo(-s * 0.35 + i * s * 0.085, s * (0.18 - (i > 5 ? 0.2 : 0))); ctx.stroke(); }
  } else if (A === 'weapons cache') {
    for (const a of [-0.6, 0.6]) { ctx.save(); ctx.rotate(a); ctx.beginPath(); ctx.moveTo(0, -s * 0.5); ctx.lineTo(s * 0.06, -s * 0.3); ctx.lineTo(s * 0.04, s * 0.35); ctx.lineTo(-s * 0.04, s * 0.35); ctx.lineTo(-s * 0.06, -s * 0.3); ctx.closePath(); ctx.stroke(); ctx.restore(); }
  } else if (/seal|cornerstone/.test(A)) {
    ctx.beginPath(); ctx.arc(0, 0, s * 0.38, 0, 7); ctx.stroke(); ctx.beginPath(); ctx.arc(0, 0, s * 0.26, 0, 7); ctx.stroke();
    for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; ctx.beginPath(); ctx.moveTo(Math.cos(a) * s * 0.08, Math.sin(a) * s * 0.08); ctx.lineTo(Math.cos(a) * s * 0.2, Math.sin(a) * s * 0.2); ctx.stroke(); }
  } else if (A === 'burned layer') {
    for (let i = 0; i < 4; i++) { ctx.fillStyle = i === 2 ? '#2a1a14' : c; ctx.globalAlpha = i === 2 ? 1 : 0.35; ctx.fillRect(-s * 0.5, -s * 0.4 + i * s * 0.2, s, s * 0.18); }
    ctx.globalAlpha = 1; ctx.fillStyle = '#ef7d6a'; for (let i = 0; i < 7; i++) ctx.fillRect(-s * 0.45 + i * s * 0.14, s * 0.02, 2, 2);
  } else if (A === 'mass grave' || A === 'penned animal bones') {
    for (let i = 0; i < 5; i++) { ctx.save(); ctx.rotate(i * 0.7 - 1.2); ctx.beginPath(); ctx.moveTo(-s * 0.3, 0); ctx.lineTo(s * 0.3, 0); ctx.stroke();
      for (const e of [-0.3, 0.3]) { ctx.beginPath(); ctx.arc(s * e, -2, 2.5, 0, 7); ctx.arc(s * e, 2, 2.5, 0, 7); ctx.fill(); } ctx.restore(); }
  } else if (A === 'grave goods far from home') {
    ctx.beginPath(); ctx.moveTo(-s * 0.15, -s * 0.4); ctx.lineTo(s * 0.15, -s * 0.4); ctx.quadraticCurveTo(s * 0.45, 0, s * 0.18, s * 0.4); ctx.lineTo(-s * 0.18, s * 0.4); ctx.quadraticCurveTo(-s * 0.45, 0, -s * 0.15, -s * 0.4); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-s * 0.3, 0); ctx.lineTo(s * 0.3, 0); ctx.stroke();
  } else { ctx.beginPath(); ctx.arc(0, 0, s * 0.3, 0, 7); ctx.stroke(); }
  ctx.restore();
}
const isCreatureFind = (f) => f.content?.bones || f.content?.beast || f.content?.animal || f.content?.body || f.animal || f.body;
const bodyOf = (f) => f.content?.bones || f.content?.beast || f.content?.animal || f.content?.body || f.animal || f.body;
const lookOf = (f) => (f.content?.beast ? 'myth' : f.artifact === 'fossil' ? 'fossil' : f.people || f.content?.body ? 'people' : f.artifact ? 'fossil' : 'alive');

function drawCase(cv, x) {
  const dpr = devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
  cv.width = w * dpr; cv.height = h * dpr;
  const ctx = cv.getContext('2d'); ctx.scale(dpr, dpr);
  const fs = x.finds.map((id) => findById.get(id)).filter(Boolean);
  if (x.map) return drawMap(ctx, w, h, fs);
  if (x.tree) return drawTree(ctx, w, h, x.tree);
  const origin = fs.find((f) => f.content?.ancestors);
  if (origin) { // an origin frieze: the ancestors in a row, carved in gold
    const a = origin.content.ancestors, n = a.length, r = Math.min(h * 0.14, w / n * 0.32);
    a.forEach((b, i) => creature(ctx, b, w * (i + 0.5) / n, h * 0.5 + (i % 2 ? r * 0.6 : -r * 0.6), r, 'myth'));
    return;
  }
  const bodies = x.people ? [] : fs.filter(isCreatureFind);
  const picks = []; const seenLook = new Set();
  for (const f of bodies) { const k = lookOf(f) + JSON.stringify(bodyOf(f)); if (!seenLook.has(k)) { seenLook.add(k); picks.push(f); } }
  if (picks.length) {
    const show = picks.slice(0, 3), n = show.length;
    show.forEach((f, i) => {
      const b = bodyOf(f), scale = Math.min(1.6, 0.6 + (b.size ?? 0.5) * 0.4);
      // long chains run wide: shrink so the whole body stays inside its slot
      const r = Math.min(h * 0.2 * scale, w / n * 0.17 / Math.max(1, (b.segments ?? 1) * 0.45));
      creature(ctx, b, w * (i + 0.5) / n + r * 0.6, h * 0.5, r, lookOf(f));
    });
    if (bodies.length < fs.length) fs.filter((f) => !isCreatureFind(f)).slice(0, 3).forEach((f, i) => glyph(ctx, f, 24 + i * 34, h - 24, 26));
    return;
  }
  const show = fs.slice(0, 6), n = show.length, s = Math.min(90, w / (n + 1));
  show.forEach((f, i) => glyph(ctx, f, w * (i + 0.5) / n, h / 2, s));
}

const TCOL = ['#06121c', '#2a3a3a', '#1c3328', '#12291f', '#2c2b26', '#3a3a40'];
function drawMap(ctx, w, h, fs) {
  const { W, H, terrain, river } = map, S = Math.min(w / W, h / H), ox = (w - W * S) / 2, oy = (h - H * S) / 2;
  for (let i = 0; i < W * H; i++) { const x = i % W, y = (i / W) | 0; ctx.fillStyle = river[i] ? '#1f4a6e' : TCOL[terrain[i]]; ctx.fillRect(ox + x * S, oy + y * S, S + 0.5, S + 0.5); }
  ctx.save(); ctx.strokeStyle = 'rgba(138,163,179,0.25)'; ctx.setLineDash([4, 4]);
  for (const r of finds.undug) { const rx = r % 4, ry = (r / 4) | 0; ctx.strokeRect(ox + rx * W / 4 * S + 2, oy + ry * H / 3 * S + 2, W / 4 * S - 4, H / 3 * S - 4);
    ctx.fillStyle = 'rgba(138,163,179,0.5)'; ctx.font = '11px system-ui'; ctx.fillText('never dug', ox + rx * W / 4 * S + 8, oy + ry * H / 3 * S + 16); }
  ctx.restore();
  ctx.globalCompositeOperation = 'lighter';
  for (const f of fs) {
    const c = MAT[f.material] || STONE, x = ox + (f.x + 0.5) * S, y = oy + (f.y + 0.5) * S;
    const g = ctx.createRadialGradient(x, y, 0, x, y, S * 1.4); g.addColorStop(0, c); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, S * 1.4, 0, 7); ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
}
function drawTree(ctx, w, h, tree) {
  const pad = 30, n = tree.length, pos = new Map();
  const dmin = Math.min(...tree.map((t) => t.depth)), dmax = Math.max(...tree.map((t) => t.depth));
  tree.forEach((t, i) => pos.set(t.name, { x: pad + (w - 2 * pad) * ((i * 0.618) % 1), y: pad + (h - 2 * pad) * (1 - (t.depth - dmin) / (dmax - dmin || 1)) }));
  ctx.strokeStyle = 'rgba(233,184,114,0.35)'; ctx.lineWidth = 1;
  for (const t of tree) if (t.parent) { const a = pos.get(t.name), b = pos.get(t.parent); ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.bezierCurveTo(b.x, (a.y + b.y) / 2, a.x, (a.y + b.y) / 2, a.x, a.y); ctx.stroke(); }
  for (const t of tree) { const p = pos.get(t.name); creature(ctx, t.bones, p.x, p.y, 11, 'fossil'); }
  ctx.fillStyle = 'rgba(138,163,179,0.7)'; ctx.font = '11px system-ui';
  for (const t of tree) { const p = pos.get(t.name); ctx.fillText(t.name.replace('Form ', ''), p.x + 12, p.y + 14); }
  ctx.fillText('deeper rock ↓ older', 8, h - 8);
}

// ---- the truth, for the reveal switch
const pname = (a) => (a?.[0] === 'P' ? `polity ${a.slice(1)}` : spById.get(a)?.name ?? a);
function trueSpecies(f) {
  const e = evById.get(key.key[f.id]);
  if (f.id[0] === 'L') return key.key[f.id];
  return e?.data?.species ?? null;
}
const chainOf = (id) => { const c = []; for (let s = spById.get(id); s; s = spById.get(s.parent)) c.push(s.id); return c; };
const peopleId = events.find((e) => e.type === 'founding')?.data.species;
function truth(x) {
  const fs = x.finds.map((id) => findById.get(id)).filter(Boolean);
  const lines = [], verdicts = [];
  let firstYear = null;
  for (const f of fs.slice(0, 8)) {
    if (f.id[0] === 'L') { const s = spById.get(key.key[f.id]); lines.push(`<li>${f.id}: really ${s.name} (${s.id})${s.id === peopleId ? ', the people' : ''}</li>`); continue; }
    const e = evById.get(key.key[f.id]); if (!e) continue;
    firstYear ??= e.tick;
    const off = e.tick < f.dated.from || e.tick > f.dated.to;
    const sp = e.data?.species ? ` - ${spById.get(e.data.species)?.name}` : '';
    const tank = e.type === 'discovery' && fossilTick.has(e.data.find) ? ` <a href="../tank/?seed=${rs}&t=${fossilTick.get(e.data.find)}">see it alive in the tank</a>` : '';
    lines.push(`<li><span class="y">yr ${e.tick}</span> ${e.type}: ${e.actors.map(pname).join(', ')}${sp}${off ? ' <span class="verdict wrong">(dated wrong)</span>' : ''}${tank}</li>`);
  }
  // does the museum's link between finds hold?
  const species = (pred) => [...new Set(fs.filter(pred).map(trueSpecies).filter(Boolean))];
  const told = species((f) => f.content?.beast || f.content?.animal), bones = species((f) => f.artifact === 'fossil'), alive = species((f) => f.animal);
  if (told.length && (bones.length || alive.length)) {
    const ok = told.some((s) => bones.includes(s) || alive.includes(s));
    verdicts.push(ok ? `<span class="verdict right">Right:</span> the story and the bones are the same animal, ${spById.get(told[0]).name}.`
      : `<span class="verdict wrong">Wrong:</span> the carving shows ${told.map((s) => spById.get(s).name).join(', ')}; the bones beside it are ${[...bones, ...alive].map((s) => spById.get(s).name).join(', ')}.`);
  }
  if (x.title === 'Who they were' && bones.length) {
    const anc = chainOf(peopleId);
    verdicts.push(anc.includes(bones[0]) ? `<span class="verdict right">Right:</span> ${spById.get(bones[0]).name} is a true ancestor of the people.`
      : `<span class="verdict wrong">Wrong:</span> ${spById.get(bones[0]).name} is no ancestor. The real line runs ${anc.slice(1, 4).map((s) => spById.get(s).name).join(' ← ')}…`);
  }
  if (x.kind && bones.length > 1) verdicts.push(`<span class="verdict wrong">Lumped:</span> these fossils are really ${bones.length} species (${bones.map((s) => spById.get(s).name).join(', ')}).`);
  if (x.people) {
    const pols = [...new Set(fs.map((f) => evById.get(key.key[f.id])?.actors.find((a) => a[0] === 'P')).filter(Boolean))];
    verdicts.push(`These finds were made by ${pols.length} real ${pols.length === 1 ? 'polity' : 'polities'}: ${pols.slice(0, 6).map(pname).join(', ')}${pols.length > 6 ? '…' : ''}.`);
  }
  const end = events.find((e) => e.type === 'people-extinct');
  if (x.wing === 'last' && end) {
    const lastEv = evById.get(end.causes[0]);
    const why = lastEv ? lastEv.causes.map((c) => evById.get(c)).filter(Boolean).map((e) => `${e.type} (yr ${e.tick})`).join(', ') : '';
    verdicts.push(`The last people died out in year ${end.tick}. The last group to form was ${pname(lastEv?.actors[0])}, born of ${why || 'nothing logged'}.`);
    firstYear = end.tick - 50;
  }
  const link = firstYear !== null ? `<a href="../world/?seed=${rs}&w=${ws}&year=${firstYear}">Open the world in year ${firstYear}</a>` : '';
  return `<h4>What really happened</h4>${verdicts.map((v) => `<p>${v}</p>`).join('')}<ul>${lines.join('')}</ul>${link}`;
}

// ---- halls
const WINGS = [
  ['natural', 'Natural history', 'Fossils as the dig found them, and the tree of life as the museum pieces it together.'],
  ['anthropology', 'Anthropology', 'Who the people were, how they said they began, and the animals and monsters they revered.'],
  ['history', 'History', 'Peoples, alliances, wars and hungry years, read from scripts on stone, metal and wood.'],
  ['mysteries', 'Mysteries', 'What the finds cannot explain.'],
  ['last', 'The last exhibit', 'The people are gone. What the finds say about the end.'],
];
const people = museum.peoples.length;
$('title').textContent = museum.exhibits.some((x) => x.wing === 'last') ? 'The museum of a vanished people' : 'The museum';
$('intro').textContent = `Built from ${finds.finds.length} finds and a survey of what still lives. ${people} peoples told apart by their scripts. ${finds.undug.length} of 12 regions were never dug. Every exhibit lists the finds it rests on; it may still be wrong.`;
if (prose?.foreword) $('foreword').textContent = prose.foreword; else $('foreword').hidden = true;
let wing = q.get('wing') || 'natural';
const chips = (x) => x.finds.slice(0, 6).map((id) => { const f = findById.get(id); return `<span class="chip">${id} · ${f.artifact ?? (f.people ? 'survey: the people' : 'survey')}${f.dated ? ` · ${f.artifact === 'fossil' ? 'kept ' : ''}${f.dated.from}-${f.dated.to}` : ''}</span>`; }).join('') + (x.finds.length > 6 ? `<span class="chip">+${x.finds.length - 6} more</span>` : '');
function render() {
  const have = WINGS.filter(([k]) => museum.exhibits.some((x) => x.wing === k));
  $('hall').innerHTML = have.map(([k, n]) => `<button role="tab" aria-selected="${k === wing}" data-w="${k}">${n}<span class="n">${museum.exhibits.filter((x) => x.wing === k).length}</span></button>`).join('');
  $('wingIntro').textContent = WINGS.find(([k]) => k === wing)?.[2] ?? '';
  const xs = museum.exhibits.filter((x) => x.wing === wing);
  $('grid').innerHTML = xs.map((x) => `<article class="ex${x.map || x.tree ? ' wide' : ''}" id="${x.id}">
    <div class="case"><canvas></canvas></div>
    <div class="plaque"><h3>${x.title}</h3><p${plaque(x) ? ' class="keeper"' : ''}>${plaque(x) ?? x.text}</p>
      <div class="chips">${x.cross ? '<span class="chip cross">crosses wings</span>' : ''}${chips(x)}</div>
      <div class="truth" hidden></div>
      <footer><label class="toggle"><input type="checkbox" class="rv"> Reveal</label></footer></div></article>`).join('') || '<p class="wing-empty">Nothing here.</p>';
  for (const el of $('grid').querySelectorAll('.ex')) {
    const x = museum.exhibits.find((e) => e.id === el.id);
    drawCase(el.querySelector('canvas'), x);
    const box = el.querySelector('.truth'), cb = el.querySelector('.rv');
    const set = (on) => { cb.checked = on; box.hidden = !on; if (on && !box.innerHTML) box.innerHTML = truth(x); };
    cb.onchange = () => set(cb.checked);
    if ($('revealAll').checked) set(true);
  }
}
$('hall').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; wing = b.dataset.w; history.replaceState(null, '', `?seed=${rs}&w=${ws}&wing=${wing}`); render(); };
$('revealAll').onchange = render;
addEventListener('resize', () => { for (const el of $('grid').querySelectorAll('.ex')) drawCase(el.querySelector('canvas'), museum.exhibits.find((e) => e.id === el.id)); });
render();
