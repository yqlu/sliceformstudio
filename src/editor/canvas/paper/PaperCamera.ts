import { Matrix4, Quaternion, Vector3 } from 'three';
import type { Affine } from '../../../core/geometry/space.ts';
import type { PaperBox } from '../../../core/paper/paperModel.ts';

/** How the design lies in front of the camera: turned, and where the middle of its turns is. In px of the design. */
interface Pose {
  readonly q: Quaternion;
  readonly at: Vector3;
  readonly pivot: Vector3;
}

/** Radians above the table: where it starts, and how low it may get */
const [TILT, LOWEST] = [0.87, 0.14];
/** Half of what it sees of the shorter side of the window, in radians */
const HALF_ANGLE = 0.28;
/** What stays free around the design, as a part of the window */
const FREE = 0.07;
/** How much farther away than at first it can always get, also if all of the design is in view from there however it is turned */
const FARTHER = 1.2;
/** px at the bottom that the bars and the hint need */
const BARS = 76;
/** ms */
const FLIGHT = 800;

const X = new Vector3(1, 0, 0);
const Z = new Vector3(0, 0, 1);

/** Looks at the design in the 3D view. There, x goes to the right, y up on the canvas, and z to whoever looks at it from above. */
export class PaperCamera {
  #size = { width: 1, height: 1 };
  #box: PaperBox = { left: 0, right: 1, bottom: 0, top: 1 };
  #height = 1;
  #pose: Pose = { q: new Quaternion(), at: new Vector3(0, 0, -1), pivot: new Vector3() };
  #flight: { readonly from: Pose; readonly to: Pose; readonly start: number } | null = null;
  #isFitted = true;

  get #focal(): number {
    return Math.min(this.#size.width, this.#size.height) / 2 / Math.tan(HALF_ANGLE);
  }

  setSize(width: number, height: number): void {
    this.#size = { width: Math.max(1, width), height: Math.max(1, height) };
    if (this.#isFitted && !this.#flight) this.#pose = this.#fitted();
  }

  /**
   * `height` is that of the paper, which goes up from the table at 0. While somebody looks at it, the camera has to stand still, or
   * a slider for the height would seem to move the table.
   */
  setBox(box: PaperBox, height: number, isStill: boolean): void {
    this.#box = box;
    this.#height = height;
    if (this.#isFitted && !this.#flight && !isStill) this.#pose = this.#fitted();
  }

  /** Exactly as the flat view shows the design, seen from above. */
  startAsFlat({ a: zoom, e, f }: Affine<'canvas', 'screen'>): void {
    const { width, height } = this.#size;
    const pivot = this.#middle();
    this.#flight = null;
    this.#pose = {
      q: new Quaternion(),
      pivot,
      at: new Vector3(
        pivot.x + (e - width / 2) / zoom,
        pivot.y + (height / 2 - f) / zoom,
        -this.#focal / zoom - this.#height / 2,
      ),
    };
  }

  /** To where all of the design can be seen. */
  flyToFit(): void {
    this.#isFitted = true;
    const to = this.#fitted();
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) this.#pose = to;
    else this.#flight = { from: this.#pose, to, start: performance.now() };
  }

  /** Whether it is still on its way. */
  step(now: number): boolean {
    if (!this.#flight) return false;
    const { from, to, start } = this.#flight;
    const t = Math.min(1, Math.max(0, (now - start) / FLIGHT));
    const share = t * t * (3 - 2 * t);
    this.#pose = {
      q: from.q.clone().slerp(to.q, share),
      at: from.at.clone().lerp(to.at, share),
      pivot: from.pivot.clone().lerp(to.pivot, share),
    };
    if (t === 1) this.#flight = null;
    return this.#flight !== null;
  }

