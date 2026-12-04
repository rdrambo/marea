// The rules curator (SPEC.md section 5, DECISIONS.md "Phase 5"). Reads ONLY finds.json and writes the
// museum: exhibits with titles, dated text and find ids. It may be wrong, but only because the dirt is
// silent or misleading: every guess below is a fixed rule over the finds, never a look at the logs.

const yr = (n) => `${Math.round(n / 10) * 10}`;
const span = (d) => `${yr(d.from)}-${yr(d.to)}`;
const mid = (f) => (f.dated.from + f.dated.to) / 2;
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const sizeWord = (s) => (s < 0.3 ? 'small' : s < 0.6 ? 'mid-sized' : s < 1 ? 'large' : 'huge');
const shared = (a, b) => a.filter((x) => b.includes(x)).length;
const plural = (n, w, ws = `${w}s`) => `${n} ${n === 1 ? w : ws}`;

// Bodies the curator can tell apart: same plan, same teeth, close size and armour.
const kindKey = (b) => `${b.symmetry}|${b.segments}|${b.limbs}|${b.teeth}|${Math.round(b.size * 5)}|${Math.round(b.armor * 3)}`;
const bodyDist = (a, b) => (a.symmetry !== b.symmetry ? 2 : 0) + Math.abs(a.segments - b.segments) * 0.5 + Math.abs(a.limbs - b.limbs) * 0.3
  + Math.abs(a.size - b.size) * 2 + Math.abs((a.armor ?? 0.5) - (b.armor ?? 0.5)) + (a.teeth && b.teeth && a.teeth !== b.teeth ? 1 : 0);
const describe = (b) => `${sizeWord(b.size)} ${b.symmetry} body, ${plural(b.segments, 'segment')}, ${plural(b.limbs, 'limb')}${b.teeth ? `, ${b.teeth === 'blades' ? 'blade teeth' : b.teeth === 'grinders' ? 'grinding teeth' : 'mixed teeth'}` : ''}`;

