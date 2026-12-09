// The loops grid (a song's sections down, its tracks across, each cell the
// loop a track plays in that section) as numbers: where the arrows, Home and
// End take the cell in hand, and what a cell says of its loop. Pure, like
// geometry.ts; the React part (react/LoopGrid.tsx) draws from these.

/** A place in the grid: a row (a section) and a column (a track), counted from 0. */
export type GridAt = { row: number; col: number };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Where a key takes the cell in hand in a grid of `rows` × `cols`: the arrows
 * one cell (stopping at the edges), Home and End the row's ends, with ctrl
 * the grid's corners, PageUp and PageDown the column's ends. Null for any
 * other key.
 */
export function gridMove(at: GridAt, key: string, rows: number, cols: number, ctrl = false): GridAt | null {
  if (rows < 1 || cols < 1) return null;
  const r = clamp(at.row, 0, rows - 1);
  const c = clamp(at.col, 0, cols - 1);
  switch (key) {
    case "ArrowUp":
      return { row: Math.max(0, r - 1), col: c };
    case "ArrowDown":
      return { row: Math.min(rows - 1, r + 1), col: c };
    case "ArrowLeft":
      return { row: r, col: Math.max(0, c - 1) };
    case "ArrowRight":
      return { row: r, col: Math.min(cols - 1, c + 1) };
    case "Home":
      return ctrl ? { row: 0, col: 0 } : { row: r, col: 0 };
    case "End":
      return ctrl ? { row: rows - 1, col: cols - 1 } : { row: r, col: cols - 1 };
    case "PageUp":
      return { row: 0, col: c };
    case "PageDown":
      return { row: rows - 1, col: c };
    default:
      return null;
  }
}

/** A loop's length as a cell says it: whole bars as "2 bars", else beats ("6 beats"). */
export function loopLength(beats: number, beatsPerBar = 4): string {
  if (!(beats > 0)) return "";
  const bars = beats / beatsPerBar;
  if (Number.isInteger(bars)) return bars === 1 ? "1 bar" : `${bars} bars`;
  const b = Math.round(beats * 100) / 100;
  return b === 1 ? "1 beat" : `${b} beats`;
}

/** How a screen reader names a cell: "drums, intro: kick loop, 2 bars", or "drums, intro: empty". */
export function cellName(track: string, row: string, loop: { label: string; length?: string } | null): string {
  const where = `${track}, ${row}`;
  if (!loop) return `${where}: empty`;
  return `${where}: ${loop.label}${loop.length ? `, ${loop.length}` : ""}`;
}
