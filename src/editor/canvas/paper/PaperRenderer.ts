import {
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  DoubleSide,
  FloatType,
  GLSL3,
  Matrix4,
  Mesh,
  RawShaderMaterial,
  RGBAFormat,
  Scene,
  Camera as SceneCamera,
  Vector3,
  WebGLRenderer,
} from 'three';
import type { Rgb } from '../../../core/paper/paperLight.ts';
import type { PaperMesh } from '../../../core/paper/paperModel.ts';

/** Two texels for each strip: its color and how far it is lifted, then how gray it is. */
const STRIP = `
uniform highp sampler2D strips;
vec4 stripAt(float id, int part) {
  int i = int(id + 0.5) * 2 + part;
  return texelFetch(strips, ivec2(i % 256, i / 256), 0);
}`;

const PLACED = `
uniform float high;
uniform float longer;
in vec2 tip;
vec3 placed(vec3 p, float lift) {
  return vec3(p.xy + tip * longer, p.z * high + lift);
}`;

const PAPER_VERTEX = `
precision highp float;
in vec3 position;
in float strip, along, edge, free;
uniform mat4 view, lens;
${STRIP}
${PLACED}
out vec3 vColor;
out vec2 vPaper;
out float vLight, vEdge, vAside;
flat out float vStrip;
void main() {
  vec4 look = stripAt(strip, 0);
  vec4 more = stripAt(strip, 1);
  vec3 p = placed(position, look.a);
  gl_Position = lens * view * vec4(p, 1.0);
  vLight = free;
  vColor = look.rgb;
  vPaper = vec2(along, position.z * high);
  vEdge = edge;
  vAside = more.r;
  vStrip = strip;
}`;

const OUTPUT = `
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

const PAPER_FRAGMENT = `
precision highp float;
in vec3 vColor;
in vec2 vPaper;
in float vLight, vEdge, vAside;
flat in float vStrip;
uniform float core;
uniform vec3 aside;
out vec4 result;
${OUTPUT}
void main() {
  // The fibers show from close by only.
  vec2 at = vPaper + vStrip * 17.0;
  float size = fwidth(at.x) + fwidth(at.y);
  float grain = (noise(at * vec2(2.2, 5.0)) + noise(at * vec2(6.0, 9.0)) - 1.0) * 0.09 * (1.0 - smoothstep(0.1, 0.7, size));
  vec3 paper = mix(vColor, vec3(0.72), core * vEdge);
  vec3 c = paper * vLight * (1.0 + grain * (1.0 - vEdge));
  c = mix(c, aside * vLight * 1.25, vAside);
  result = vec4(shown(c), 1.0);
}`;

export class PaperRenderer {
  readonly #webgl: WebGLRenderer;
  readonly #scene = new Scene();
  readonly #camera = new SceneCamera();
  readonly #uniforms = {
    ...{ view: { value: new Matrix4() }, lens: { value: new Matrix4() } },
    ...{
      strips: { value: null as DataTexture | null },
      high: { value: 1 },
    },
    ...{
      core: { value: 0.35 },
      aside: { value: new Vector3(1, 1, 1) },
    },
    longer: { value: 0 },
  };
  readonly #mesh: Mesh<BufferGeometry, RawShaderMaterial>;
  #table: Rgb = [1, 1, 1];
  #look = new Float32Array(0);

  constructor(canvas: HTMLCanvasElement) {
    this.#webgl = new WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.#webgl.autoClear = false;
    const paper = new RawShaderMaterial({
      ...{ glslVersion: GLSL3, vertexShader: PAPER_VERTEX, fragmentShader: PAPER_FRAGMENT },
      uniforms: this.#uniforms,
      side: DoubleSide,
    });
    this.#mesh = new Mesh(new BufferGeometry(), paper);
    this.#mesh.frustumCulled = false;
    this.#scene.add(this.#mesh);
  }

  /** `free` is the light on each corner. */
  setMesh(mesh: PaperMesh, free: Float32Array): void {
    const geometry = new BufferGeometry();
    const add = (name: string, values: Float32Array, size: number) =>
      geometry.setAttribute(name, new BufferAttribute(values, size));
    add('position', mesh.positions, 3);
    add('strip', mesh.strip, 1);
    add('along', mesh.along, 1);
    add('tip', mesh.tips, 2);
    add('edge', mesh.edge, 1);
    add('free', free, 1);
    geometry.setIndex(new BufferAttribute(mesh.indices, 1));
    this.#mesh.geometry.dispose();
    this.#mesh.geometry = geometry;
    const rows = Math.ceil((mesh.stripCount * 2) / 256) || 1;
    this.#look = new Float32Array(256 * rows * 4);
    this.#uniforms.strips.value?.dispose();
    const texture = new DataTexture(this.#look, 256, rows, RGBAFormat, FloatType);
    texture.needsUpdate = true;
    this.#uniforms.strips.value = texture;
  }

  setLight(free: Float32Array): void {
    const attribute = this.#mesh.geometry.getAttribute('free');
    if (!(attribute instanceof BufferAttribute)) return;
    attribute.copyArray(free);
    attribute.needsUpdate = true;
  }

  setHeight(height: number): void {
    this.#uniforms.high.value = height;
  }

  /** How much longer extended ends are than in the mesh, as a part of their length there. The rest of the paper stays as it is. */
  setLonger(longer: number): void {
    this.#uniforms.longer.value = longer;
  }

  setTable(color: Rgb): void {
    this.#table = color;
  }

  /** What strips look like that it isn’t about right now */
  setAside(color: Rgb): void {
    this.#uniforms.aside.value.set(...color);
  }

  setCore(core: number): void {
    this.#uniforms.core.value = core;
  }

  setStrip(id: number, color: Rgb, lift: number, aside: number): void {
    this.#look.set([...color, lift, aside, 0, 0, 0], id * 8);
    const texture = this.#uniforms.strips.value;
    if (texture) texture.needsUpdate = true;
  }

  destroy(): void {
    this.#uniforms.strips.value?.dispose();
    this.#mesh.geometry.dispose();
    this.#webgl.dispose();
    // Browsers only allow some of them at a time.
    this.#webgl.forceContextLoss();
  }

  /** px on the page */
  setSize(width: number, height: number): void {
    this.#webgl.setPixelRatio(Math.min(2, devicePixelRatio));
    this.#webgl.setSize(width, height, false);
  }

  setCamera(view: Matrix4, lens: Matrix4): void {
    this.#uniforms.view.value.copy(view);
    this.#uniforms.lens.value.copy(lens);
  }

  render(): void {
    const renderer = this.#webgl;
    const [red, green, blue] = this.#table;
    renderer.setClearColor(0x000000, 1);
    const shown = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
    renderer.state.buffers.color.setClear(shown(red), shown(green), shown(blue), 1, false);
    renderer.clear();
    renderer.render(this.#scene, this.#camera);
  }
}
