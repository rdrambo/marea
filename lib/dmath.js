// Deterministic math for sim state. Math.sin/exp/tanh may differ between JS
// engines; + - * / and Math.sqrt are IEEE-exact, so these helpers use only those.

const TAU = 6.283185307179586;

export function dsin(x) {
  x = x - TAU * Math.floor(x / TAU + 0.5); // reduce to [-pi, pi]
  if (x > TAU / 4) x = TAU / 2 - x; else if (x < -TAU / 4) x = -TAU / 2 - x; // fold to [-pi/2, pi/2]
  const x2 = x * x;
  return x * (1 - x2 / 6 * (1 - x2 / 20 * (1 - x2 / 42 * (1 - x2 / 72 * (1 - x2 / 110 * (1 - x2 / 156))))));
}
export const dcos = (x) => dsin(x + TAU / 4);

// Rational tanh approximation (max error ~2e-4), clamped.
export function dtanh(x) {
  if (x > 4.97) return 1;
  if (x < -4.97) return -1;
  const x2 = x * x;
  return (x * (135135 + x2 * (17325 + x2 * (378 + x2)))) / (135135 + x2 * (62370 + x2 * (3150 + x2 * 28)));
}

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const sigmoid = (x) => 0.5 + 0.5 * dtanh(x * 0.5);
export { TAU };
