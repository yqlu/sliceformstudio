import type { GroupId } from '../../core/brand.ts';
import type { Point } from '../../core/geometry/space.ts';
import type { CanvasTarget, Precision } from './targets.ts';

/** Where the mouse, the pen or a finger is. */
export interface CanvasPointer {
  readonly at: Point<'canvas'>;
  /** What is there. `besides` is a group to look through, because it is being moved. */
  readonly target: (besides?: GroupId) => CanvasTarget | null;
  /** A finger is coarse, and it can't hover. */
  readonly precision: Precision;
  /** How large a px of the screen is on the canvas. */
  readonly screenPx: number;
  readonly event: PointerEvent;
}

/** What the mouse looks like. */
export type Cursor = 'pan' | 'move' | 'pointer' | 'rotate';

/** What the canvas does with the pointer in one mode. */
export interface CanvasTool {
  /** The mouse or pen is over the canvas and no button is pressed. null when it leaves. */
  readonly hover: (pointer: CanvasPointer | null) => Cursor;
  /** A press can become a click or a drag. The canvas pans if the tool doesn't want to drag. */
  readonly press: (pointer: CanvasPointer) => Press;
}

export interface Press {
  /** Let go without having moved. `isDouble` if it comes right after another click in the same place. */
  readonly click?: (isDouble: boolean) => void;
  /** Called once, as soon as the pointer has moved a few pixels. */
  readonly drag?: () => Drag;
}

export interface Drag {
  readonly move: (pointer: CanvasPointer) => void;
  readonly drop: (pointer: CanvasPointer) => void;
  /** Escape, a second finger or a lost pointer. Everything has to be as before. */
  readonly cancel: () => void;
}
