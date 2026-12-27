import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { StripLengths } from '../../src/core/trace/strip.ts';

// The shape of what tests/recorder/capture.js saved. Commit 8157b6c still has that folder, and the legacy app too.

export type XY = readonly [number, number];
export type RecordedAffine = readonly [number, number, number, number, number, number];

export interface RecordedEnd {
  /** Numbers past the last tile edge are crop lines. */
  readonly edge: number;
  readonly proportion: number;
  readonly angle: number;
  readonly point: XY;
  readonly crosses: boolean;
}
export interface RecordedStrand {
  readonly start: RecordedEnd;
  readonly end: RecordedEnd;
  readonly corners: readonly XY[];
  readonly crossings: readonly {
    readonly point: XY;
    readonly segment: number;
    readonly t: number;
    readonly other: number;
  }[];
  /** x, y, 1 for a crossing. */
  readonly stops: readonly (readonly [number, number, 0 | 1])[];
  readonly lengths: StripLengths;
  readonly template: number | null;
}
export interface RecordedTemplate {
  readonly startEdge: number;
  readonly endEdge: number | null;
  readonly interval: number;
  readonly span: number;
  readonly startProportion: number;
  readonly endProportion: number;
  readonly symmetry: 'mirrorCrop' | 'mirrorNoCrop' | 'noMirror';
  readonly edges: 'auto' | 'manual';
  readonly applicableEdges: readonly (readonly (number | boolean)[])[];
  /** Control points in the tile frame. */
  readonly points: readonly XY[];
}
export interface RecordedMotif {
  readonly name: 'Star' | 'Rosette' | 'Extended Rosette' | 'Hankin' | 'Infer' | 'Custom';
  readonly param1: number;
  readonly param2: number;
  readonly templates: readonly RecordedTemplate[] | null;
}
export interface RecordedTileDef {
  readonly polygonID: number;
  readonly infer: boolean;
  readonly motif: RecordedMotif | null;
  /** x, y, interior angle in radians. */
  readonly vertices: readonly (readonly [number, number, number])[];
  readonly edgeLengths: readonly number[];
  readonly stored: readonly RecordedStrand[];
  readonly storedInterface: readonly (readonly {
    readonly strand: number;
    readonly proportion: number;
    readonly angle: number;
    readonly atStart: boolean;
    readonly crosses: boolean;
  }[])[];
  readonly regenerated: readonly RecordedStrand[] | null;
}
export interface RecordedJoin {
  readonly a: XY;
  readonly b: XY;
  readonly planar: boolean;
}
export interface RecordedGroup {
  readonly transform: RecordedAffine;
  readonly tiles: readonly { readonly polygonID: number; readonly transform: RecordedAffine }[];
  readonly joins: readonly RecordedJoin[];
}
export interface RecordedCrop {
  readonly enabled: boolean;
  /** Tiles that share a corner each add a point there. */
  readonly points: readonly {
    readonly kind: 'vertex' | 'edgeMidpoint' | 'center';
    readonly group: number;
    readonly tile: number;
    readonly index?: number;
    readonly at: XY;
  }[];
  readonly hull: readonly XY[];
}
export interface RecordedSettings {
  readonly thickness: number;
  readonly extension: number;
  readonly outline: boolean;
  readonly stripHeight: number;
  readonly widthFactor: number;
  readonly interSpacing: number;
  readonly printWidth: number;
  readonly printHeight: number;
}
export interface RecordedStrip {
  /** strand is the number after cropping, source the number before. */
  readonly path: readonly {
    readonly tile: number;
    readonly strand: number;
    readonly source: number;
    readonly reversed: boolean;
  }[];
  readonly closed: boolean;
  /** Whether the strip goes over at its first point, which is not always a crossing. */
  readonly direction: boolean | null;
  readonly extendedStart: boolean;
  readonly extendedEnd: boolean;
  readonly lengths: StripLengths;
}
export type RecordedCutLine = readonly ['slit' | 'crease' | 'outline', number, number, number, number];
export interface RecordedTrace {
  readonly groups: readonly (readonly RecordedStrip[])[];
  readonly longestStrip: number;
  readonly shortestSegment: number;
  readonly merged: readonly { readonly polygonID: number; readonly strands: readonly RecordedStrand[] }[];
  /** [group][tile][strand], or null when the design is not cropped. */
  readonly cut: readonly (readonly (readonly (RecordedStrand & { readonly source: number })[])[])[] | null;
  readonly colors: readonly {
    readonly hex: string;
    readonly name: string;
    /** [group, strip] */
    readonly strips: readonly XY[];
  }[];
  readonly cutTemplate: readonly RecordedCutLine[];
}
export interface RecordedState {
  readonly settings: RecordedSettings;
  readonly switches: { readonly infer: boolean; readonly nonPlanar: boolean; readonly cropping: boolean };
  readonly canvasTransform: RecordedAffine;
  readonly palette: readonly RecordedTileDef[];
  readonly groups: readonly RecordedGroup[];
  readonly crop: RecordedCrop;
}
export interface RecordedDesign extends RecordedState {
  /** Version 0.2 only: [group][tile], the strands of tiles whose motif is inferred, else null. */
  readonly inferred?: readonly (readonly (readonly RecordedStrand[] | null)[])[];
  readonly traced: RecordedTrace;
}
/** [group][strip][polygon] as x, y, x, y, … */
export type RecordedOutlines = readonly (readonly (readonly (readonly number[])[])[])[];

const TESTS = fileURLToPath(new URL('../', import.meta.url));

/** "starter/hexagons", "gallery/strata", … */
export const DESIGNS: readonly string[] = ['starter', 'gallery', 'extra', 'old'].flatMap((folder) =>
  readdirSync(`${TESTS}corpus/${folder}`)
    .filter((file) => file.endsWith('.slfm'))
    .sort()
    .map((file) => `${folder}/${file.slice(0, -'.slfm'.length)}`),
);

const readJson = (path: string): unknown =>
  JSON.parse(readFileSync(`${TESTS}recordings/${path}.json`, 'utf8'));

export const corpusText = (name: string): string => readFileSync(`${TESTS}corpus/${name}.slfm`, 'utf8');
export const recordedDesign = (name: string) => readJson(`designs/${name}`) as RecordedDesign;
export const recordedOutlines = (name: string) => readJson(`outlines/${name}`) as RecordedOutlines;
/** Scenario recordings each have their own shape, so the caller says what it expects. */
export const recordedScenario = <T>(name: string) => readJson(`scenarios/${name}`) as T;
