// The firmware draws 2×2 pixels per cell on a 128×64 OLED.
export const columns = 64;
export const rows = 32;

export function createLife() {
  let cells = new Uint8Array(columns * rows);
  let next = new Uint8Array(cells.length);
  let generation = 0;
  // A reproducible first frame for the poster and interactive model.
  let seed = 53;

  function reset() {
    for (let i = 0; i < cells.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      cells[i] = (seed >>> 30) === 0 ? 1 : 0;
    }
    generation = 0;
  }

  function step() {
    if (++generation === 365) {
      reset();
      return;
    }
    let changed = false;
    for (let y = 0; y < rows; y++) {
      const above = ((y + rows - 1) % rows) * columns;
      const below = ((y + 1) % rows) * columns;
      const row = y * columns;
      for (let x = 0; x < columns; x++) {
        const left = (x + columns - 1) % columns;
        const right = (x + 1) % columns;
        const count =
          cells[above + left] + cells[above + x] + cells[above + right] +
          cells[row + left] + cells[row + right] +
          cells[below + left] + cells[below + x] + cells[below + right];
        next[row + x] = count === 3 || (count === 2 && cells[row + x]) ? 1 : 0;
        if (next[row + x] !== cells[row + x]) changed = true;
      }
    }
    [cells, next] = [next, cells];
    if (!changed) reset();
  }

  reset();
  // Start with recognizable colonies instead of the initial random noise.
  for (let i = 0; i < 24; i++) step();
  return { step, get cells() { return cells; } };
}
