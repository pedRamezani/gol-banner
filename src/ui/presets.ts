import { type Palette } from '../render/color';

export interface Preset {
  readonly name: string;
  readonly palette: Palette;
}

export const PHOSPHOR: Palette = { cells: '#4dff88', background: '#07130c' };

export const PRESETS: readonly Preset[] = [
  { name: 'Phosphor', palette: PHOSPHOR },
  { name: 'Amber', palette: { cells: '#ffb000', background: '#1a1000' } },
  { name: 'Blueprint', palette: { cells: '#dcebff', background: '#1f4e8c' } },
  { name: 'Night', palette: { cells: '#a9b8ff', background: '#10142b' } },
  { name: 'Slate', palette: { cells: '#15191f', background: '#f7f6f0' } },
  { name: 'Golly', palette: { cells: '#333333', background: '#ffffff' } },
];

export function isPreset({ palette }: Preset, { cells, background }: Palette): boolean {
  return palette.cells === cells && palette.background === background;
}
