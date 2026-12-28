import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { linkPreview } from '../link-preview';

function tags(site?: string): string {
  const { transformIndexHtml } = linkPreview(site);
  return JSON.stringify((transformIndexHtml as () => unknown)());
}

it('only names the preview picture when it knows the full address', () => {
  expect(tags()).toBe('[]');
  expect(tags('')).toBe('[]');
  for (const site of ['https://example.com/banner', 'https://example.com/banner/']) {
    expect(tags(site)).toContain('"https://example.com/banner/preview.png"');
  }
});

it('has a small picture of the size it announces', () => {
  const png = readFileSync('public/preview.png');
  expect(tags('https://example.com')).toContain(String(png.readUInt32BE(16)));
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
  expect(png.length).toBeLessThan(10_000);
});
