import { describe, expect, it } from 'vitest';
import { describeExport } from '../src/ui/exports';
import { DEFAULTS, type Settings } from '../src/ui/settings';

describe('describeExport', () => {
  const field = { width: 3129, height: 1191, tape: { top: 480, bottom: 700, right: 2062 } };
  const plan = { columns: 77, step: 22, delay: 4, frames: 161 };
  const describeWith = (patch: Partial<Settings>, frames = plan.frames): string =>
    describeExport({ ...DEFAULTS, ...patch }, { field, plan: { ...plan, frames } });

  it('gives the size and the duration of the file', () => {
    expect(describeWith({ crop: 'machine' })).toBe('784 × 298 pixels, 6.4 seconds.');
    expect(describeWith({ crop: 'machine', cellsPerDot: 4, scale: 1 })).toContain('783 × 298');
  });

  it('warns about sizes and lengths that sites reject', () => {
    expect(describeWith({ cellsPerDot: 2, scale: 3 })).toContain('GIFs this large');
    expect(describeWith({}, 351)).toContain('GIFs this long');
    expect(describeWith({}, 350)).not.toContain('Some sites');
  });

  it('says that a video cannot be transparent', () => {
    const note = (cells: string): string => describeWith({ palette: { cells, background: null } });
    expect(note('#333333')).toContain('Videos get a white background.');
    expect(note('#ffffff')).toContain('Videos get a black background.');
  });
});