export function curate(data) {
  const finds = data.finds, survey = data.survey, years = data.years;
  const ex = [];
  const add = (wing, title, text, ids, extra = {}) => { if (ids.length) ex.push({ id: `X${ex.length}`, wing, title, text, finds: [...new Set(ids)], ...extra }); };
  const of = (...arts) => finds.filter((f) => arts.includes(f.artifact));

  // ---- peoples: group scripts. A script joins the first known people sharing 5 of 6 syllables.
  const scriptCount = new Map();
  for (const f of finds) for (const s of f.scripts) { const k = s.join('-'); scriptCount.set(k, (scriptCount.get(k) || 0) + 1); }
  const peoples = [];
  for (const k of [...scriptCount.keys()].sort((a, b) => scriptCount.get(b) - scriptCount.get(a) || (a < b ? -1 : 1))) {
    const s = k.split('-');
    const p = peoples.find((q) => shared(q.script, s) >= 5);
    if (p) p.scripts.add(k); else peoples.push({ script: s, scripts: new Set([k]) });
  }
  // Archaeologist's names: each people is called after the find that marks it out most (the kind most
  // over-represented in its finds against the whole dig), then by where and when if two names clash.
  const NOUN = { 'treaty tablet': 'Tablet People', 'temple frieze': 'Frieze Folk', 'grain ledger': 'Ledger Keepers',
    'weapons cache': 'Blade People', 'royal seal': 'Seal People', 'guild seal': 'Guild Folk', 'temple cornerstone': 'Temple Builders',
    'law stone': 'Lawgivers', 'mass grave': 'Pit People', 'burned layer': 'Ash People', 'grave goods far from home': 'Wanderers',
    'origin frieze': 'Storytellers', 'animal figure': 'Figure Carvers', 'penned animal bones': 'Herders', fossil: 'Bone Gatherers' };
  const overall = {}; for (const f of finds) overall[f.artifact] = (overall[f.artifact] || 0) + 1 / finds.length;
  const { W, H } = data.map;
  const compass = (fs) => { const x = fs.reduce((a, f) => a + f.x, 0) / fs.length / W, y = fs.reduce((a, f) => a + f.y, 0) / fs.length / H;
    const ns = y < 0.4 ? 'North' : y > 0.6 ? 'South' : '', ew = x < 0.4 ? 'West' : x > 0.6 ? 'East' : '';
    return ns + (ns && ew ? '-' : '') + (ew ? (ns ? ew.toLowerCase() : ew) : '') || 'Heartland'; };
  peoples.forEach((p, i) => {
    p.id = i;
    p.finds = finds.filter((f) => f.scripts.some((s) => p.scripts.has(s.join('-'))));
    p.first = Math.min(...p.finds.map((f) => f.dated.from)); p.last = Math.max(...p.finds.map((f) => f.dated.to));
    const c = {}; for (const f of p.finds) c[f.artifact] = (c[f.artifact] || 0) + 1;
    const arts = Object.keys(c).sort((a, b) => c[b] / p.finds.length / overall[b] - c[a] / p.finds.length / overall[a] || c[b] - c[a] || (a < b ? -1 : 1));
    p.marks = [...new Set([...arts.filter((a) => c[a] >= 2), arts[0]].map((a) => NOUN[a] ?? 'Unknown People'))];
    p.base = p.marks[0];
  });
  // most finds first, so the best-known people keep the plain name
  const byFinds = [...peoples].sort((a, b) => b.finds.length - a.finds.length || a.id - b.id);
  const taken = new Set();
  for (const p of byFinds) {
    const where = compass(p.finds), when = p.first < years / 3 ? 'Early' : p.first > (2 * years) / 3 ? 'Late' : 'Middle';
    // next-most telling find before falling back on place and time
    const tries = [...p.marks, `${p.base} of the ${where}`, `${when} ${p.base} of the ${where}`];
    p.name = tries.find((n) => !taken.has(n)) ?? `${p.base} ${p.id + 1}`;
    taken.add(p.name);
  }
  const named = peoples.filter((p) => p.finds.length >= 3);
  const peopleOf = (s) => peoples.find((p) => p.scripts.has(s.join('-')));

  // ---- natural history: fossil kinds, oldest first, and the tree as the museum reconstructs it
  const fossils = of('fossil');
  const kinds = new Map();
  for (const f of fossils) { const k = kindKey(f.content.bones); if (!kinds.has(k)) kinds.set(k, { bones: f.content.bones, finds: [] }); kinds.get(k).finds.push(f); }
  const kindList = [...kinds.values()].map((k) => ({ ...k, depth: Math.max(...k.finds.map((f) => f.content.depth)) }))
    .sort((a, b) => b.depth - a.depth);
  kindList.forEach((k, i) => { k.name = `Form ${String.fromCharCode(65 + (i % 26))}${i >= 26 ? Math.floor(i / 26) : ''}`; });
  // each kind descends from the nearest-bodied kind found deeper in the rock
  for (const [i, k] of kindList.entries()) {
    let best = null, bd = Infinity;
    for (const o of kindList.slice(0, i)) { if (o.depth <= k.depth) continue; const d = bodyDist(o.bones, k.bones); if (d < bd) { bd = d; best = o; } }
    k.parent = best && bd < 3 ? best : null;
  }
  for (const k of kindList.slice(0, 12)) {
    add('natural', `${k.name}: ${describe(k.bones)}`,
      `Known from ${plural(k.finds.length, 'fossil')}, the deepest at ${Math.round(k.depth * 100)}% down the rock. ${k.parent ? `Its body is closest to ${k.parent.name}, found deeper, so we place it as a descendant.` : 'No older form resembles it: it stands alone at the root of a branch.'}`,
      k.finds.map((f) => f.id), { kind: k.name });
  }
  add('natural', 'The tree of life, as the rock tells it',
    `${plural(kindList.length, 'body form')} from ${plural(fossils.length, 'fossil')}. ${kindList.filter((k) => !k.parent).length} have no likely ancestor in the rock, so the tree has that many roots. Forms that look alike are drawn as one; the true number of species may be higher.`,
    fossils.map((f) => f.id), { tree: kindList.map((k) => ({ name: k.name, parent: k.parent?.name ?? null, depth: k.depth, bones: k.bones })) });
  const living = survey.filter((s) => s.animal);
  if (living.length) add('natural', 'What still lives here',
    `The survey counts ${plural(living.length, 'kind')} of animal alive today. ${living.map((s) => { const m = kindList.find((k) => bodyDist(k.bones, s.animal) < 1); return m ? `One looks like ${m.name} from the rock.` : ''; }).filter(Boolean).slice(0, 3).join(' ')}`,
    living.map((s) => s.id));

  // ---- anthropology: the people, their stories, their sacred animals
  const self = survey.find((s) => s.people);
  const graves = of('mass grave', 'grave goods far from home');
  if (self || graves.length) {
    const body = self ? self.body : graves[0].content.body;
    const ancestor = body && kindList.map((k) => ({ k, d: bodyDist(k.bones, body) })).sort((a, b) => a.d - b.d)[0];
    add('anthropology', 'Who they were',
      `${self ? 'The people still live: the survey' : 'Their bones'} show a ${describe(body)}. ${ancestor && ancestor.d < 2.5 ? `The nearest form in the rock is ${ancestor.k.name}; we take it as their ancestor.` : 'No fossil form comes close: their ancestry is unknown.'}`,
      [...(self ? [self.id] : []), ...graves.slice(0, 3).map((f) => f.id), ...(ancestor && ancestor.d < 2.5 ? ancestor.k.finds.slice(0, 1).map((f) => f.id) : [])], { cross: ancestor && ancestor.d < 2.5 });
  }
  for (const f of of('origin frieze').slice(0, 4)) {
    const p = f.scripts[0] && peopleOf(f.scripts[0]);
    const a = f.content.ancestors;
    add('anthropology', `How the ${p ? p.name : 'unknown'} said they began`,
      `An origin frieze dated ${span(f.dated)} names ${plural(a.length, 'ancestor')}, first ${a[0].name}, a ${describe(a[0])}, and last ${a[a.length - 1].name}, a ${describe(a[a.length - 1])}.`, [f.id]);
  }
  for (const f of of('animal figure').slice(0, 6)) {
    const p = f.scripts[0] && peopleOf(f.scripts[0]);
    const alive = living.find((s) => bodyDist(s.animal, f.content.animal) < 0.5);
    const rock = kindList.find((k) => bodyDist(k.bones, f.content.animal) < 0.5);
    add('anthropology', `A sacred animal of the ${p ? p.name : 'unknown'}`,
      `A stone figure, ${span(f.dated)}, of a ${describe(f.content.animal)}. ${alive ? 'The animal still lives.' : rock ? `It survives only as ${rock.name} in the rock: they revered an animal now gone.` : 'No living animal or fossil matches it.'}`,
      [f.id, ...(alive ? [alive.id] : []), ...(rock && !alive ? rock.finds.slice(0, 1).map((x) => x.id) : [])], { cross: !!(rock && !alive) });
  }
  for (const f of of('penned animal bones').slice(0, 3)) add('anthropology', 'The first herds', `Animal bones in pens, ${span(f.dated)}: a ${describe(f.content.animal)} kept for food.`, [f.id]);

  // ---- monsters: friezes, grouped by beast name family; crosses to the fossil that best fits
  const friezes = of('temple frieze');
  const beasts = [];
  for (const f of friezes) {
    const b = f.content.beast, near = beasts.find((x) => x.symmetry === b.symmetry && Math.abs(x.limbs - b.limbs) + Math.abs(x.segments - b.segments) <= 3 && x.name.slice(0, 3) === b.name.slice(0, 3));
    if (near) near.finds.push(f); else beasts.push({ ...b, finds: [f] });
  }
  beasts.sort((a, b) => b.finds.length - a.finds.length);
  const unexplained = [];
  for (const b of beasts.slice(0, 6)) {
    const big = kindList.filter((k) => k.bones.teeth !== 'grinders' && k.bones.symmetry === b.symmetry)
      .map((k) => ({ k, d: Math.abs(k.bones.segments - b.segments) * 0.5 + Math.abs(k.bones.limbs - b.limbs) * 0.3 + Math.abs(k.bones.armor - b.armor) }))
      .sort((x, y) => x.d - y.d)[0];
    const names = [...new Set(b.finds.map((f) => f.content.beast.name))];
    const text = `${b.name} ${b.power}. Carved ${plural(b.finds.length, 'time')}${names.length > 1 ? `, under ${names.length} names (${names.slice(0, 4).join(', ')})` : ''}, from ${yr(Math.min(...b.finds.map((f) => f.dated.from)))} on.`;
    if (big && big.d < 1.5) add('anthropology', `The monster ${b.name} and the bones behind it`, `${text} Its body plan matches ${big.k.name}, a ${describe(big.k.bones)} from the rock. We think they found these bones and told a story about them.`,
      [...b.finds.slice(0, 4).map((f) => f.id), ...big.k.finds.slice(0, 2).map((f) => f.id)], { cross: true });
    else { add('anthropology', `The monster ${b.name}`, text, b.finds.slice(0, 4).map((f) => f.id)); unexplained.push(b); }
  }

  // ---- history: peoples, contact, falls, timeline, maps
  for (const p of named.slice(0, 8)) {
    const fs = p.finds, falls = fs.filter((f) => f.artifact === 'burned layer'), seals = fs.filter((f) => /seal|law stone|cornerstone/.test(f.artifact));
    add('history', `The ${p.name}`,
      `Their script appears on ${plural(fs.length, 'find')} from ${yr(p.first)} to ${yr(p.last)}. ${seals.length ? `${plural(seals.length, 'seal or law stone', 'seals and law stones')} show rulers and laws.` : 'No seals: no sign of kings or laws.'} ${falls.length ? `${plural(falls.length, 'burned layer')} mark hard times.` : ''}`.trim(),
      [...fs.filter((f) => f.artifact !== 'fossil').slice(0, 6), ...falls.slice(0, 2)].map((f) => f.id), { people: p.name, from: p.first, to: p.last });
  }
  const pairOf = (f) => { const ps = [...new Set(f.scripts.map(peopleOf).filter(Boolean))]; return ps.length === 2 ? ps : null; };
  const contact = (art, word) => {
    const by = new Map();
    for (const f of of(art)) { const ps = pairOf(f); if (!ps) continue; const k = ps.map((p) => p.name).sort().join(' and '); if (!by.has(k)) by.set(k, []); by.get(k).push(f); }
    for (const [k, fs] of [...by].sort((a, b) => b[1].length - a[1].length).slice(0, 3))
      add('history', `${cap(word)}: ${k}`, `${plural(fs.length, art)} carry both scripts, ${yr(Math.min(...fs.map((f) => f.dated.from)))}-${yr(Math.max(...fs.map((f) => f.dated.to)))}.`, fs.slice(0, 5).map((f) => f.id));
    return by;
  };
  const allies = contact('treaty tablet', 'allies');
  contact('weapons cache', 'war');
  const ledgers = of('grain ledger').filter((f) => f.content.shortfall > 0.1).sort((a, b) => b.content.shortfall - a.content.shortfall);
  if (ledgers.length) add('history', 'Hungry years', `${plural(ledgers.length, 'grain ledger')} record shortfalls; the worst, ${span(ledgers[0].dated)}, is ${Math.round(ledgers[0].content.shortfall * 100)}% short.`, ledgers.slice(0, 5).map((f) => f.id));
  const eras = [];
  for (let y = 0; y < years; y += 1000) {
    const fs = finds.filter((f) => mid(f) >= y && mid(f) < y + 1000 && f.artifact !== 'fossil');
    const ps = named.filter((p) => p.first < y + 1000 && p.last >= y);
    add('history', `The map, ${y}-${y + 1000}`, `${plural(fs.length, 'find')} from these centuries${ps.length ? `, from ${ps.map((p) => `the ${p.name}`).join(', ')}` : ''}.`, fs.map((f) => f.id), { map: { from: y, to: y + 1000 } });
    eras.push({ y, n: fs.length });
  }

  // ---- mysteries: what the finds can't explain
  for (const b of unexplained.slice(0, 2)) add('mysteries', `Where did ${b.name} come from?`, `No fossil in the rock fits ${b.name}'s body. Either the bones lie in ground we never dug, or the story was carried in from elsewhere.`, b.finds.slice(0, 2).map((f) => f.id));
  const gone = named.filter((p) => !p.finds.some((f) => f.artifact === 'burned layer') && p.last < years - 300);
  for (const p of gone.slice(0, 2)) {
    const late = [...p.finds].sort((a, b) => b.dated.to - a.dated.to), pits = late.filter((f) => f.artifact === 'mass grave');
    add('mysteries', `What happened to the ${p.name}?`, `Their script stops around ${yr(p.last)} with no burned layer to say why.${pits.length ? ` ${plural(pits.length, 'mass grave')} carry their script: sickness, or something else?` : ''}`,
      [...late.slice(0, 2), ...pits.slice(0, 2)].map((f) => f.id));
  }
  const quiet = eras.filter((e) => e.n < Math.max(2, 0.2 * finds.length / eras.length));
  for (const e of quiet.slice(0, 1)) { const near = finds.filter((f) => Math.abs(mid(f) - (e.y + 500)) < 700 && f.artifact !== 'fossil').slice(0, 2); add('mysteries', `The silence of ${e.y}-${e.y + 1000}`, `Almost nothing survives from these centuries. A dark age, or ground we never reached?`, near.map((f) => f.id)); }
  const pits = of('mass grave');
  if (pits.length >= 3 && !of('burned layer').length) add('mysteries', 'Graves without war', `${plural(pits.length, 'mass grave')} and no burned towns: something killed many at once without fire.`, pits.slice(0, 3).map((f) => f.id));

  // ---- the last exhibit: only if the survey finds no people
  if (!self) {
    const last = finds.filter((f) => f.scripts.length).sort((a, b) => b.dated.to - a.dated.to).slice(0, 4);
    add('last', 'The end', `The survey finds no one alive. The latest writing dates to ${last[0] ? span(last[0].dated) : 'nothing at all'}. ${last.some((f) => f.artifact === 'mass grave') ? 'Some of the last finds are mass graves.' : last.some((f) => f.artifact === 'grain ledger') ? 'Among the last finds are grain ledgers that run short.' : 'The last finds give no reason.'}`, last.map((f) => f.id));
  }

  return { v: 'curator-1', exhibits: ex, peoples: named.map((p) => ({ name: p.name, from: p.first, to: p.last, finds: p.finds.length })) };
}
