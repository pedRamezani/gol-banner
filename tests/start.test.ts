import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contrastRatio, describeContrast } from '../src/render/color';
import { inkWidth } from '../src/ticker/bitmap';
import { EXAMPLES } from '../src/ticker/examples';
import { PHOSPHOR, PRESETS } from '../src/ui/presets';
import { decodeSettings, encodeSettings, MAX_DRAWING, startSettings } from '../src/ui/settings';

describe('the start', () => {
  it('has its own colours, and leaves those of links alone', () => {
    for (const narrow of [true, false]) {
      const start = startSettings('', narrow);
      expect(start.palette).toEqual(PHOSPHOR);
      expect(decodeSettings(encodeSettings(start))).toEqual(start);
      expect(startSettings('#text=Hi', narrow).palette).toEqual({
        cells: '#333333',
        background: '#ffffff',
      });
    }
  });
});

it('only offers presets that are easy to see', () => {
  for (const { palette } of PRESETS) expect(describeContrast(palette)).toBe('');
});

it('only offers examples that a link can hold', () => {
  for (const { name, drawing } of EXAMPLES) {
    expect(drawing.rows, name).toBeLessThanOrEqual(MAX_DRAWING.rows);
    expect(inkWidth(drawing), name).toBeGreaterThan(0);
    const settings = { ...startSettings('', false), drawing };
    expect(decodeSettings(encodeSettings(settings)).drawing, name).toEqual(drawing);
  }
});

describe('the themes', () => {
  const css = readFileSync('src/styles/tokens.css', 'utf8');
  const [light = '', dark = ''] = css.split(":root[data-theme='dark']");
  it.each([
    ['light', light],
    ['dark', dark],
  ])('have enough contrast in the %s one', (_, block) => {
    const color = (name: string): string =>
      new RegExp(`--color-${name}: (#[0-9a-f]{6})`).exec(block)?.[1] ?? 'missing';
    for (const back of ['page', 'panel']) {
      for (const text of ['text', 'muted', 'accent', 'error']) {
        expect(contrastRatio(color(text), color(back)), `${text} on ${back}`).toBeGreaterThan(4.5);
      }
      expect(contrastRatio(color('border'), color(back)), `border on ${back}`).toBeGreaterThan(3);
    }
    expect(contrastRatio(color('accent-ink'), color('accent'))).toBeGreaterThan(4.5);
    expect(contrastRatio(color('accent-ink'), color('accent-2'))).toBeGreaterThan(4.5);
    expect(contrastRatio(color('muted'), color('sunken'))).toBeGreaterThan(4.5);
    expect(contrastRatio(color('warning'), color('warning-back'))).toBeGreaterThan(4.5);
  });
});