  /** px on the screen. */
  turnBy(x: number, y: number): void {
    this.#take();
    const { at, pivot } = this.#pose;
    const upward = (q: Quaternion) => Z.clone().applyQuaternion(q);
    let q = new Quaternion().setFromAxisAngle(upward(this.#pose.q), x * 0.006).multiply(this.#pose.q);
    const tipped = new Quaternion().setFromAxisAngle(X, y * 0.006).multiply(q);
    const up = upward(tipped);
    if (up.z > Math.sin(LOWEST) && (up.y > 0 || up.y > upward(q).y)) q = tipped;
    this.#pose = { q: q.normalize(), at, pivot };
  }

  /** What is at this place in the window stays there. In px from its middle, with y down. */
  zoomBy(factor: number, x = 0, y = 0): void {
    this.#take();
    const { q, at, pivot } = this.#pose;
    // If it is farther away already, because the window was larger, it comes closer without a jump.
    const far = Math.min(Math.max(this.#farthest, -at.z), Math.max(this.#height * 3, -at.z / factor));
    const by = far / -at.z - 1;
    const px = -at.z / this.#focal;
    this.#pose = { q, pivot, at: new Vector3(at.x + x * px * by, at.y - y * px * by, -far) };
  }

  /** px on the screen. */
  moveBy(x: number, y: number): void {
    this.#take();
    const { q, at, pivot } = this.#pose;
    const px = -at.z / this.#focal;
    this.#pose = { q, pivot, at: new Vector3(at.x + x * px, at.y - y * px, at.z) };
  }

  /** From now on, it turns around what is in the middle of the window, or else what someone has zoomed in on would fly away. */
  turnAroundMiddle(): void {
    const { q, at, pivot } = this.#pose;
    const back = q.clone().invert();
    const eye = at.clone().negate().applyQuaternion(back).add(pivot);
    const along = Z.clone().negate().applyQuaternion(back);
    const far = (this.#height / 2 - eye.z) / along.z;
    const place = eye.addScaledVector(along, far);
    const { left, right, bottom, top } = this.#box;
    const isThere = place.x > left && place.x < right && place.y > bottom && place.y < top;
    if (!isThere || !(far > 0)) return;
    this.#pose = { q, pivot: place, at: place.clone().sub(pivot).applyQuaternion(q).add(at) };
  }

  get matrices(): { readonly view: Matrix4; readonly lens: Matrix4 } {
    const { q, at, pivot } = this.#pose;
    const { width, height } = this.#size;
    return {
      view: new Matrix4()
        .makeTranslation(at)
        .multiply(new Matrix4().makeRotationFromQuaternion(q))
        .multiply(new Matrix4().makeTranslation(pivot.clone().negate())),
      lens: lensOf(this.#focal, { width, height }, -at.z * 0.02, -at.z * 40),
    };
  }

  /** Someone moves it now. */
  #take(): void {
    this.#flight = null;
    this.#isFitted = false;
  }

  #middle(): Vector3 {
    const { left, right, bottom, top } = this.#box;
    return new Vector3((left + right) / 2, (bottom + top) / 2, this.#height / 2);
  }

  #fitted(): Pose {
    const q = new Quaternion().setFromAxisAngle(X, TILT - Math.PI / 2);
    const pivot = this.#middle();
    const far = this.#far(q, pivot);
    return { q, pivot, at: new Vector3(0, ((BARS / 2) * far) / this.#focal, -far) };
  }

  /** Where all of it is in view however it is turned: a circle around it, from above. Beyond that, there is only more table. */
  get #farthest(): number {
    const { left, right, bottom, top } = this.#box;
    const radius = Math.hypot(right - left, top - bottom) / 2;
    const circle = this.#height / 2 + (this.#focal * radius) / Math.min(...this.#rooms);
    return Math.max(circle, -this.#fitted().at.z * FARTHER);
  }

  /** Half of the width and of the height that a design may have in the window */
  get #rooms(): readonly [number, number] {
    const { width, height } = this.#size;
    const room = (size: number) => (size / 2) * (1 - 2 * FREE);
    return [room(width), room(Math.max(height / 2, height - BARS))];
  }

  /** How far away all of the design can be seen. */
  #far(q: Quaternion, pivot: Vector3): number {
    const { left, right, bottom, top } = this.#box;
    const [across, upward] = this.#rooms;
    let most = 0;
    for (const x of [left, right]) {
      for (const y of [bottom, top]) {
        const corner = new Vector3(x, y, this.#height).sub(pivot).applyQuaternion(q);
        most = Math.max(
          most,
          corner.z + (this.#focal * Math.abs(corner.x)) / across,
          corner.z + (this.#focal * Math.abs(corner.y)) / upward,
        );
      }
    }
    return most;
  }
}

/** `near` and `far` are in the unit of the design. */
function lensOf(
  focal: number,
  { width, height }: { readonly width: number; readonly height: number },
  near: number,
  far: number,
): Matrix4 {
  return new Matrix4().set(
    ...([(2 * focal) / width, 0, 0, 0] as const),
    ...([0, (2 * focal) / height, 0, 0] as const),
    ...([0, 0, -(far + near) / (far - near), (-2 * far * near) / (far - near)] as const),
    ...([0, 0, -1, 0] as const),
  );
}
