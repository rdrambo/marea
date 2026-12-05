// Shared drawing: a creature's look follows its genome. Used by the tank, field guide and museum.
// t = { bilateral, seg, app, size, armor, diet, hue } ; r in px ; (hx, hy) heading.
// Bodies are gelatinous forms from the real ocean (DECISIONS.md "Visuals"), drawn additively to glow on
// a dark background. Drawn in the creature's own frame: +x is the heading, trailing parts go toward -x.

export function creatureColor(t, alpha = 1) {
  return `hsla(${Math.round(t.hue * 360)}, ${55 + t.diet * 30}%, ${62 - t.diet * 18}%, ${alpha})`;
}

const TAU = Math.PI * 2;
const hsl = (h, s, l, a = 1) => `hsla(${Math.round(h * 360)}, ${s}%, ${l}%, ${a})`;

function glowDot(ctx, x, y, rad, h, a = 1) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
  g.addColorStop(0, hsl(h, 100, 85, a)); g.addColorStop(0.3, hsl(h, 100, 60, a * 0.6)); g.addColorStop(1, hsl(h, 100, 50, 0));
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, rad, 0, TAU); ctx.fill();
}

// a wavy trailing strand from (x, y) heading back along -x, angle a off the axis
let thin = 0; // 0..1, how crowded the creature being drawn is: crowded tentacles go shorter and fainter
function strand(ctx, x, y, len, a, time, ph, amp, width, color) {
  len *= 1 - 0.55 * thin; const ga = ctx.globalAlpha; ctx.globalAlpha = ga * (1 - 0.6 * thin);
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x, y);
  const n = 10;
  for (let i = 1; i <= n; i++) {
    const s = i / n, d = len * s;
    const wob = Math.sin(time * 3 + ph - s * 5) * amp * s;
    ctx.lineTo(x - Math.cos(a) * d - Math.sin(a) * wob, y + Math.sin(a) * d + Math.cos(a) * wob);
  }
  ctx.stroke(); ctx.globalAlpha = ga;
}

// ---- 'forms': gelatinous life from the real ocean, picked by body plan and segment count.
// Radial: 1 moon jelly, 2 box jelly, 3 helmet jelly, 4+ lion's mane; no appendages = sea gooseberry.
// Bilateral: 1 comb jelly, 2 Venus girdle, 3+ siphonophore chain (armoured: salp chain).
// Colour scheme (rainbow combs, two-tone, speckled) comes from the hue gene's lower digits.
const scheme = (h) => Math.floor(h * 997) % 3; // 0 plain glow, 1 two-tone, 2 speckled

function bellFill(ctx, h, cx, rad, a = 0.8) {
  const g = ctx.createRadialGradient(cx, 0, 0, 0, 0, rad);
  g.addColorStop(0, hsl(h, 90, 78, a)); g.addColorStop(0.55, hsl(h, 85, 55, a * 0.4)); g.addColorStop(1, hsl(h, 85, 45, 0.04));
  return g;
}
function rim(ctx, t, h, r) { ctx.strokeStyle = hsl(h, 100, 82, 0.3 + 0.6 * t.armor); ctx.lineWidth = Math.max(1, r * (0.035 + 0.1 * t.armor)); ctx.stroke(); }
function speckle(ctx, t, h, r, rx, ry, cx, n, ph, time) {
  if (scheme(t.hue) !== 2) return;
  for (let i = 0; i < n; i++) { const a = (i * 2.399) % TAU, d = Math.sqrt((i + 0.5) / n); glowDot(ctx, cx + Math.cos(a) * rx * d * 0.8, Math.sin(a) * ry * d * 0.8, r * 0.12, h + 0.1, 0.4 + 0.4 * Math.sin(time * 3 + i + ph)); }
}
const tcol = (t, a) => hsl(scheme(t.hue) === 1 ? t.hue + 0.45 : t.hue, 90, 70, a); // tentacle colour

// comb rows: rainbow light running along a curve, the ctenophore signature
function combRow(ctx, pts, r, time, ph, k) {
  for (let i = 0; i < pts.length; i++) {
    const [x, y] = pts[i], hue = (time * 0.4 + i * 0.08 + k * 0.1 + ph * 0.05) % 1;
    glowDot(ctx, x, y, r * 0.13, hue, 0.35 + 0.5 * Math.max(0, Math.sin(time * 8 - i * 0.9 + k)));
  }
}

