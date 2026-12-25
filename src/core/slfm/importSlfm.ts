import { err, ok, type Result } from '../brand.ts';
import { parseJson, readAs } from '../json.ts';
import { DEFAULT_SETTINGS, type Design, type StripSettings } from '../model/design.ts';
import { snapSettings } from '../model/settings.ts';
import { recognizeDesign } from '../recognize/design.ts';
import type { StrandTable } from '../trace/traceGroup.ts';
import { colorsWithParts, importColors } from './colors.ts';
import { importCropPoints } from './cropPoints.ts';
import { importDefinitions } from './definitions.ts';
import { importGroups } from './groups.ts';
import type { ImportError } from './importError.ts';
import { toAffine } from './matrix.ts';
import { documentV02, documentV03, type LegacyDocument } from './schema.ts';

export type { ImportError } from './importError.ts';

export interface MeasuredImport {
  /** With the positions and shapes as they are in the file. */
  readonly design: Design;
  /** Strands exactly as the file stored them. Never part of Design, which only keeps the motif. */
  readonly storedStrands: StrandTable;
}

/** Oldest version whose files the app opens. */
const MIN_VERSION = 0.2;

/**
 * Opens a file saved by the legacy app, version 0.2 or 0.3. Groups get exact positions wherever that is possible
 * without a visible change.
 */
export function importSlfm(text: string, newId: () => string): Result<Design, ImportError> {
  const read = importMeasured(text, newId);
  return read.ok ? ok(recognizeDesign(read.value.design).design) : read;
}

/** Reads a file literally. */
export function importMeasured(text: string, newId: () => string): Result<MeasuredImport, ImportError> {
  const parsed = parseJson(text);
  if (!parsed.ok) return parsed;
  const json = parsed.value;
  const version = typeof json === 'object' && json !== null && 'version' in json ? json.version : undefined;
  if (typeof version !== 'number' || version < MIN_VERSION || version >= 1) {
    return err({ kind: 'unsupportedVersion', version });
  }
  const file = readAs<LegacyDocument>(version === 0.2 ? documentV02 : documentV03, json);
  return file.ok ? convert(file.value, newId) : file;
}

function convert(file: LegacyDocument, newId: () => string): Result<MeasuredImport, ImportError> {
  const definitions = importDefinitions(file, newId);
  if (!definitions.ok) return definitions;
  const placed = importGroups(file, definitions.value, newId);
  if (!placed.ok) return placed;
  const { all } = definitions.value;
  const { groups, findStrand } = placed.value;

  const uncropped: Design = {
    palette: all.map(({ def }) => def),
    groups,
    crop: { enabled: file.cropData?.cropMode ?? true, points: [] },
    colors: importColors(file, findStrand, newId),
    settings: importSettings(file),
    view: toAffine(file.canvasTransform),
  };
  const points = importCropPoints(file.cropData?.vertices ?? [], uncropped);
  const design: Design = { ...uncropped, crop: { ...uncropped.crop, points } };
  return ok({
    design: { ...design, colors: colorsWithParts(design) },
    storedStrands: new Map(all.map(({ def, stored }) => [def.id, stored])),
  });
}

function importSettings({ stripViewParams }: LegacyDocument): StripSettings {
  const saved = stripViewParams ?? {};
  // The legacy app skips a saved 0 and keeps whatever was on the slider. Here 0 means 0.
  return snapSettings({
    thickness: saved.thickness ?? DEFAULT_SETTINGS.thickness,
    extension: saved.extension ?? DEFAULT_SETTINGS.extension,
    outline: saved.outline ?? DEFAULT_SETTINGS.outline,
    stripHeight: saved.stripHeight ?? DEFAULT_SETTINGS.stripHeight,
    widthFactor: saved.widthFactor ?? DEFAULT_SETTINGS.widthFactor,
    interSpacing: saved.interSpacing ?? DEFAULT_SETTINGS.interSpacing,
    printWidth: saved.printWidth ?? DEFAULT_SETTINGS.printWidth,
    printHeight: saved.printHeight ?? DEFAULT_SETTINGS.printHeight,
  });
}
