import { defined, type HexColor, hexColor } from '../../core/brand.ts';

/** What a strip without a color has, on the screen and in pictures. */
export const UNPAINTED = '#DCDCDC';

const SHADES = ['', ' 100', ' 300', ' 700', ' 900'];
/**
 * The colors of Material Design, as in the legacy app: each hue, and its shades 100, 300, 700 and 900. Purple is 9C27B0
 * there, but the picker of the legacy app made 9C26B0 of it, so that is what nearly all files have.
 */
const HUES = {
  Red: 'F44336 FFCDD2 E57373 D32F2F B71C1C',
  Pink: 'E91E63 F8BBD0 F06292 C2185B 880E4F',
  Purple: '9C26B0 E1BEE7 BA68C8 7B1FA2 4A148C',
  'Deep Purple': '673AB7 D1C4E9 9575CD 512DA8 311B92',
  Indigo: '3F51B5 C5CAE9 7986CB 303F9F 1A237E',
  Blue: '2196F3 BBDEFB 64B5F6 1976D2 0D47A1',
  'Light Blue': '03A9F4 B3E5FC 4FC3F7 0288D1 01579B',
  Cyan: '00BCD4 B2EBF2 4DD0E1 0097A7 006064',
  Teal: '009688 B2DFDB 4DB6AC 00796B 004D40',
  Green: '4CAF50 C8E6C9 81C784 388E3C 1B5E20',
  'Light Green': '8BC34A DCEDC8 AED581 689F38 33691E',
  Lime: 'CDDC39 F0F4C3 DCE775 AFB42B 827717',
  Yellow: 'FFEB3B FFF9C4 FFF176 FBC02D F57F17',
  Amber: 'FFC107 FFECB3 FFD54F FFA000 FF6F00',
  Orange: 'FF9800 FFE0B2 FFB74D F57C00 E65100',
  'Deep Orange': 'FF5722 FFCCBC FF8A65 E64A19 BF360C',
  Brown: '795548 D7CCC8 A1887F 5D4037 3E2723',
  'Blue Grey': '607D8B CFD8DC 90A4AE 455A64 263238',
  Grey: '9E9E9E F5F5F5 E0E0E0 616161 212121',
};

export interface Swatch {
  readonly name: string;
  readonly color: HexColor;
}

/** For each hue, the color itself and its shades. */
export const SWATCHES: readonly (readonly Swatch[])[] = Object.entries(HUES).map(([hue, codes]) =>
  codes.split(' ').map((code, i) => ({
    name: `${hue}${SHADES[i]}`,
    color: defined(hexColor(`#${code}`), 'color'),
  })),
);

const names = new Map(SWATCHES.flat().map(({ name, color }) => [color, name]));

/** Those that aren't among the swatches are called by their code. */
export const colorName = (color: HexColor | null): string =>
  color === null ? 'Not painted' : (names.get(color) ?? color);
