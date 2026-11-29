// Append-only event log. Ids are "<prefix><n>" (T = tank, W = world) so the
// museum can cite either sim unambiguously.

export function makeLog(prefix) {
  const events = [];
  let n = 0;
  return {
    events,
    // causes: ids of earlier events. Never edit an event after it is added.
    add(tick, type, { actors = [], loc = null, causes = [], data = {} } = {}) {
      const id = prefix + n++;
      events.push({ id, tick, type, actors, loc, causes, data });
      return id;
    },
    get size() { return n; },
    // restore from a snapshot: the log so far, exactly as it was
    reset(prior) { events.length = 0; events.push(...prior); n = prior.length; },
    toJSONL: () => events.map((e) => JSON.stringify(e)).join('\n') + '\n',
  };
}

export function parseJSONL(text) {
  return text.split('\n').filter(Boolean).map((l) => JSON.parse(l));
}

// Longest cause chain behind an event (the event itself counts as 1).
export function causalDepth(byId, id, memo = new Map()) {
  if (memo.has(id)) return memo.get(id);
  memo.set(id, 1); // cycle guard
  const e = byId.get(id);
  let d = 1;
  if (e) for (const c of e.causes) d = Math.max(d, 1 + causalDepth(byId, c, memo));
  memo.set(id, d);
  return d;
}
