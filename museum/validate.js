// Citation validator (SPEC.md section 5). Every exhibit cites finds; every find exists, keys to a real
// event, and every cause behind that event resolves to a real world or tank event.
export function validate(museum, finds, key, worldEvents, tankIds) {
  const errors = [];
  const ids = new Set([...finds.finds.map((f) => f.id), ...finds.survey.map((s) => s.id)]);
  const ev = new Map(worldEvents.map((e) => [e.id, e]));
  const real = (id) => ev.has(id) || tankIds.has(id);
  const checked = new Set();
  const trace = (id) => {
    if (checked.has(id)) return true; checked.add(id);
    if (!real(id)) return false;
    const e = ev.get(id); return !e || e.causes.every(trace);
  };
  const wings = new Set();
  for (const x of museum.exhibits) {
    if (!x.finds.length) errors.push(`${x.id}: cites no finds`);
    for (const f of x.finds) {
      if (!ids.has(f)) { errors.push(`${x.id}: find ${f} does not exist`); continue; }
      const k = key.key[f];
      if (!k || !trace(k)) errors.push(`${x.id}: find ${f} does not trace to a real event (${k})`);
    }
    wings.add(x.wing);
  }
  return { ok: errors.length === 0, errors, wings: [...wings], cross: museum.exhibits.filter((x) => x.cross).length };
}