function radialForm(ctx, t, r, time, ph) {
  const h = t.hue, pulse = 1 + 0.12 * Math.sin(time * 2.2 + ph), n = t.seg;
  if (t.app === 0) { // sea gooseberry: a glass ball with 8 comb rows
    const rr = r * 0.85;
    ctx.fillStyle = bellFill(ctx, h, rr * 0.2, rr, 0.45); ctx.beginPath(); ctx.ellipse(0, 0, rr * 1.1, rr, 0, 0, TAU); ctx.fill(); rim(ctx, t, h, r);
    for (let k = 0; k < 8; k++) { const yy = ((k + 0.5) / 8 - 0.5) * 1.8 * rr, pts = []; for (let i = 0; i < 7; i++) { const x = ((i / 6) - 0.5) * 2 * rr * Math.sqrt(1 - (yy / rr / 1.05) ** 2); pts.push([x, yy]); } combRow(ctx, pts, r, time, ph, k); }
    if (t.diet > 0.5) for (const s of [-1, 1]) strand(ctx, -rr, s * rr * 0.3, r * 3.5, s * 0.3, time, ph + s, r * 0.6, Math.max(1, r * 0.05), tcol(t, 0.5));
    return;
  }
  if (n <= 1) { // moon jelly: low dome, a fringe of many short tentacles, four glowing gonad rings
    const bw = r * 1.15 / pulse, bl = r * 0.6 * pulse;
    for (let i = 0; i < t.app * 5; i++) { const y = ((i + 0.5) / (t.app * 5) - 0.5) * bw * 1.9; strand(ctx, -bl * 0.05, y, r * 0.7, y / bw * 0.3, time * 1.5, ph + i, r * 0.12, Math.max(0.6, r * 0.025), tcol(t, 0.5)); }
    ctx.fillStyle = bellFill(ctx, h, bl * 0.3, bw, 0.5); ctx.beginPath(); ctx.ellipse(0, 0, bl, bw, 0, -Math.PI / 2, Math.PI / 2); ctx.closePath(); ctx.fill(); rim(ctx, t, h, r);
    ctx.strokeStyle = hsl(h + 0.08, 100, 80, 0.8); ctx.lineWidth = Math.max(1, r * 0.08);
    for (let k = 0; k < 4; k++) { const y = (k - 1.5) * bw * 0.35; ctx.beginPath(); ctx.arc(bl * 0.25, y, r * 0.16, 0, TAU * 0.75); ctx.stroke(); }
    if (t.diet > 0.5) for (let k = -1; k <= 1; k += 2) strand(ctx, 0, k * bw * 0.15, r * 1.8, k * 0.1, time * 0.8, ph + k, r * 0.4, Math.max(1, r * 0.1), hsl(h, 90, 75, 0.5)); // oral arms
    speckle(ctx, t, h, r, bl, bw, bl * 0.3, 10, ph, time);
  } else if (n === 2) { // box jelly: squarish bell, tentacles in four corner bundles
    const bw = r * 0.85 / pulse, bl = r * 1.0 * pulse;
    for (const s of [-1, -0.35, 0.35, 1]) for (let i = 0; i < Math.max(1, t.app); i++) strand(ctx, -bl * 0.3, s * bw * 0.9, r * (2.6 + t.size + i * 0.3), s * 0.15, time, ph + s * 3 + i, r * 0.3, Math.max(0.8, r * 0.04), tcol(t, 0.45));
    ctx.fillStyle = bellFill(ctx, h, bl * 0.2, bl, 0.6); ctx.beginPath(); ctx.roundRect(-bl * 0.3, -bw, bl * 1.1, bw * 2, [bl * 0.12, bl * 0.55, bl * 0.55, bl * 0.12]); ctx.fill(); rim(ctx, t, h, r);
    for (const s of [-1, 1]) glowDot(ctx, -bl * 0.1, s * bw * 0.7, r * 0.18, h + 0.5, 0.9); // the eyes box jellies really have
    speckle(ctx, t, h, r, bl * 0.5, bw, bl * 0.25, 8, ph, time);
  } else if (n === 3) { // helmet jelly: tall pointed bell with a coronal groove, few thick curling tentacles
    const bw = r * 0.7 / pulse, bl = r * 1.5 * pulse;
    for (let i = 0; i < t.app; i++) { const y = ((i + 0.5) / t.app - 0.5) * bw * 1.6; strand(ctx, 0, y, r * 1.6, y / bw * 0.8, time * 0.7, ph + i, r * 0.6, Math.max(1, r * 0.09), tcol(t, 0.6)); }
    ctx.fillStyle = bellFill(ctx, h, bl * 0.5, bl, 0.7); ctx.beginPath(); ctx.moveTo(0, -bw); ctx.quadraticCurveTo(bl * 0.7, -bw * 1.05, bl, 0); ctx.quadraticCurveTo(bl * 0.7, bw * 1.05, 0, bw); ctx.closePath(); ctx.fill(); rim(ctx, t, h, r);
    ctx.strokeStyle = hsl(h + 0.5, 90, 70, 0.6); ctx.lineWidth = Math.max(1, r * 0.06); ctx.beginPath(); ctx.moveTo(bl * 0.35, -bw * 0.9); ctx.quadraticCurveTo(bl * 0.45, 0, bl * 0.35, bw * 0.9); ctx.stroke();
    glowDot(ctx, bl * 0.6, 0, r * 0.5, h + 0.5, 0.9); // the deep red-violet stomach glow
    speckle(ctx, t, h, r, bl * 0.4, bw, bl * 0.5, 8, ph, time);
  } else { // lion's mane: broad lobed bell, a curtain of fine hair, frilly oral arms
    const bw = r * 1.3 / pulse, bl = r * 0.55 * pulse;
    for (let i = 0; i < t.app * 5; i++) { const y = ((i + 0.5) / (t.app * 5) - 0.5) * bw * 1.8; strand(ctx, -bl * 0.1, y, r * (2 + t.size * 2) * (0.7 + 0.3 * Math.sin(i)), y / bw * 0.25, time * 0.8, ph + i * 0.3, r * 0.25, Math.max(0.5, r * 0.018), tcol(t, 0.35)); }
    for (let k = -1; k <= 1; k++) strand(ctx, 0, k * bw * 0.2, r * 1.8, k * 0.1, time * 0.6, ph + k * 2, r * 0.35, Math.max(1.5, r * 0.22), hsl(h + 0.06, 90, 65, 0.35));
    ctx.fillStyle = bellFill(ctx, h, bl * 0.3, bw, 0.7); ctx.beginPath(); ctx.ellipse(0, 0, bl, bw, 0, -Math.PI / 2, Math.PI / 2);
    for (let i = 0; i <= n * 2; i++) { const y = bw - (i / (n * 2)) * 2 * bw; ctx.lineTo(-bl * 0.25 * (i % 2), y); }
    ctx.closePath(); ctx.fill(); rim(ctx, t, h, r);
    speckle(ctx, t, h, r, bl, bw, bl * 0.3, 14, ph, time);
  }
  if (t.diet > 0.5 && n > 1) { strand(ctx, 0, 0, r * 4, 0, time * 0.6, ph, r * 0.5, Math.max(1, r * 0.04), hsl(h + 0.5, 90, 70, 0.5)); glowDot(ctx, -r * 4, Math.sin(time * 1.8 + ph - 5) * r * 0.5, r * 0.45, h + 0.5); }
}

