// The tank's water, light and ground, drawn by one WebGL2 fragment shader (render only; the sim is untouched).
// The tank's cells go up as a W x H texture so terrain edges filter smooth: r ground, g rock,
// b plankton (in water) or algae (on ground), a water.
const VS = `#version 300 es
in vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }`;
const FS = `#version 300 es
precision highp float;
uniform sampler2D T; uniform vec2 res, dim; uniform float x0, vw, y0, vh, time;
out vec4 o;
float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float s = 0., a = .5; for (int i = 0; i < 4; i++) { s += a * n(p); p *= 2.03; a *= .5; } return s; }
vec4 at(vec2 c) { return texture(T, c / dim); }
void main() {
  vec2 f = gl_FragCoord.xy / res;
  vec2 c = vec2(x0 + f.x * vw, y0 + (1. - f.y) * vh);           // tank cells, y down
  vec4 s = at(c);
  float y = c.y / dim.y;
  vec3 deep = vec3(0., .01, .04);
  vec3 col = mix(vec3(.03, .10, .22), deep, smoothstep(0., 1., y));
  // faint moonlight shafts slanting down
  float ray = smoothstep(.55, .9, fbm(vec2((c.x + c.y * .35) * .09 + time * .03, time * .05))) * (1. - y) * .18;
  col += ray * vec3(.3, .5, 1.);
  // drifting motes, and plankton as soft glowing clouds
  vec2 g = c * 1.6 + vec2(time * .4, -time * .6 + sin(c.x * .3) * .5);
  col += step(.985, h(floor(g))) * smoothstep(.5, 0., length(fract(g) - .5)) * vec3(.3, .9, 1.) * 1.2;
  float pl = (s.b + at(c + vec2(.7, .4)).b + at(c - vec2(.5, .8)).b) / 3. * (1. - s.r);
  col += pl * fbm(c * 1.3 + vec2(time * .3, 0.)) * vec3(.05, .7, .6);
  // ground: dark cutaway with a lit skin and glowing algae
  float gr = smoothstep(.35, .65, s.r);
  vec3 tc = mix(vec3(.06, .06, .09), vec3(.05, .055, .08), smoothstep(.3, .7, s.g)) * (.65 + .5 * fbm(c * vec2(.9, 1.4)));
  float edge = gr * (1. - smoothstep(.2, .6, at(c - vec2(0., 1.2)).r));
  float inside = 0.;
  for (int i = 1; i <= 6; i++) inside += at(c - vec2(0., float(i * i) * .6)).r;
  inside = smoothstep(1., 6., inside);
  tc += edge * vec3(.1, .5, .6) * .6;
  tc = mix(tc, vec3(.2, 1., .5), edge * s.b);
  tc *= 1. - inside * .5;
  tc = mix(tc, deep, smoothstep(.2, 1.1, y) * .6);
  col = mix(col, tc, gr);
  // night air above the waterline, and the surface skin
  float wat = smoothstep(.3, .7, s.a);
  col = mix(mix(mix(vec3(.01, .02, .05), vec3(.04, .05, .12), y * 3.), tc, gr), col, max(wat, gr));
  col += wat * (1. - smoothstep(.3, .7, at(c - vec2(0., .8)).a)) * (1. - gr) * vec3(.2, .4, .8) * .6;
  col *= 1. - .35 * pow(length(f - .5) * 1.3, 2.);                  // vignette
  o = vec4(pow(col, vec3(.95)), 1.);
}`;

export function makeWater(canvas, W, H) {
  const gl = canvas.getContext('webgl2', { antialias: false });
  if (!gl) return null; // caller falls back to a plain backdrop
  const mk = (t, src) => { const sh = gl.createShader(t); gl.shaderSource(sh, src); gl.compileShader(sh); if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh)); return sh; };
  const P = gl.createProgram(); gl.attachShader(P, mk(gl.VERTEX_SHADER, VS)); gl.attachShader(P, mk(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(P); gl.useProgram(P);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
  for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
  const U = Object.fromEntries(['res', 'dim', 'x0', 'vw', 'y0', 'vh', 'time'].map((k) => [k, gl.getUniformLocation(P, k)]));
  const buf = new Uint8Array(W * H * 4);
  return {
    upload(tank) {
      for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) {
        const i = (y * W + x) * 4, ground = y >= tank.g[x];
        buf[i] = ground ? 255 : 0; buf[i + 1] = tank.rock[x] ? 255 : 0;
        buf[i + 2] = ground ? Math.min(255, tank.algae[x] * 25) : Math.min(255, tank.plankton[y * W + x] * 85);
        buf[i + 3] = y >= tank.surfY[x] ? 255 : 0;
      }
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    },
    draw(x0, vw, y0, vh, time) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(U.res, canvas.width, canvas.height); gl.uniform2f(U.dim, W, H);
      gl.uniform1f(U.x0, x0); gl.uniform1f(U.vw, vw); gl.uniform1f(U.y0, y0); gl.uniform1f(U.vh, vh); gl.uniform1f(U.time, time);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}
