// World viewer: runs the world in the browser (same code and seed as headless, so the same history),
// keeps a snapshot every 100 years in memory, and scrubs by restoring the nearest one.
import { createWorld, MAJOR } from './sim.js';

const q = new URLSearchParams(location.search);
const rosterSeed = q.get('seed') ?? '1', worldSeed = Number(q.get('w') ?? 1);
const $ = (id) => document.getElementById(id);
const cv = $('cv'), ctx = cv.getContext('2d');
const roster = await (await fetch(`../runs/${rosterSeed}/roster.json`)).json();
const w = createWorld(roster, worldSeed);
const { W, H, terrain, river, ore } = w.map, S = 8;
cv.width = W * S; cv.height = H * S;
const TCOL = ['#123247', '#c9b98a', '#7fa65a', '#3f7046', '#8b7a5c', '#d8d4cc'];
const snaps = new Map(); // year -> { snap, logSize }
const keep = () => { if (w.year % w.P.snapEvery === 0 && !snaps.has(w.year)) snaps.set(w.year, w.snapshot()); };
keep();
let playing = false, speed = 10, target = 0, picked = null;

const hue = (id) => (id * 137.5) % 360;
function draw() {
  for (let i = 0; i < W * H; i++) {
    const x = i % W, y = (i / W) | 0;
    ctx.fillStyle = TCOL[terrain[i]]; ctx.fillRect(x * S, y * S, S, S);
    if (river[i]) { ctx.fillStyle = '#3b82c4'; ctx.fillRect(x * S + 2, y * S + 2, S - 4, S - 4); }
    const o = w.owner[i];
    if (o >= 0) { ctx.fillStyle = `hsla(${hue(o)},80%,55%,${o === picked ? 0.75 : 0.5})`; ctx.fillRect(x * S, y * S, S, S); }
  }
  if ($('fossils').checked) { ctx.fillStyle = '#fff'; for (const f of w.fossils) ctx.fillRect((f.cell % W) * S + 3, ((f.cell / W) | 0) * S + 3, 2, 2); }
  for (const p of w.polities) if (p.alive) { ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc((p.capital % W) * S + S / 2, ((p.capital / W) | 0) * S + S / 2, 2.5, 0, 7); ctx.fill(); }
  const live = w.polities.filter((p) => p.alive), pop = live.reduce((a, p) => a + p.pop, 0);
  $('clock').textContent = `year ${w.year}`;
  $('stats').innerHTML = w.extinctYear !== null ? `<span><b>The people died out</b> in year ${w.extinctYear}</span>`
    : `<span><b>${live.length}</b> polities</span><span><b>${Math.round(pop).toLocaleString()}</b> people</span><span>top tech <b>${Math.max(0, ...live.map((p) => p.tech))}</b></span><span>the people: <b>${w.people?.name ?? '-'}</b></span>`;
  $('scrub').value = w.year;
  const recent = w.log.events.filter((e) => MAJOR.has(e.type)).slice(-12).reverse();
  $('ticker').innerHTML = recent.map((e) => `<li><span class="y">yr ${e.tick}</span>${e.type} <span class="muted">${e.actors.join(' ')}${e.data.type ? ' - ' + e.data.type : ''}</span></li>`).join('') || '<li class="muted">Nothing yet.</li>';
  if (picked !== null) inspect(picked);
}
function inspect(id) {
  const p = w.polities[id], el = $('inspect');
  if (!p) { el.hidden = true; return; }
  const evs = w.log.events.filter((e) => e.actors.includes(`P${id}`) && e.type !== 'polity').slice(-10).reverse();
  const c = p.culture.map((v) => v.toFixed(2));
  el.hidden = false;
  el.innerHTML = `<h2>P${id} <span class="muted">${p.alive ? 'alive' : 'gone'}</span></h2>
    <dl class="kv"><dt>People</dt><dd>${Math.round(p.pop).toLocaleString()} on ${p.cells.length} cells</dd>
    <dt>Tech</dt><dd>${['', 'foraging', 'herding', 'metalworking', 'writing'][p.tech]}${p.livestock ? ` (herds ${p.livestock})` : ''}</dd>
    <dt>Culture</dt><dd>aggression ${c[0]}, openness ${c[1]}, piety ${c[2]}, novelty ${c[3]}</dd>
    <dt>Stress</dt><dd>${p.stress.toFixed(2)}</dd>
    <dt>Institutions</dt><dd>${p.inst.filter((i) => i.end === null).map((i) => `${i.type} (since ${i.founded})`).join(', ') || 'none'}</dd></dl>
    <ul class="ticker">${evs.map((e) => `<li><span class="y">yr ${e.tick}</span>${e.type}</li>`).join('')}</ul>`;
}
function seek(y) {
  if (y < w.year || y - w.year > 300) {
    let best = 0; for (const k of snaps.keys()) if (k <= y && k > best) best = k;
    if (best > w.year || y < w.year) { const s = snaps.get(best); w.restore(s, w.log.events); }
  }
  target = y;
}
function frame() {
  const goal = playing ? Math.min(w.P.years, w.year + speed) : target;
  let n = 0;
  while (w.year < goal && n++ < 400) { w.step(); keep(); }
  if (playing) target = w.year;
  if (playing && w.year >= w.P.years) { playing = false; $('play').textContent = 'Play'; }
  draw();
  requestAnimationFrame(frame);
}
$('play').onclick = () => { playing = !playing; $('play').textContent = playing ? 'Pause' : 'Play'; };
$('speed').onclick = () => { speed = speed === 10 ? 50 : speed === 50 ? 1 : 10; $('speed').textContent = `${speed} yr/frame`; };
$('scrub').oninput = (e) => { playing = false; $('play').textContent = 'Play'; seek(Number(e.target.value)); };
$('fossils').onchange = draw;
cv.onclick = (e) => {
  const r = cv.getBoundingClientRect(), x = Math.floor((e.clientX - r.left) / r.width * W), y = Math.floor((e.clientY - r.top) / r.height * H);
  const o = w.owner[y * W + x]; picked = o >= 0 ? o : null; if (picked === null) $('inspect').hidden = true; draw();
};
const y0 = Number(q.get('year') || 0); // deep link from the museum's reveal switch
if (y0) seek(Math.min(w.P.years, y0));
frame();
