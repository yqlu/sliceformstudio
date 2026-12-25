import type { StripSettings } from '../../../core/model/design.ts';
import { editorStore } from '../../store/editorStore.ts';

/** They are part of the design, so that a template can be made again. A drag of a slider is one undo step. */
export function changeSettings(settings: Partial<StripSettings>): void {
  editorStore.getState().run({ kind: 'setSettings', settings }, undefined, Object.keys(settings).join());
}
