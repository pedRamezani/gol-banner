import { describe, expect, it } from 'vitest';
import { Field } from '../src/life/field';
import { randomSource } from './random';

function naiveStep(alive: Set<number>, width: number, height: number): Set<number> {
  const next = new Set<number>();
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let around = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if ((dx || dy) && nx >= 0 && ny >= 0 && nx < width && ny < height) {
            if (alive.has(ny * width + nx)) around++;
          }
        }
      }
      if (around === 3 || (around === 2 && alive.has(y * width + x))) next.add(y * width + x);
    }
  }
  return next;
}

describe('Field', () => {
  it.each([
    [31, 20],
    [32, 20],
    [33, 20],
    [97, 41],
  ])('matches a cell-by-cell simulation on a %i x %i field', (width, height) => {
    const random = randomSource(width);
    const field = new Field(width, height);
    let alive = new Set<number>();
    for (let i = 0; i < width * height; i++) {
      if (random() < 0.35) {
        alive.add(i);
        field.set(i % width, Math.floor(i / width));
      }
    }
    for (let generation = 0; generation < 60; generation++) {
      field.step();
      alive = naiveStep(alive, width, height);
      expect([...field.cells()]).toEqual([...alive].sort((a, b) => a - b));
    }
    expect(field.generation).toBe(60);
  });

  it('refuses cells outside its edges', () => {
    expect(() => {
      new Field(10, 10).set(10, 0);
    }).toThrow(RangeError);
  });
});
