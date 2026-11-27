// Seeded PRNG (sfc32 seeded via splitmix32). Integer-only math, so it replays
// bit-for-bit in every JS engine.

function splitmix32(a) {
  return () => {
    a = (a + 0x9e3779b9) | 0;
    let t = a ^ (a >>> 16);
    t = Math.imul(t, 0x21f0aaad);
    t ^= t >>> 15;
    t = Math.imul(t, 0x735a2d97);
    return (t ^ (t >>> 15)) >>> 0;
  };
}

// Hash a string label to 32 bits (FNV-1a) so subsystems get independent streams.
export function hashStr(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

export function makeRng(seed) {
  const sm = splitmix32(seed >>> 0);
  let a = sm(), b = sm(), c = sm(), d = sm();
  const u32 = () => {
    a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
    let t = (a + b) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    d = (d + 1) | 0;
    t = (t + d) | 0;
    c = (c + t) | 0;
    return t >>> 0;
  };
  const rng = {
    u32,
    float: () => u32() / 4294967296, // [0,1)
    range: (lo, hi) => lo + (hi - lo) * (u32() / 4294967296),
    int: (n) => Math.floor((u32() / 4294967296) * n), // [0,n)
    chance: (p) => u32() / 4294967296 < p,
    // Approx normal (Irwin-Hall, 4 draws): deterministic, no transcendental math.
    normal: () => (u32() + u32() + u32() + u32()) / 4294967296 - 2,
    pick: (arr) => arr[Math.floor((u32() / 4294967296) * arr.length)],
    fork: (label) => makeRng((u32() ^ hashStr(label)) >>> 0),
    state: () => [a >>> 0, b >>> 0, c >>> 0, d >>> 0],
    setState: (s) => { [a, b, c, d] = s; },
  };
  return rng;
}
