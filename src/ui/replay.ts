import { Field } from '../life/field';
import type { Run } from './simulation';

/** What a replay needs of a run. */
type Source = Pick<Run, 'frames'> & {
  readonly plan: Pick<Run['plan'], 'step'>;
  readonly field: Pick<Run['field'], 'width' | 'height'>;
};

/**
 * Finds the cells of any generation. A run only holds its frames, so the generations
 * after one are simulated again from it, as far as they are needed.
 */
export class Replay {
  #field = new Field(0, 0);
  /** The frame replayed last, and the generations after it. Kept, so stepping back is free. */
  #cells: Uint32Array[] = [];

  /** The live cells of a generation, or null while its frame has not arrived. */
  cellsAt({ plan, field, frames }: Source, generation: number): Uint32Array | null {
    const frame = frames[Math.floor(generation / plan.step)];
    const offset = generation % plan.step;
    if (!frame || offset === 0) return frame ?? null;
    if (this.#cells[0] !== frame) {
      this.#field = Field.from(frame, field.width, field.height);
      this.#cells = [frame];
    }
    while (this.#cells.length <= offset) {
      this.#field.step();
      this.#cells.push(this.#field.cells());
    }
    return this.#cells[offset] ?? null;
  }
}
