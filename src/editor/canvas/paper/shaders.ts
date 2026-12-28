// What the drawing on the canvas and the slower one for pictures have in common

/** Two texels for each strip: its color and how far it is lifted, then how gray it is. */
export const STRIP = `
uniform highp sampler2D strips;
vec4 stripAt(float id, int part) {
  int i = int(id + 0.5) * 2 + part;
  return texelFetch(strips, ivec2(i % 256, i / 256), 0);
}`;

export const PLACED = `
uniform float high;
uniform float longer;
in vec2 tip;
vec3 placed(vec3 p, float lift) {
  return vec3(p.xy + tip * longer, p.z * high + lift);
}`;

export const OUTPUT = `
vec3 shown(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}`;

/** What paper looks like in some light. `at` is a place on it, in px of the design. Needs noise(). */
export const PAPER = `
uniform float core;
uniform vec3 aside;
vec3 paper(vec3 color, vec3 light, vec2 at, float edge, float isAside) {
  // The fibers show from close by only.
  float size = fwidth(at.x) + fwidth(at.y);
  float grain = (noise(at * vec2(2.2, 5.0)) + noise(at * vec2(6.0, 9.0)) - 1.0) * 0.09 * (1.0 - smoothstep(0.1, 0.7, size));
  vec3 own = mix(color, vec3(0.72), core * edge) * light * (1.0 + grain * (1.0 - edge));
  return mix(own, aside * dot(light, vec3(0.3333)) * 1.25, isAside);
}`;

export const TABLE_VERTEX = `
precision highp float;
in vec3 position;
uniform mat4 view, lens;
uniform float level, wide;
uniform vec4 around;
out vec2 vAt;
void main() {
  vec2 middle = (around.xy + around.zw) * 0.5;
  vAt = middle + position.xy * wide;
  gl_Position = lens * view * vec4(vAt, level, 1.0);
}`;

/** How large the lamp is, in radians from its middle */
export const LAMP_SPREAD = 0.17;