function bilateralForm(ctx, t, r, time, ph) {
  const h = t.hue, n = t.seg;
  if (n <= 1) { // comb jelly: an egg of glass, comb rows sweeping rainbow, two long tentacles
    const L = r * 1.3, w = r * 0.8;
    if (t.app) for (const s of [-1, 1]) { strand(ctx, -L * 0.2, s * w * 0.5, r * (3 + t.app * 0.4), s * 0.5, time * 0.7, ph + s, r * 0.5, Math.max(1, r * 0.05), tcol(t, 0.45)); }
    ctx.fillStyle = bellFill(ctx, h, L * 0.3, L, 0.5); ctx.beginPath(); ctx.ellipse(0, 0, L, w, 0, 0, TAU); ctx.fill(); rim(ctx, t, h, r);
    for (let k = 0; k < 4; k++) { const yy = ((k + 0.5) / 4 - 0.5) * 1.6 * w, pts = []; for (let i = 0; i < 9; i++) pts.push([((i / 8) - 0.5) * 1.8 * L * Math.sqrt(1 - (yy / w / 1.05) ** 2), yy]); combRow(ctx, pts, r, time, ph, k); }
    if (t.diet > 0.5) { ctx.fillStyle = hsl(h + 0.5, 90, 70, 0.7); ctx.beginPath(); ctx.ellipse(L * 0.95, 0, r * 0.2, w * 0.5, 0, 0, TAU); ctx.fill(); } // Beroe's wide mouth
    speckle(ctx, t, h, r, L * 0.8, w, 0, 8, ph, time);
  } else if (n === 2) { // Venus girdle: a long ribbon that ripples, comb light along both edges
    const L = r * 3.4, w = r * 0.28, N = 22, top = [], bot = [];
    for (let i = 0; i <= N; i++) { const s = i / N, x = 0, y = (s - 0.5) * L, wob = Math.sin(time * 3 + ph - s * 7) * r * 0.35; top.push([x + wob - w, y]); bot.push([x + wob + w, y]); }
    ctx.fillStyle = hsl(h, 80, 60, 0.3); ctx.beginPath(); top.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); for (let i = N; i >= 0; i--) ctx.lineTo(...bot[i]); ctx.closePath(); ctx.fill(); rim(ctx, t, h, r);
    combRow(ctx, top.filter((_, i) => i % 2 === 0), r, time, ph, 0); combRow(ctx, bot.filter((_, i) => i % 2 === 1), r, time, ph, 3);
    glowDot(ctx, 0, 0, r * 0.35, h, 0.9);
    for (let i = 0; i < t.app; i++) { const [x, y] = top[Math.round(((i + 0.5) / t.app) * N)]; strand(ctx, x, y, r * 0.9, 0.2, time * 1.3, ph + i, r * 0.2, Math.max(0.6, r * 0.03), tcol(t, 0.45)); }
  } else { // siphonophore (or salp, if armoured): a chain of n bells on an undulating stem
    const salp = t.armor > 0.3, step = r * (salp ? 0.85 : 0.7), N = n + 1, pts = [];
    for (let i = 0; i < N; i++) { const s = i / Math.max(1, N - 1); pts.push([r * 0.9 - i * step, Math.sin(time * 2.5 + ph - i * 0.9) * r * 0.25 * s]); }
    if (!salp) { // the stem trails on with tentacles hung with lures
      const [ex, ey] = pts[N - 1]; strand(ctx, ex, ey, r * 2.5, 0, time, ph, r * 0.3, Math.max(1, r * 0.05), hsl(h, 80, 65, 0.5));
      for (let i = 0; i < t.app; i++) { const x = ex - (i + 0.5) * (r * 2.5 / Math.max(1, t.app)); strand(ctx, x + r * 0.4, ey, r * 1.2, i % 2 ? 1.3 : -1.3, time * 1.2, ph + i, r * 0.25, Math.max(0.6, r * 0.03), tcol(t, 0.5)); glowDot(ctx, x + r * 0.4, ey + (i % 2 ? 1 : -1) * r * 1.1, r * 0.18, t.diet > 0.5 ? 0.98 : h + 0.1, 0.8); }
    }
    for (let i = N - 1; i >= 0; i--) {
      const [x, y] = pts[i], k = i === 0 ? 0.75 : 1, bw = r * 0.5 * k, bl = step * 0.62;
      ctx.save(); ctx.translate(x, y); ctx.fillStyle = bellFill(ctx, h + i * 0.015, bl * 0.3, bw * 1.3, 0.6); ctx.beginPath(); ctx.ellipse(0, 0, bl, bw, 0, 0, TAU); ctx.fill(); rim(ctx, t, h, r); ctx.restore();
      if (salp) { ctx.strokeStyle = hsl(h, 90, 80, 0.45); ctx.lineWidth = Math.max(0.6, r * 0.04); for (let m = -1; m <= 1; m++) { ctx.beginPath(); ctx.moveTo(x + m * bl * 0.4, y - bw * 0.9); ctx.lineTo(x + m * bl * 0.4, y + bw * 0.9); ctx.stroke(); } glowDot(ctx, x - bl * 0.3, y, r * 0.17, h + 0.12, 0.9); }
      else glowDot(ctx, x + bl * 0.4, y, r * 0.14, h, 0.6 + 0.4 * Math.sin(time * 4 - i + ph));
    }
    if (!salp) glowDot(ctx, pts[0][0] + step * 0.5, pts[0][1], r * 0.3, h + 0.5, 0.9); // the gas float
  }
}

function forms(ctx, t, r, time, ph) {
  ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
  (t.bilateral ? bilateralForm : radialForm)(ctx, t, r, time, ph);
}

// time (s) and ph (per-creature phase) drive the motion; crowd 0..1 thins tentacles in a crowd
// stretch > 1 elongates the body along its heading (a hunter's lunge), keeping its area
export function drawCreature(ctx, t, x, y, r, hx = 1, hy = 0, time = 0, ph = 0, crowd = 0, stretch = 1) {
  thin = crowd; ctx.save(); ctx.translate(x, y); ctx.rotate(Math.atan2(hy, hx));
  if (stretch !== 1) ctx.scale(stretch, 1 / stretch);
  forms(ctx, t, r, time, ph);
  ctx.restore();
}

// Draw a species portrait centered in a canvas (dark backdrop so the glow reads anywhere).
export function portrait(canvas, t, time = 1.5) {
  const ctx = canvas.getContext('2d');
  ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = '#030a14'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  const r = Math.min(canvas.width, canvas.height) * 0.22;
  drawCreature(ctx, t, canvas.width * 0.6, canvas.height / 2, r, 1, 0, time, t.hue * 10);
}
