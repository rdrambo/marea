// Shared drawing: a creature's look follows its genome. Used by the tank, field guide and museum.
// t = { bilateral, seg, app, size, armor, diet, hue } ; r in px ; (hx, hy) heading.

export function creatureColor(t, alpha = 1) {
  return `hsla(${Math.round(t.hue * 360)}, ${55 + t.diet * 30}%, ${62 - t.diet * 18}%, ${alpha})`;
}

export function drawCreature(ctx, t, x, y, r, hx = 1, hy = 0) {
  const body = creatureColor(t), edge = `hsl(${Math.round(t.hue * 360)}, 35%, ${30 - t.armor * 15}%)`;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.atan2(hy, hx));
  ctx.lineWidth = Math.max(0.6, r * (0.08 + t.armor * 0.35));
  ctx.strokeStyle = edge;
  ctx.fillStyle = body;
  if (!t.bilateral) {
    // radial: a ring of lobes (segments) around a core, tentacles (appendages) between
    const n = Math.max(1, t.seg);
    ctx.strokeStyle = body;
    ctx.lineWidth = Math.max(0.5, r * 0.08);
    for (let i = 0; i < t.app; i++) {
      const a = (i / Math.max(1, t.app)) * Math.PI * 2 + 0.3;
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * r * 0.6, Math.sin(a) * r * 0.6);
      ctx.quadraticCurveTo(Math.cos(a + 0.4) * r * 1.3, Math.sin(a + 0.4) * r * 1.3, Math.cos(a) * r * 1.7, Math.sin(a) * r * 1.7);
      ctx.stroke();
    }
    ctx.strokeStyle = edge;
    ctx.lineWidth = Math.max(0.6, r * (0.08 + t.armor * 0.35));
    if (n > 1) for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      ctx.beginPath(); ctx.arc(Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.55, r * (0.25 + 0.6 / n), 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(0, 0, r * (n > 1 ? 0.5 : 0.85), 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  } else {
    // bilateral: a chain of segments along the heading, paired legs, eyes at the front
    const n = Math.max(1, t.seg), len = r * 2.2, sr = Math.max(r * 0.35, len / n / 1.6);
    ctx.strokeStyle = body;
    ctx.lineWidth = Math.max(0.5, r * 0.08);
    for (let i = 0; i < t.app; i++) {
      const sx = len / 2 - ((i >> 1) + 0.5) * (len / Math.max(1, Math.ceil(t.app / 2))), side = i % 2 ? 1 : -1;
      ctx.beginPath(); ctx.moveTo(sx, 0); ctx.lineTo(sx - r * 0.3, side * r * 1.1); ctx.stroke();
    }
    ctx.strokeStyle = edge;
    ctx.lineWidth = Math.max(0.6, r * (0.08 + t.armor * 0.35));
    for (let i = n - 1; i >= 0; i--) {
      const sx = len / 2 - (i + 0.5) * (len / n), k = 1 - Math.abs(i - (n - 1) / 2) / n * 0.6;
      ctx.beginPath(); ctx.ellipse(sx, 0, sr, r * 0.55 * k, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    ctx.fillStyle = '#0b1320';
    ctx.beginPath(); ctx.arc(len / 2 - sr * 0.3, -r * 0.2, Math.max(0.5, r * 0.1), 0, Math.PI * 2); ctx.arc(len / 2 - sr * 0.3, r * 0.2, Math.max(0.5, r * 0.1), 0, Math.PI * 2); ctx.fill();
  }
  if (t.diet > 0.5) {
    // hunters: jaws at the front
    ctx.fillStyle = '#f4efe6';
    const fx = t.bilateral ? r * 1.15 : r * 0.9;
    ctx.beginPath(); ctx.moveTo(fx, -r * 0.25); ctx.lineTo(fx + r * 0.45, 0); ctx.lineTo(fx, r * 0.25); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

// Draw a species portrait centered in a canvas.
export function portrait(canvas, t) {
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const r = Math.min(canvas.width, canvas.height) * (t.bilateral ? 0.22 : 0.26);
  drawCreature(ctx, t, canvas.width / 2 - (t.bilateral ? r * 0.2 : 0), canvas.height / 2, r);
}
