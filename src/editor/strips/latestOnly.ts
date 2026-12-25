type NextFrame = (run: () => void) => void;

/**
 * For steps that follow each other faster than they can be drawn. The first one is taken at once, because someone may save
 * or undo right after it. Then it is one per frame, the last that came. All others are skipped, so nothing falls behind.
 */
export class LatestOnly {
  readonly #nextFrame: NextFrame;
  #waiting: (() => void) | null = null;
  #isBusy = false;

  constructor(nextFrame: NextFrame = (run) => requestAnimationFrame(run)) {
    this.#nextFrame = nextFrame;
  }

  take(step: () => void): void {
    if (this.#isBusy) {
      this.#waiting = step;
      return;
    }
    this.#isBusy = true;
    this.#goOn(false);
    step();
  }

  /**
   * Until nothing has come for a whole frame. After a step that takes long, the next frame begins right away, before the
   * browser hands over what has come in during the step.
   */
  #goOn(isQuiet: boolean): void {
    this.#nextFrame(() => {
      const step = this.#waiting;
      this.#waiting = null;
      if (!step && isQuiet) {
        this.#isBusy = false;
        return;
      }
      this.#goOn(!step);
      step?.();
    });
  }
}
