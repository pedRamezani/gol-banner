export interface Cell {
  readonly x: number;
  readonly y: number;
}

/** Decode the body of an RLE pattern (no header) into live cells. */
export function decodeRle(body: string): Cell[] {
  const cells: Cell[] = [];
  let x = 0;
  let y = 0;
  let count = '';
  for (const char of body) {
    if (char >= '0' && char <= '9') {
      count += char;
      continue;
    }
    if (char === '!') break;
    if (char !== 'b' && char !== 'o' && char !== '$') continue;
    const run = count === '' ? 1 : Number(count);
    count = '';
    if (char === '$') {
      y += run;
      x = 0;
      continue;
    }
    if (char === 'o') for (let i = 0; i < run; i++) cells.push({ x: x + i, y });
    x += run;
  }
  return cells;
}

/** Encode sorted live cells (`y * width + x`) as a complete RLE file. */
export function encodeRle(
  cells: Uint32Array,
  width: number,
  height: number,
  comments: readonly string[] = [],
): string {
  const tokens: string[] = [];
  const push = (run: number, tag: string): void => {
    if (run > 0) tokens.push(run === 1 ? tag : `${String(run)}${tag}`);
  };
  let row = 0;
  let column = 0;
  let run = 0;
  for (const cell of cells) {
    const y = Math.floor(cell / width);
    const x = cell % width;
    if (y !== row || x !== column) {
      push(run, 'o');
      run = 0;
      if (y !== row) {
        push(y - row, '$');
        row = y;
        column = 0;
      }
      push(x - column, 'b');
    }
    run++;
    column = x + 1;
  }
  push(run, 'o');
  tokens.push('!');

  // The format asks for lines of 70 characters or fewer, never split inside a token.
  const lines: string[] = [];
  let line = '';
  for (const token of tokens) {
    if (line.length + token.length > 70) {
      lines.push(line);
      line = '';
    }
    line += token;
  }
  lines.push(line);
  return [
    ...comments.map((comment) => `#C ${comment}`),
    `x = ${String(width)}, y = ${String(height)}, rule = B3/S23`,
    ...lines,
    '',
  ].join('\n');
}
