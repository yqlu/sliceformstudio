import {
  AddEquation,
  BufferAttribute,
  BufferGeometry,
  type Camera,
  CustomBlending,
  DepthTexture,
  DoubleSide,
  FloatType,
  GLSL3,
  HalfFloatType,
  LessEqualCompare,
  LinearFilter,
  Matrix4,
  Mesh,
  OneFactor,
  PlaneGeometry,
  RawShaderMaterial,
  RedFormat,
  RGBAFormat,
  Scene,
  type Texture,
  type TextureDataType,
  UnsignedByteType,
  Vector2,
  Vector3,
  Vector4,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { GAIN, type Lamp, SKEW, THROUGH } from '../../../core/paper/paperLight.ts';
import type { PaperBox } from '../../../core/paper/paperModel.ts';
import { LAMP_SPREAD, OUTPUT, PAPER, PLACED, STRIP, TABLE_VERTEX } from './shaders.ts';
import { SHEEN, SURFACE } from './table.ts';

/** px of the picture of what the lamp sees, at most */
const SHADOW = 4096;
/**
 * How often a picture is drawn. With 256, 99% of its values are at most 2 of 255 away from a picture that was drawn 2048 times. With 64,
 * there are streaks. A slow graphics card draws it less often, so that nobody waits much longer than `WAIT`, in ms.
 */
const [PASSES, LEAST, WAIT] = [256, 96, 20_000];
/** Passes that a graphics card gets at once. In between, the page can do other things. */
const AT_ONCE = 8;

const STRAIGHT = `
uniform highp sampler2DShadow skyMap, lampMap;
uniform mat4 skyTo, lampTo;
uniform vec3 skyAt, lampAt;
uniform float skyGives, lampGives, grow;
float reaches(highp sampler2DShadow map, mat4 to, vec3 p) {
  vec3 q = (to * vec4(p, 1.0)).xyz;
  // Outside of what the lamp sees there is no paper.
  if (any(lessThan(q.xy, vec2(0.0))) || any(greaterThan(q.xy, vec2(1.0)))) return 1.0;
  return textureLod(map, vec3(q.xy, min(q.z, 1.0) - 0.00002), 0.0);
}
float fromSky(vec3 p, vec3 n) {
  float s = dot(n, skyAt);
  return s <= 0.0 ? 0.0 : skyGives * s * reaches(skyMap, skyTo, p + n * grow);
}
float fromLamp(vec3 p, vec3 n) {
  float l = dot(n, lampAt);
  return l <= 0.0 ? 0.0 : lampGives * l * reaches(lampMap, lampTo, p + n * grow);
}`;

const PAPER_VERTEX = `
precision highp float;
in vec3 position, indirect;
in float strip, along, edge;
uniform mat4 view, lens;
${STRIP}
${PLACED}
out vec3 vAt, vIndirect, vColor;
out vec2 vPaper;
out float vEdge, vAside, vLift;
flat out float vStrip;
void main() {
  vec4 look = stripAt(strip, 0);
  vAt = placed(position, look.a);
  gl_Position = lens * view * vec4(vAt, 1.0);
  vIndirect = indirect;
  vColor = look.rgb;
  vPaper = vec2(along, position.z * high);
  vEdge = edge;
  vAside = stripAt(strip, 1).r;
  vLift = look.a;
  vStrip = strip;
}`;

const PAPER_FRAGMENT = `
precision highp float;
in vec3 vAt, vIndirect, vColor;
in vec2 vPaper;
in float vEdge, vAside, vLift;
flat in float vStrip;
uniform float thickness;
uniform vec3 eye;
uniform vec2 toLamp;
out vec4 result;
${OUTPUT}
${PAPER}
${STRAIGHT}
void main() {
  vec3 n = normalize(cross(dFdx(vAt), dFdy(vAt)));
  if (dot(n, eye - vAt) < 0.0) n = -n;
  bool isWall = abs(n.z) < 0.5;
  bool isUp = vLift > 0.5;
  float skewed = isUp && isWall ? 1.0 + ${SKEW} * dot(toLamp, normalize(skyAt.xy)) : 1.0;
  float direct = skewed * fromSky(vAt, n) + fromLamp(vAt, n);
  // Some of the light on its other side shines through.
  if (isWall) {
    vec3 behind = vAt - n * thickness;
    direct += ${THROUGH} * (skewed * fromSky(behind, -n) + fromLamp(behind, -n));
  }
  vec3 light = direct * (isUp && isWall ? ${GAIN} : 1.0) + vIndirect;
  result = vec4(paper(vColor, light, vPaper + vStrip * 17.0, vEdge, vAside), 1.0);
}`;

/** The paper as the table reflects it. The rougher the stone, the more it is moved each time, but not where it touches the table. */
const MIRROR_VERTEX = `
precision highp float;
in vec3 position, light, aloft;
in float strip;
uniform mat4 view, lens;
uniform float risen, level;
uniform vec2 facet;
uniform vec3 aside;
${STRIP}
${PLACED}
out vec3 vGiven;
void main() {
  vec4 look = stripAt(strip, 0);
  vec3 p = placed(position, look.a);
  float up = p.z - level;
  gl_Position = lens * view * vec4(p.xy - 2.0 * facet * up, level - up, 1.0);
  vec3 own = mix(light, aloft, risen);
  vGiven = mix(look.rgb * own, aside * dot(own, vec3(0.3333)) * 1.25, stripAt(strip, 1).r);
}`;
const MIRROR_FRAGMENT = `
precision highp float;
in vec3 vGiven;
out vec4 result;
void main() { result = vec4(vGiven, 1.0); }`;

const TABLE_FRAGMENT = `
precision highp float;
in vec2 vAt;
uniform sampler2D bounce, mirror;
uniform vec4 around;
uniform vec3 room, eye, backdrop;
uniform vec2 toLamp;
uniform float rim, level, lampShare, glare, wide;
out vec4 result;
${OUTPUT}
${SURFACE}
${SHEEN}
${STRAIGHT}
void main() {
  vec3 at = vec3(vAt, level);
  vec3 facing;
  vec3 color = surface(vAt, length(fwidth(vAt)), facing);
  vec2 toRim = min(vAt - around.xy, around.zw - vAt);
  vec2 uv = (vAt - around.xy) / (around.zw - around.xy);
  vec3 given = texture(bounce, clamp(uv, 0.0, 1.0)).rgb * smoothstep(0.0, rim, min(toRim.x, toRim.y));
  vec3 up = vec3(0.0, 0.0, 1.0);
  float lit = reaches(lampMap, lampTo, at + up * grow);
  float direct =
    skyGives * max(0.0, dot(facing, skyAt)) * reaches(skyMap, skyTo, at + up * grow) +
    lampGives * max(0.0, dot(facing, lampAt)) * lit;
  vec3 to = normalize(eye - at);
  float share = mirrored(max(to.z, 0.02));
  vec4 paper = texelFetch(mirror, ivec2(gl_FragCoord.xy), 0);
  vec3 reflected = mix(room * (1.0 + 0.4 * dot(-to.xy, toLamp)), paper.rgb, paper.a);
  reflected += sheen(to, lampAt, facing, glare * lampShare) * lit;
  vec3 seen = color * (1.0 - share) * (direct + given) + share * reflected;
  result = vec4(mix(seen, backdrop, distant(vAt, around, wide)), 1.0);
}`;

const CASTER_VERTEX = `
precision highp float;
in vec3 position;
uniform mat4 to;
void main() { gl_Position = vec4((to * vec4(position, 1.0)).xyz * 2.0 - 1.0, 1.0); }`;
const CASTER_FRAGMENT = `
precision highp float;
out vec4 result;
void main() { result = vec4(1.0); }`;

const FULL_VERTEX = `
precision highp float;
in vec3 position;
void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const ADD_FRAGMENT = `
precision highp float;
uniform highp sampler2D map;
uniform float share;
out vec4 result;
void main() { result = texelFetch(map, ivec2(gl_FragCoord.xy), 0) * share; }`;
/** Neighbors are rounded up and down at random, so that soft shade has no steps. */
const DONE_FRAGMENT = `
precision highp float;
uniform highp sampler2D map;
uniform vec2 offset;
out vec4 result;
${OUTPUT}
void main() {
  vec3 c = shown(texelFetch(map, ivec2(gl_FragCoord.xy), 0).rgb);
  result = vec4(c + (hash(gl_FragCoord.xy + offset) - 0.5) / 255.0, 1.0);
}`;

/** What it draws, and with which parts of the drawing on the canvas */
export interface FineScene {
  readonly webgl: WebGLRenderer;
  readonly camera: Camera;
  readonly geometry: BufferGeometry;
  /** Those of the canvas. Its next frame sets the ones of the camera again. */
  readonly uniforms: Record<string, { value: unknown }> & {
    readonly view: { readonly value: Matrix4 };
    readonly lens: { readonly value: Matrix4 };
    readonly eye: { readonly value: Vector3 };
    readonly backdrop: { readonly value: Vector3 };
    readonly spread: { readonly value: number };
  };
  readonly table: BufferGeometry;
  /** The light that paper gives to the table, for the place that `around` says */
  readonly bounce: Texture;
  /** Corners of triangles, for the shade */
  readonly casters: { readonly corners: Float32Array; readonly indices: Uint32Array };
  readonly box: PaperBox;
  /** How high the highest paper is */
  readonly top: number;
  readonly thickness: number;
  readonly lamp: Lamp;
  /** How large the lamp is, in radians from its middle, if it isn't the one of the canvas */
  readonly lampSpread?: number;
  /** How far below the paper the table is, see PaperRenderer.setHeight */
  readonly below?: number;
}

/** A part of a picture, and what the camera sees there */
export interface FinePart {
  readonly view: Matrix4;
  readonly lens: Matrix4;
  readonly width: number;
  readonly height: number;
  /** px from the left and from below, in the whole picture */
  readonly offset: readonly [number, number];
}

interface Shade {
  readonly target: WebGLRenderTarget;
  readonly to: Matrix4;
}

/**
 * Draws a picture that may take seconds. Each time, one point of the sky and one of the lamp give light to all of it with a sharp
 * shade, the camera moves by a part of a px, and the table is turned a bit. The mean of all is a picture with soft shade in each px.
 */
export class FinePicture {
  readonly #scene: FineScene;
  readonly #drawn = new Scene();
  readonly #mirrored = new Scene();
  readonly #casters = new Scene();
  readonly #full = new Scene();
  readonly #fullMesh: Mesh<BufferGeometry, RawShaderMaterial>;
  readonly #add: RawShaderMaterial;
  readonly #done: RawShaderMaterial;
  readonly #caster: RawShaderMaterial;
  readonly #sky: Shade;
  readonly #sun: Shade;
  readonly #own;
  readonly #disposed: { dispose: () => void }[] = [];

  constructor(scene: FineScene) {
    this.#scene = scene;
    const { webgl, uniforms, geometry, table, casters } = scene;
    const size = Math.min(SHADOW, webgl.capabilities.maxTextureSize);
    const shade = (): Shade => {
      const depthTexture = new DepthTexture(size, size, FloatType);
      depthTexture.compareFunction = LessEqualCompare;
      depthTexture.minFilter = depthTexture.magFilter = LinearFilter;
      // It needs some color too, but as little as possible.
      const target = new WebGLRenderTarget(size, size, { depthTexture, format: RedFormat });
      this.#disposed.push(target, depthTexture);
      return { target, to: new Matrix4() };
    };
    [this.#sky, this.#sun] = [shade(), shade()];
    this.#own = {
      skyMap: { value: this.#sky.target.depthTexture },
      lampMap: { value: this.#sun.target.depthTexture },
      skyTo: { value: this.#sky.to },
      lampTo: { value: this.#sun.to },
      skyAt: { value: new Vector3() },
      lampAt: { value: new Vector3() },
      skyGives: { value: 2 * (1 - scene.lamp.share) },
      lampGives: { value: scene.lamp.share / Math.sin(scene.lamp.up) },
      grow: { value: 0.3 },
      thickness: { value: scene.thickness },
      facet: { value: new Vector2() },
      bounce: { value: scene.bounce },
      mirror: { value: null as Texture | null },
    };
    const all = { ...uniforms, ...this.#own };
    const material = (
      vertexShader: string,
      fragmentShader: string,
      own: Record<string, { value: unknown }>,
    ) => {
      const one = new RawShaderMaterial({
        glslVersion: GLSL3,
        vertexShader,
        fragmentShader,
        uniforms: own,
        side: DoubleSide,
      });
      this.#disposed.push(one);
      return one;
    };
    const mesh = (to: Scene, shape: BufferGeometry, look: RawShaderMaterial) => {
      const one = new Mesh(shape, look);
      one.frustumCulled = false;
      to.add(one);
      return one;
    };
    mesh(this.#drawn, table, material(TABLE_VERTEX, TABLE_FRAGMENT, all));
    mesh(this.#drawn, geometry, material(PAPER_VERTEX, PAPER_FRAGMENT, all));
    mesh(this.#mirrored, geometry, material(MIRROR_VERTEX, MIRROR_FRAGMENT, all));
    this.#caster = material(CASTER_VERTEX, CASTER_FRAGMENT, { to: { value: new Matrix4() } });
    this.#caster.colorWrite = false;
    const solid = new BufferGeometry();
    solid.setAttribute('position', new BufferAttribute(casters.corners, 3));
    solid.setIndex(new BufferAttribute(casters.indices, 1));
    mesh(this.#casters, solid, this.#caster);
    this.#add = material(FULL_VERTEX, ADD_FRAGMENT, { map: { value: null }, share: { value: 1 } });
    Object.assign(this.#add, {
      blending: CustomBlending,
      blendEquation: AddEquation,
      blendSrc: OneFactor,
      blendDst: OneFactor,
      depthTest: false,
      depthWrite: false,
      transparent: true,
    });
    this.#done = material(FULL_VERTEX, DONE_FRAGMENT, {
      map: { value: null },
      offset: { value: new Vector2() },
    });
    this.#done.depthTest = false;
    const plane = new PlaneGeometry(2, 2);
    this.#fullMesh = mesh(this.#full, plane, this.#add);
    this.#disposed.push(solid, plane);
  }

  destroy(): void {
    for (const one of this.#disposed) one.dispose();
  }

  /** How often a picture with so many px can be drawn. All of its parts need the same number, or somebody could see where they meet. */
  async passesFor(part: FinePart, px: number, signal: AbortSignal): Promise<number> {
    // The first time, the graphics card also prepares what it needs.
    await this.pixels(part, 1, signal);
    const start = performance.now();
    await this.pixels(part, AT_ONCE, signal);
    const each = ((performance.now() - start) / AT_ONCE) * (px / (part.width * part.height));
    return Math.round(Math.min(PASSES, Math.max(LEAST, WAIT / each)));
  }

  /** px from the lowest row up. Throws if nobody wants them any more. */
  async pixels(
    { view, lens, width, height, offset }: FinePart,
    passes: number,
    signal: AbortSignal,
    onPass: () => void = () => {},
  ): Promise<Uint8Array> {
    const { webgl } = this.#scene;
    const target = (type: TextureDataType, depthBuffer: boolean) =>
      new WebGLRenderTarget(width, height, { type, format: RGBAFormat, depthBuffer });
    // Phones can't always add up numbers that are exact enough. Then soft shade has small steps.
    const isExact = webgl.extensions.has('EXT_float_blend') && webgl.extensions.has('EXT_color_buffer_float');
    const [one, mirror] = [target(HalfFloatType, true), target(HalfFloatType, true)];
    const sum = target(isExact ? FloatType : HalfFloatType, false);
    const done = target(UnsignedByteType, false);
    try {
      const eye = new Vector3().setFromMatrixPosition(view.clone().invert());
      const seen = this.#seenBy(view, lens, eye);
      webgl.setRenderTarget(sum);
      webgl.setClearColor(0x000000, 0);
      webgl.clear();
      for (let i = 0; i < passes; i++) {
        this.#aim(i, passes, seen);
        // Over a bit more than a px, for edges as soft as those of a lens
        const [x, y] = [tent((i * 0.7548776662 + 0.5) % 1) * 0.8, tent((i * 0.5698402909 + 0.5) % 1) * 0.8];
        const moved = new Matrix4().makeTranslation((2 * x) / width, (2 * y) / height, 0).multiply(lens);
        this.#pass(view, moved, eye, one, mirror);
        this.#paint(sum, this.#add, { map: one.texture, share: 1 / passes });
        onPass();
        if (i % AT_ONCE === AT_ONCE - 1) await this.#rest();
        signal.throwIfAborted();
      }
      this.#paint(done, this.#done, { map: sum.texture, offset: new Vector2(...offset) });
      const values = new Uint8Array(width * height * 4);
      webgl.readRenderTargetPixels(done, 0, 0, width, height, values);
      if (webgl.getContext().isContextLost()) throw new Error('The graphics card was taken away');
      return values;
    } finally {
      for (const each of [one, mirror, sum, done]) each.dispose();
    }
  }

  /** Sets all of it anew each time, because the canvas may be drawn in between. */
  #pass(
    view: Matrix4,
    lens: Matrix4,
    eye: Vector3,
    into: WebGLRenderTarget,
    mirror: WebGLRenderTarget,
  ): void {
    const { webgl, uniforms, camera } = this.#scene;
    uniforms.view.value.copy(view);
    uniforms.lens.value.copy(lens);
    uniforms.eye.value.copy(eye);
    // Nothing may draw into a picture that it reads.
    this.#own.mirror.value = null;
    webgl.setRenderTarget(mirror);
    webgl.setClearColor(0x000000, 0);
    webgl.clear();
    webgl.render(this.#mirrored, camera);
    this.#own.mirror.value = mirror.texture;
    webgl.setRenderTarget(into);
    const { x, y, z } = uniforms.backdrop.value;
    webgl.state.buffers.color.setClear(x, y, z, 1, false);
    webgl.clear();
    webgl.render(this.#drawn, camera);
  }

  #paint(to: WebGLRenderTarget, look: RawShaderMaterial, values: Record<string, unknown>): void {
    const { webgl, camera } = this.#scene;
    for (const [name, value] of Object.entries(values)) {
      const uniform = look.uniforms[name];
      if (uniform) uniform.value = value;
    }
    this.#fullMesh.material = look;
    webgl.setRenderTarget(to);
    webgl.render(this.#full, camera);
  }

  /** Until the graphics card is done with what it has */
  async #rest(): Promise<void> {
    const gl = this.#scene.webgl.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    if (!sync) return;
    do await nextTask();
    while (gl.clientWaitSync(sync, 0, 0) === gl.TIMEOUT_EXPIRED && !gl.isContextLost());
    gl.deleteSync(sync);
  }

  /** Points of sky, lamp and stone for one pass. Each of them is spread evenly by itself, and they have nothing to do with each other. */
  #aim(i: number, passes: number, seen: readonly Vector3[]): void {
    const { up, around } = this.#scene.lamp;
    const spread = this.#scene.lampSpread ?? LAMP_SPREAD;
    const own = this.#own;
    // All directions above the table are equally likely.
    const z = (i + 0.5) / passes;
    const flat = Math.sqrt(1 - z * z);
    own.skyAt.value.set(flat * Math.cos(i * 2.399963), flat * Math.sin(i * 2.399963), z);
    const radius = Math.sqrt((i * 0.8191725134 + 0.5) % 1);
    const turn = 2 * Math.PI * ((i * 0.6710436067 + 0.5) % 1);
    const [a, u] = [
      around + (radius * Math.cos(turn) * spread) / Math.cos(up),
      up + radius * Math.sin(turn) * spread,
    ];
    own.lampAt.value.set(Math.cos(u) * Math.cos(a), Math.cos(u) * Math.sin(a), Math.sin(u));
    // As steep as the grains of a stone this rough are
    const share = Math.min(0.93, (i * 0.8566748838 + 0.5) % 1);
    const steep = this.#scene.uniforms.spread.value * Math.sqrt(share / (1 - share));
    const turned = 2 * Math.PI * ((i * 0.7338918566 + 0.5) % 1);
    own.facet.value.set(steep * Math.cos(turned), steep * Math.sin(turned));
    const shift = [(i * 0.6180339887) % 1, (i * 0.7548776662) % 1] as const;
    const px = Math.max(
      this.#shade(this.#sky, own.skyAt.value, seen, shift),
      this.#shade(this.#sun, own.lampAt.value, seen, shift),
    );
    // So far in front of the paper that it doesn't keep the light off itself
    own.grow.value = Math.min(0.6, 0.02 + 1.2 * px);
  }

  /** What can be seen from there of the paper that matters. Returns how large a px of that is. */
  #shade(
    { target, to }: Shade,
    from: Vector3,
    seen: readonly Vector3[],
    shift: readonly [number, number],
  ): number {
    const { webgl, camera, box, top } = this.#scene;
    const right = new Vector3(-from.y, from.x, 0).normalize();
    const up = from.clone().cross(right);
    const extent = (all: readonly Vector3[], along: Vector3) => {
      const far = all.map((place) => place.dot(along));
      return [Math.min(...far), Math.max(...far)] as const;
    };
    const paper = cornersOf(box, 0, top);
    const window = [right, up].map((along) => {
      const [a, b] = [extent(paper, along), extent(seen, along)];
      const [low, high] = [Math.max(a[0], b[0]) - 1, Math.min(a[1], b[1]) + 1];
      return high > low ? ([low, high] as const) : ([low, low + 1] as const);
    });
    const [across, upward] = window as [readonly [number, number], readonly [number, number]];
    const px = Math.max(across[1] - across[0], upward[1] - upward[0]) / target.width;
    const [near, far] = extent(paper, from.clone().negate());
    const depth = far - near + 2;
    const row = (along: Vector3, [low, high]: readonly [number, number], move: number) => {
      const size = high - low + 2 * px;
      return [along.x / size, along.y / size, along.z / size, (px * (1 + move - 0.5) - low) / size] as const;
    };
    to.set(
      ...row(right, across, shift[0]),
      ...row(up, upward, shift[1]),
      ...([-from.x / depth, -from.y / depth, -from.z / depth, (1 - near) / depth] as const),
      ...([0, 0, 0, 1] as const),
    );
    const uniform = this.#caster.uniforms.to;
    if (uniform) uniform.value = to;
    webgl.setRenderTarget(target);
    webgl.clear();
    webgl.render(this.#casters, camera);
    return px;
  }

  /** Corners around all that a camera sees of paper and table, as far as the paper can throw shade there */
  #seenBy(view: Matrix4, lens: Matrix4, eye: Vector3): readonly Vector3[] {
    const { box, top, below = 0 } = this.#scene;
    const reach = 40 * top + 4 * below;
    const wide = {
      left: box.left - reach,
      right: box.right + reach,
      bottom: box.bottom - reach,
      top: box.top + reach,
    };
    const back = lens.clone().multiply(view).invert();
    const [xs, ys]: [number[], number[]] = [[], []];
    for (const x of [-1, 1]) {
      for (const y of [-1, 1]) {
        const along = new Vector4(x, y, 0.5, 1).applyMatrix4(back);
        const ray = new Vector3(along.x, along.y, along.z).divideScalar(along.w).sub(eye).normalize();
        for (const z of [-below, top]) {
          const far = (z - eye.z) / ray.z;
          const isThere = far > 0 && far < 1e6;
          const place = eye.clone().addScaledVector(ray, isThere ? far : 1e6);
          xs.push(place.x);
          ys.push(place.y);
        }
      }
    }
    const within = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
    return cornersOf(
      {
        left: within(Math.min(...xs), wide.left, wide.right),
        right: within(Math.max(...xs), wide.left, wide.right),
        bottom: within(Math.min(...ys), wide.bottom, wide.top),
        top: within(Math.max(...ys), wide.bottom, wide.top),
      },
      -below,
      top,
    );
  }
}

const cornersOf = ({ left, right, bottom, top }: PaperBox, low: number, high: number): readonly Vector3[] =>
  [left, right].flatMap((x) => [bottom, top].flatMap((y) => [low, high].map((z) => new Vector3(x, y, z))));
/** From −1 to 1, and most of them close to 0 */
const tent = (share: number): number =>
  share < 0.5 ? Math.sqrt(2 * share) - 1 : 1 - Math.sqrt(2 - 2 * share);
/** Without the 4 ms that browsers wait for a timer in a timer */
const nextTask = (): Promise<void> =>
  new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(null);
  });
