import { describe, expect, it } from 'vitest';
import { describeExport, type Format } from '../src/ui/exports';
import { DEFAULTS, type Settings } from '../src/ui/settings';

describe('describeExport', () => {
  const field = { width: 3129, height: 1191, tape: { top: 480, bottom: 700, right: 2062 } };
  const plan = { columns: 77, step: 22, delay: 4, frames: 161 };
  const describeWith = (
    format: Format,
    patch: Partial<Settings> = {},
    frames = plan.frames,
  ): { size: string; warning: string } =>
    describeExport(format, { ...DEFAULTS, ...patch }, { field, plan: { ...plan, frames } });

  it('gives the size and the duration of the file', () => {
    expect(describeWith('gif', { crop: 'machine' }).size).toBe('784 × 298 pixels, 6.4 seconds');
    expect(describeWith('video', { crop: 'machine', cellsPerDot: 4, scale: 1 }).size).toContain(
      '783 × 298',
    );
    expect(describeWith('png').size).not.toContain('seconds');
    expect(describeWith('rle').size).toContain('3,129 × 1,191 cells');
  });

  it('warns about GIFs that sites reject, and only about GIFs', () => {
    const large = { cellsPerDot: 2, scale: 3 };
    expect(describeWith('gif', large).warning).toContain('GIFs this large');
    expect(describeWith('gif', {}, 351).warning).toContain('GIFs this long');
    expect(describeWith('gif', {}, 350).warning).toBe('');
    for (const format of ['video', 'png', 'rle'] as const) {
      expect(describeWith(format, large, 351).warning).toBe('');
    }
  });

  it('says that a video cannot be transparent', () => {
    const note = (cells: string, format: Format = 'video'): string =>
      describeWith(format, { palette: { cells, background: null } }).warning;
    expect(note('#333333')).toBe('Videos get a white background.');
    expect(note('#ffffff')).toBe('Videos get a black background.');
    expect(note('#ffffff', 'gif')).toBe('');
  });
});
