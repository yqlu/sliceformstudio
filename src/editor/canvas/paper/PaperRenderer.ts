import {
  AddEquation,
  BufferAttribute,
  BufferGeometry,
  CustomBlending,
  DataTexture,
  DoubleSide,
  DynamicDrawUsage,
  FloatType,
  GLSL3,
  HalfFloatType,
  LinearFilter,
  Matrix4,
  Mesh,
  OneFactor,
  PlaneGeometry,
  RawShaderMaterial,
  RGBAFormat,
  Scene,
  Camera as SceneCamera,
  type Texture,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import type { Lamp, Rgb } from '../../../core/paper/paperLight.ts';
import type { PaperBox, PaperMesh } from '../../../core/paper/paperModel.ts';
import { FinePicture, type FineScene } from './FinePicture.ts';
import { LAMP_SPREAD, OUTPUT, PAPER, PLACED, STRIP, TABLE_VERTEX } from './shaders.ts';
import { colorOf, type Table, tableFragment } from './table.ts';
import { loadTable, type TablePictures } from './tablePictures.ts';

const PAPER_VERTEX = `
precision highp float;
in vec3 position;
in float strip, along, edge, free;
in vec3 light, aloft;
uniform mat4 view, lens;
uniform float lit, risen;
${STRIP}
${PLACED}
out vec3 vLight, vColor;
out vec2 vPaper;
out float vEdge, vAside;
flat out float vStrip;
void main() {
  vec4 look = stripAt(strip, 0);
  vec4 more = stripAt(strip, 1);
  vec3 p = placed(position, look.a);
  gl_Position = lens * view * vec4(p, 1.0);
  vLight = mix(vec3(free), mix(light, aloft, risen), lit);
  vColor = look.rgb;
  vPaper = vec2(along, position.z * high);
  vEdge = edge;
  vAside = more.r;
  vStrip = strip;
}`;

const PAPER_FRAGMENT = `
precision highp float;
in vec3 vLight, vColor;
in vec2 vPaper;
in float vEdge, vAside;
flat in float vStrip;
out vec4 result;
${OUTPUT}
${PAPER}
void main() {
  result = vec4(shown(paper(vColor, vLight, vPaper + vStrip * 17.0, vEdge, vAside)), 1.0);
}`;

/** The table as light from one direction sees it: each part of a wall is where its shadow falls. */
const SHADOW_VERTEX = `
precision highp float;
in vec3 position;
in float strip, edge;
in vec3 light, aloft;
uniform float risen;
uniform vec4 next;
uniform vec2 slope, nudge;
uniform float tallest, below;
uniform vec3 aside;
${STRIP}
${PLACED}
out vec3 vGiven;
void main() {
  vec4 look = stripAt(strip, 0);
  vec3 p = placed(position, look.a);
  float z = p.z + below;
  // Paper high above the table would need far more samples for a soft shadow. So it casts one as if it was lower.
  float most = high * 2.5;
  float upper = high + below;
  z = z < upper ? z : upper + most * (1.0 - exp(-(z - upper) / most));
  vec2 at = p.xy - slope * z;
  vec2 uv = (at - next.xy) / (next.zw - next.xy);
  // As gray as the paper itself, or the table would still have the colors of strips that have lost them. But with all of its light,
  // also while that fades in, or the shade would have to be drawn again after it.
  vec3 own = mix(light, aloft, risen);
  vGiven = mix(look.rgb * own, aside * dot(own, vec3(0.3333)) * 1.25, stripAt(strip, 1).r);
  gl_Position = vec4(uv * 2.0 - 1.0 + nudge, clamp(z / tallest, 0.0, 1.0) * 1.9 - 0.95, 1.0);
}`;

const SHADOW_FRAGMENT = `
precision highp float;
in vec3 vGiven;
uniform float gives;
out vec4 result;
void main() { result = vec4(vGiven * gives, 1.0); }`;

const COPY_VERTEX = `
precision highp float;
in vec3 position;
out vec2 vUv;
void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const COPY_FRAGMENT = `
precision highp float;
in vec2 vUv;
uniform sampler2D map;
uniform float share;
out vec4 result;
void main() { result = vec4(texture(map, vUv).rgb * share, 1.0); }`;

const SKY_SAMPLES = 96;
const LAMP_SAMPLES = 64;
/** Directions for each frame at most. A computer can draw them while something moves, and a phone takes up to 0.1 s for them. */
const PER_FRAME = 20;

/** What browsers and systems call it if there is no graphics card, and the processor draws */
const PROCESSOR = /swiftshader|llvmpipe|softpipe|basic render|software/i;

export class PaperRenderer {
  /** One picture can take seconds then, and all of the browser waits for it. */
  readonly isSlow: boolean;
  readonly #webgl: WebGLRenderer;
  readonly #scene = new Scene();
  readonly #shadowScene = new Scene();
  readonly #copyScene = new Scene();
  readonly #camera = new SceneCamera();
  readonly #uniforms = {
    ...{ view: { value: new Matrix4() }, lens: { value: new Matrix4() } },
    ...{
      strips: { value: null as DataTexture | null },
      high: { value: 1 },
      level: { value: -1 },
      wide: { value: 1 },
      tallest: { value: 1 },
      below: { value: 0 },
    },
    ...{
      core: { value: 0.08 },
      aside: { value: new Vector3(1, 1, 1) },
    },
    ...{
      around: { value: new Vector4() },
      next: { value: new Vector4() },
      picture: { value: null as Texture | null },
      bumps: { value: null as Texture | null },
      plain: { value: new Vector3() },
      brightness: { value: 1 },
      spread: { value: 0.2 },
      pictured: { value: 0 },
      backdrop: { value: new Vector3() },
      eye: { value: new Vector3() },
      lampUp: { value: 1 },
      lampShare: { value: 0.4 },
      room: { value: new Vector3(1, 1, 1) },
      glare: { value: 0.3 },
      toLamp: { value: new Vector2(1, 0) },
    },
    ...{
      map: { value: null as WebGLRenderTarget['texture'] | null },
      slope: { value: new Vector2() },
      nudge: { value: new Vector2() },
      rim: { value: 1 },
      lit: { value: 0 },
      risen: { value: 0 },
      longer: { value: 0 },
      shade: { value: 0 },
      gives: { value: 1 },
    },
  };
  readonly #copyUniforms = {
    map: { value: null as WebGLRenderTarget['texture'] | null },
    share: { value: 1 },
  };
  readonly #mesh: Mesh<BufferGeometry, RawShaderMaterial>;
  readonly #shadowMesh: Mesh<BufferGeometry, RawShaderMaterial>;
  readonly #tableMesh: Mesh;
  #shadow: WebGLRenderTarget;
  #front: WebGLRenderTarget;
  #back: WebGLRenderTarget;
  /** What part of the table the next round of shade is for, in px of the design, and how wide its soft rim is */
  #region = { around: new Vector4(0, 0, 1, 1), rim: 1 };
  #roundRim = 1;
  #done = 0;
  #isStale = false;
  #bounce: WebGLRenderTarget | null = null;
  #lamp: Lamp = { around: 2, up: 0.9, share: 0.4 };
  #look = new Float32Array(0);
  readonly #loading = new AbortController();
  /** null as long as they are on their way */
  readonly #pictures = new Map<Table, TablePictures | null>();
  #table: Table | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.#webgl = new WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.#webgl.autoClear = false;
    const gl = this.#webgl.getContext();
    const name = String(gl.getParameter(gl.RENDERER));
    // Chromium and Safari only say it there, and Firefox complains if somebody asks there.
    const info = name.startsWith('WebKit') ? gl.getExtension('WEBGL_debug_renderer_info') : null;
    this.isSlow = PROCESSOR.test(info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : name);
    const material = (
      vertexShader: string,
      fragmentShader: string,
      uniforms: Record<string, { value: unknown }>,
    ) =>
      new RawShaderMaterial({ glslVersion: GLSL3, vertexShader, fragmentShader, uniforms, side: DoubleSide });
    const paper = material(PAPER_VERTEX, PAPER_FRAGMENT, this.#uniforms);
    this.#mesh = new Mesh(new BufferGeometry(), paper);
    this.#tableMesh = new Mesh(
      new PlaneGeometry(2, 2),
      material(TABLE_VERTEX, tableFragment(OUTPUT), this.#uniforms),
    );
    this.#shadowMesh = new Mesh(
      new BufferGeometry(),
      material(SHADOW_VERTEX, SHADOW_FRAGMENT, this.#uniforms),
    );
    const copy = material(COPY_VERTEX, COPY_FRAGMENT, this.#copyUniforms);
    Object.assign(copy, {
      blending: CustomBlending,
      blendEquation: AddEquation,
      blendSrc: OneFactor,
      blendDst: OneFactor,
      depthTest: false,
      depthWrite: false,
      transparent: true,
    });
    const copyMesh = new Mesh(new PlaneGeometry(2, 2), copy);
    for (const mesh of [this.#mesh, this.#tableMesh, this.#shadowMesh, copyMesh]) mesh.frustumCulled = false;
    this.#scene.add(this.#tableMesh, this.#mesh);
    this.#shadowScene.add(this.#shadowMesh);
    this.#copyScene.add(copyMesh);
    const target = (depthBuffer: boolean) =>
      new WebGLRenderTarget(4, 4, {
        type: HalfFloatType,
        format: RGBAFormat,
        minFilter: LinearFilter,
        magFilter: LinearFilter,
        depthBuffer,
      });
    [this.#shadow, this.#front, this.#back] = [target(true), target(false), target(false)];
  }

  /** `margin` is px of the design around the paper, in which the table can still be in the shade. */
  setRegion({ left, right, bottom, top }: PaperBox, margin: number): void {
    const around = new Vector4(left - margin, bottom - margin, right + margin, top + margin);
    this.#region = { around, rim: margin * 0.85 };
    this.#uniforms.wide.value = 12 * Math.max(around.z - around.x, around.w - around.y);
    this.restartShadows();
  }

  /** `free` is the light on each corner until there is a better one. */
  setMesh(mesh: PaperMesh, free: Float32Array): void {
    const geometry = new BufferGeometry();
    const add = (name: string, values: Float32Array, size: number) =>
      geometry.setAttribute(name, new BufferAttribute(values, size));
    add('position', mesh.positions, 3);
    add('strip', mesh.strip, 1);
    add('along', mesh.along, 1);
    add('tip', mesh.tips, 2);
    add('edge', mesh.edge, 1);
    for (const name of ['light', 'aloft']) {
      add(name, new Float32Array(free.length * 3), 3);
      (geometry.getAttribute(name) as BufferAttribute).setUsage(DynamicDrawUsage);
    }
    add('free', free, 1);
    geometry.setIndex(new BufferAttribute(mesh.indices, 1));
    this.#mesh.geometry.dispose();
    this.#mesh.geometry = geometry;
    this.#shadowMesh.geometry = geometry;
    const rows = Math.ceil((mesh.stripCount * 2) / 256) || 1;
    this.#look = new Float32Array(256 * rows * 4);
    this.#uniforms.strips.value?.dispose();
    const texture = new DataTexture(this.#look, 256, rows, RGBAFormat, FloatType);
    texture.needsUpdate = true;
    this.#uniforms.strips.value = texture;
  }

  setLight(light: Float32Array, free: Float32Array): void {
    this.#fill('light', light);
    this.#fill('free', free);
  }

  /** The light while strips are lifted. See setShine for how much of it can be seen. */
  setAloft(light: Float32Array): void {
    this.#fill('aloft', light);
  }

  #fill(name: string, values: Float32Array): void {
    const attribute = this.#mesh.geometry.getAttribute(name);
    if (!(attribute instanceof BufferAttribute) || attribute.array.length !== values.length) return;
    attribute.copyArray(values);
    attribute.needsUpdate = true;
    this.restartShadows();
  }

  /** `below` is how far below the paper the table is, for a picture of a piece that somebody holds up. */
  setHeight(height: number, lamp: Lamp, below = 0): void {
    this.#uniforms.high.value = height;
    // A bit lower, or the feet of the paper would flicker with it.
    this.#uniforms.level.value = -height * 0.006 - below;
    this.#uniforms.below.value = below;
    this.#lamp = lamp;
    this.#uniforms.toLamp.value.set(Math.cos(lamp.around), Math.sin(lamp.around));
    this.#uniforms.lampUp.value = lamp.up;
    this.#uniforms.lampShare.value = lamp.share;
    this.restartShadows();
  }

  /** How much longer extended ends are than in the mesh, as a part of their length there. The rest of the paper stays as it is. */
  setLonger(longer: number): void {
    this.#uniforms.longer.value = longer;
    this.restartShadows();
  }

  /** From 0 to 1: how much of the light is there already, how much of it is the one for lifted strips, and how much shade the table has */
  setShine(lit: number, risen: number, shade: number): void {
    this.#uniforms.lit.value = lit;
    this.#uniforms.risen.value = risen;
    this.#uniforms.shade.value = shade;
  }

  /** `canvas` is the color of the flat view. Calls `onLoaded` once it is clear whether the table has more than its plain color. */
  setTable(table: Table, canvas: Rgb, onLoaded: () => void): void {
    this.#table = table;
    const { plain, brightness, spread, room, glare, backdrop } = this.#uniforms;
    plain.value.set(...colorOf(table));
    [brightness.value, spread.value] = [table.brightness, table.spread];
    // In dark mode, the room is dark as well, and has the cool color of the canvas.
    const isDark = canvas[1] < 0.2;
    if (isDark) room.value.set(...canvas).multiplyScalar(0.1 / canvas[1]);
    else room.value.setScalar(0.92);
    glare.value = isDark ? 0.22 : 0.3;
    // About what the table looks like far away, where it reflects a lot
    backdrop.value.copy(plain.value).multiplyScalar(0.36).addScaledVector(room.value, 0.68);
    if (!this.#pictures.has(table)) {
      const { signal } = this.#loading;
      void this.#load(table).then(() => signal.aborted || onLoaded());
    }
    this.#showPictures();
  }

  async #load(table: Table): Promise<void> {
    this.#pictures.set(table, null);
    try {
      const most = this.#webgl.capabilities.getMaxAnisotropy();
      this.#pictures.set(table, await loadTable(table, most, this.#loading.signal));
      this.#showPictures();
    } catch {
      // A table in a plain color does as well. The next change of the mode tries again.
      this.#pictures.delete(table);
    }
  }
  #showPictures(): void {
    const pictures = this.#table && this.#pictures.get(this.#table);
    if (!pictures) return;
    this.#uniforms.picture.value = pictures.picture;
    this.#uniforms.bumps.value = pictures.bumps;
  }
  get hasPictures(): boolean {
    return Boolean(this.#table && this.#pictures.get(this.#table));
  }
  /** Whether they are still on their way. If they can't be loaded, they aren't. */
  get isLoading(): boolean {
    return this.#table !== null && this.#pictures.get(this.#table) === null;
  }
  /** From 0 to 1: how much of the picture can be seen of the table, and not its plain color */
  setPictured(share: number): void {
    this.#uniforms.pictured.value = share;
  }

  /** What strips look like that it isn’t about right now */
  setAside(color: Rgb): void {
    this.#uniforms.aside.value.set(...color);
  }

  setStrip(id: number, color: Rgb, lift: number, aside: number): void {
    this.#look.set([...color, lift, aside, 0, 0, 0], id * 8);
    const texture = this.#uniforms.strips.value;
    if (texture) texture.needsUpdate = true;
  }

  /** The table gets its light again within some frames. Until then, it shows what it had before. */
  restartShadows(): void {
    // Something that moves changes it in each frame. So one round is always finished first.
    if (this.#done > 0 && this.#done < SKY_SAMPLES + LAMP_SAMPLES) this.#isStale = true;
    else this.#done = 0;
  }

  destroy(): void {
    this.#loading.abort();
    for (const pictures of this.#pictures.values()) {
      pictures?.picture.dispose();
      pictures?.bumps.dispose();
    }
    for (const target of [this.#shadow, this.#front, this.#back, this.#bounce]) target?.dispose();
    this.#uniforms.strips.value?.dispose();
    this.#mesh.geometry.dispose();
    this.#webgl.dispose();
    // Browsers only allow some of them at a time.
    this.#webgl.forceContextLoss();
  }

  get isSettled(): boolean {
    return this.#done >= SKY_SAMPLES + LAMP_SAMPLES && !this.#isStale;
  }

  #light(samples: number): void {
    const renderer = this.#webgl;
    const all = SKY_SAMPLES + LAMP_SAMPLES;
    if (this.#done >= all) return;
    if (this.#done === 0) {
      const { around } = this.#region;
      const [width, height] = [around.z - around.x, around.w - around.y];
      const scale = Math.min(2.2, 2048 / Math.max(width, height));
      this.#uniforms.next.value.copy(around);
      this.#roundRim = this.#region.rim;
      for (const target of [this.#shadow, this.#back])
        target.setSize(Math.ceil(width * scale), Math.ceil(height * scale));
      renderer.setRenderTarget(this.#back);
      renderer.setClearColor(0x000000, 1);
      renderer.clear();
    }
    let highest = 0;
    for (let i = 3; i < this.#look.length; i += 8) highest = Math.max(highest, this.#look[i] ?? 0);
    this.#uniforms.tallest.value = this.#uniforms.high.value + this.#uniforms.below.value + highest + 1;
    const { around, up, share } = this.#lamp;
    for (const end = Math.min(all, this.#done + samples); this.#done < end; this.#done++) {
      const isSky = this.#done < SKY_SAMPLES;
      const i = isSky ? this.#done : this.#done - SKY_SAMPLES;
      const n = isSky ? SKY_SAMPLES : LAMP_SAMPLES;
      const [radius, turn] = [Math.sqrt((i + 0.5) / n), i * 2.399963];
      if (isSky) this.#uniforms.slope.value.set(...skySlope(i, n));
      else {
        const [a, u] = [
          around + (radius * Math.cos(turn) * LAMP_SPREAD) / Math.cos(up),
          up + radius * Math.sin(turn) * LAMP_SPREAD,
        ];
        const flat = 1 / Math.tan(Math.max(0.1, u));
        this.#uniforms.slope.value.set(flat * Math.cos(a), flat * Math.sin(a));
      }
      const light = isSky ? 1 - share : share;
      this.#uniforms.gives.value = isSky ? 1 : 0;
      // By a part of a px, another one each time, so that the feet of the walls have smooth edges
      this.#uniforms.nudge.value.set(
        (((i * 0.7549) % 1) * 2 - 1) / this.#shadow.width,
        (((i * 0.5698) % 1) * 2 - 1) / this.#shadow.height,
      );
      renderer.setRenderTarget(this.#shadow);
      renderer.state.buffers.color.setClear(light, light, light, 1, false);
      renderer.clear();
      renderer.render(this.#shadowScene, this.#camera);
      renderer.setRenderTarget(this.#back);
      this.#copyUniforms.map.value = this.#shadow.texture;
      this.#copyUniforms.share.value = 1 / n;
      renderer.render(this.#copyScene, this.#camera);
    }
    if (this.#done < all) return;
    [this.#front, this.#back] = [this.#back, this.#front];
    this.#uniforms.map.value = this.#front.texture;
    this.#uniforms.around.value.copy(this.#uniforms.next.value);
    this.#uniforms.rim.value = this.#roundRim;
    if (this.#isStale) {
      this.#isStale = false;
      this.#done = 0;
    }
  }

  /** If what was drawn since the last round is of no use, because the paper had no light yet, or its strips were somewhere else. */
  dropShadows(): void {
    this.#isStale = false;
    this.#done = 0;
  }

  finishShadows(): void {
    this.#isStale = false;
    this.#done = 0;
    this.#light(Number.POSITIVE_INFINITY);
  }

  /** px on the page */
  setSize(width: number, height: number): void {
    this.#webgl.setPixelRatio(Math.min(2, devicePixelRatio));
    this.#webgl.setSize(width, height, false);
  }

  setCamera(view: Matrix4, lens: Matrix4): void {
    this.#uniforms.view.value.copy(view);
    this.#uniforms.lens.value.copy(lens);
    this.#uniforms.eye.value.setFromMatrixPosition(view.clone().invert());
  }

  /**
   * `share` is how much shade is drawn, from 0 to 1. A bit of it always is, also while the paper has no light yet and it is of no use, so
   * that the graphics card has all shaders ready by then.
   */
  render(share: number): void {
    this.#light(Math.max(1, Math.floor(PER_FRAME * share)));
    this.#drawInto(null);
  }

  /** Until the graphics card has drawn everything. Firefox says so a second late if it is asked with a fence, but not with a px. */
  waitForCard(): void {
    const gl = this.#webgl.getContext();
    this.#webgl.setRenderTarget(null);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  }

  /** The same, as px from the lowest row up. For parts of a picture, which can be larger than the canvas. */
  pixels(width: number, height: number): Uint8Array {
    if (!this.isSettled) this.finishShadows();
    const target = new WebGLRenderTarget(width, height, { samples: 4 });
    this.#drawInto(target);
    const values = new Uint8Array(width * height * 4);
    this.#webgl.readRenderTargetPixels(target, 0, 0, width, height, values);
    target.dispose();
    return values;
  }

  /** For a picture that may take seconds. `indirect` is that of PaperLight. Whoever asks for it also destroys it. */
  fine(
    indirect: Float32Array<ArrayBuffer>,
    scene: Pick<FineScene, 'casters' | 'box' | 'top' | 'thickness' | 'lampSpread' | 'below'>,
  ): FinePicture {
    if (!this.isSettled) this.finishShadows();
    this.#mesh.geometry.setAttribute('indirect', new BufferAttribute(indirect, 3));
    return new FinePicture({
      ...scene,
      ...{ webgl: this.#webgl, camera: this.#camera, uniforms: this.#uniforms, lamp: this.#lamp },
      ...{ geometry: this.#mesh.geometry, table: this.#tableMesh.geometry, bounce: this.#givenToTable() },
    });
  }

  /** The light that the table has from the paper alone, for the same place as its shade */
  #givenToTable(): Texture {
    const renderer = this.#webgl;
    this.#bounce ??= this.#back.clone();
    const target = this.#bounce;
    target.setSize(this.#shadow.width, this.#shadow.height);
    renderer.setRenderTarget(target);
    renderer.setClearColor(0x000000, 1);
    renderer.clear();
    this.#uniforms.gives.value = 1;
    const samples = 256;
    for (let i = 0; i < samples; i++) {
      this.#uniforms.slope.value.set(...skySlope(i, samples));
      renderer.setRenderTarget(this.#shadow);
      renderer.clear();
      renderer.render(this.#shadowScene, this.#camera);
      renderer.setRenderTarget(target);
      this.#copyUniforms.map.value = this.#shadow.texture;
      this.#copyUniforms.share.value = 1 / samples;
      renderer.render(this.#copyScene, this.#camera);
    }
    return target.texture;
  }

  #drawInto(target: WebGLRenderTarget | null): void {
    const renderer = this.#webgl;
    renderer.setRenderTarget(target);
    const { x, y, z } = this.#uniforms.backdrop.value;
    renderer.setClearColor(0x000000, 1);
    const shown = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
    renderer.state.buffers.color.setClear(shown(x), shown(y), shown(z), 1, false);
    renderer.clear();
    renderer.render(this.#scene, this.#camera);
  }
}

/** One of `n` directions to the sky. Evenly spread on a disk, which is just how much light counts that comes from above and less from the side. */
function skySlope(i: number, n: number): readonly [number, number] {
  const [radius, turn] = [Math.sqrt((i + 0.5) / n), i * 2.399963];
  const steep = Math.sqrt(1 - radius * radius);
  return [(radius * Math.cos(turn)) / steep, (radius * Math.sin(turn)) / steep];
}
