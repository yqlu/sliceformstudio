import { defined, type HexColor, hexColor } from '../../src/core/brand.ts';

export const color = (code: string): HexColor => defined(hexColor(code), 'color');
