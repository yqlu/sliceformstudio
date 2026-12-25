export type ImportError =
  | { readonly kind: 'notJson' }
  | { readonly kind: 'unsupportedVersion'; readonly version: unknown }
  /** A placed tile whose shape is nowhere in the file. Happened when a definition in use was deleted. */
  | { readonly kind: 'missingTileDef' }
  | { readonly kind: 'malformed'; readonly path: string };
