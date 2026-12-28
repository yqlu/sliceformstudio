import type { Rgb } from '../../../core/paper/paperLight.ts';
import iron from './tables/iron.avif?url';
import ironBumps from './tables/iron-bumps.avif?url';
import marble from './tables/marble.avif?url';

/**
 * What the paper stands on. The pictures are “Marble 100” and “Iron 1” from sharetextures.com (CC0) in 2K. They are AVIF with 4:4:4,
 * because with colors at half of the size, as in WebP, the bumps of the iron are gone.
 */
export interface Table {
  /** The address of its picture, which goes on at its edges */
  readonly picture: string;
  /** Which way each px of that looks: x to the right as red, y to the top as green, z up as blue. null if it is flat. */
  readonly bumps: string | null;
  /** The mean of the picture, as light */
  readonly mean: Rgb;
  /** How bright it is here, as a part of how bright it is in the picture. On a dark table, red and purple paper needs a darker one. */
  readonly brightness: number;
  /** How far its reflections are spread. Metal is smoother than honed stone. */
  readonly spread: number;
}

export const TABLES: { readonly light: Table; readonly dark: Table } = {
  light: { picture: marble, bumps: null, mean: [0.767, 0.773, 0.767], brightness: 1, spread: 0.22 },
  dark: { picture: iron, bumps: ironBumps, mean: [0.038, 0.038, 0.042], brightness: 0.6, spread: 0.14 },
};

/** px of the design that a picture covers: four times as many as designs of the gallery are wide, which is 690 on average. */
const COVERS = 2800;
/** What it reflects like a very dull mirror if somebody looks straight down, from 0 to 1 */
const REFLECTS = 0.042;

export const colorOf = ({ mean, brightness }: Table): Rgb => [
  mean[0] * brightness,
  mean[1] * brightness,
  mean[2] * brightness,
];
/** The color that paper beside it gets back from it, on average */
export function shineOf(table: Table): Rgb {
  const [red, green, blue] = colorOf(table);
  const more = 0.7 * REFLECTS;
  return [red + more, green + more, blue + more];
}

/** What a place on the table looks like: its color, and which way it faces. Needs noise(). */
export const SURFACE = `
uniform sampler2D picture, bumps;
uniform vec3 plain;
uniform float brightness, pictured;
/** Noise that isn't there once it would be smaller than a px */
float fine(vec2 p, float size, float perPx) {
  float seen = 1.0 - smoothstep(0.25, 0.7, size * perPx);
  return seen == 0.0 ? 0.5 : mix(0.5, noise(p * perPx), seen);
}
vec3 surface(vec2 p, float size, out vec3 facing) {
  vec2 uv = p / ${COVERS.toFixed(1)};
  facing = normalize(vec3((texture(bumps, uv).xy * 2.0 - 1.0) * pictured, 1.0));
  // From close by, px of the picture are blurred. Grains that are smaller than them hide that.
  float grains = 1.0 + 0.1 * (fine(p, size, 1.3) - 0.5) + 0.08 * (fine(p + 9.0, size, 3.1) - 0.5);
  return mix(plain, texture(picture, uv).rgb * brightness, pictured) * grains;
}`;

/** The room and a sheen of the lamp in it. It is so rough that nothing else is left of what it reflects. */
export const SHEEN = `
uniform float spread;
const float ROUGH = 0.36;
/** The part of the light that it reflects. Seen from the side, that is more. */
float mirrored(float facing) { return ${REFLECTS} + (1.0 - ROUGH - ${REFLECTS}) * pow(1.0 - facing, 5.0); }
float sheen(vec3 to, vec3 lamp, vec3 facing, float glare) {
  float high = max(to.z, 0.02);
  vec3 between = normalize(lamp + to);
  vec2 off = between.xy - facing.xy * between.z;
  float bell = dot(off, off) / (spread * spread) + between.z * between.z;
  float seen = 0.5 / mix(2.0 * lamp.z * high, lamp.z + high, ROUGH);
  return min(glare * seen / (spread * spread * bell * bell), 6.0);
}
/** From how far away on it fades into the backdrop, so that nobody sees where it ends */
float distant(vec2 at, vec4 around, float wide) {
  return smoothstep(0.35, 0.95, length(at - (around.xy + around.zw) * 0.5) / wide);
}`;

/** `output` has noise() and shown(). */
export const tableFragment = (output: string): string => `
precision highp float;
in vec2 vAt;
uniform sampler2D map;
uniform vec4 around;
uniform vec3 room, eye, backdrop;
uniform vec2 toLamp;
uniform float rim, shade, level, lampUp, lampShare, glare, wide;
out vec4 result;
${output}
${SURFACE}
${SHEEN}
void main() {
  vec2 uv = (vAt - around.xy) / (around.zw - around.xy);
  // Shade gets weaker all the way to where the texture ends, so that nobody sees where that is.
  vec2 toRim = min(vAt - around.xy, around.zw - vAt);
  float inside = smoothstep(0.0, rim, min(toRim.x, toRim.y));
  // What 160 directions add up to is rounded, up or down with the graphics card. Corners are in the open.
  vec3 open = max(vec3(0.95), max(texture(map, vec2(0.0)).rgb, texture(map, vec2(1.0)).rgb));
  vec3 light = mix(vec3(1.0), texture(map, clamp(uv, 0.0, 1.0)).rgb / open, inside * shade);
  float bright = dot(light, vec3(0.3333));

  vec3 facing;
  vec3 color = surface(vAt, length(fwidth(vAt)), facing);
  vec3 lamp = vec3(cos(lampUp) * toLamp, sin(lampUp));
  float lit = smoothstep(0.35, 0.95, bright);
  light *= mix(1.0, max(0.0, dot(facing, lamp)) / lamp.z, lampShare * lit);

  vec3 to = normalize(eye - vec3(vAt, level));
  float share = mirrored(max(to.z, 0.02));
  // The room is brighter on the side of the lamp, and where the lamp doesn't get to, it can't be reflected either.
  vec3 reflected = room * (1.0 + 0.4 * dot(-to.xy, toLamp)) + sheen(to, lamp, facing, glare * lampShare) * lit;
  reflected *= mix(1.0, bright, 0.2);
  vec3 seen = color * (1.0 - share) * light + share * reflected;
  result = vec4(shown(mix(seen, backdrop, distant(vAt, around, wide))), 1.0);
}`;
