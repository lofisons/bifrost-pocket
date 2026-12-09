// lofisounds' loops grid: a song's sections down, its tracks across, each
// cell the loop that track plays in that section (Bifrost Pocket's loops face,
// Bifrost's loops part).
//
// The tracks head their columns, each with its own colour's rule (`--tone`,
// from `hue`); each row starts with its key, which plays the row (a second
// press stops it: the row playing is lit in ink). A cell with a loop is a
// key washed in its track's colour, its name and length engraved; the cell
// in hand is outlined in ink, and while its row plays its edge is the
// track's colour. An empty cell is a dotted outline with a "+": pressed, the
// app starts a loop there. Cells are dragged (the app says what is carried).
// The arrows move the cell in hand (Home, End, the pages; core/loopgrid.ts),
// Enter or Space chooses it, and P plays its row.
import { useRef } from "react";
import { cellName, gridMove, type GridAt } from "../core/loopgrid";
import { Icon } from "./Icon";

export type LoopGridTrack = { id: string; label: string; hue?: number };
export type LoopGridRow = { id: string; label: string };
/** A cell's loop: its name and, said as the app likes, its length ("2 bars"). */
export type LoopGridCell = { label: string; length?: string } | null;

export type LoopGridProps = {
  tracks: LoopGridTrack[];
  rows: LoopGridRow[];
  /** `cells[row][col]`, null for an empty cell. */
  cells: LoopGridCell[][];
  /** The cell in hand: outlined in ink. */
  selected?: GridAt | null;
  /** The row playing, by its place, or null. */
  playing?: number | null;
  /** A cell with a loop is chosen (pressed, Enter or Space). */
  onChoose: (at: GridAt) => void;
  /** An empty cell is pressed: start a loop there. */
  onStart?: (at: GridAt) => void;
  /** A row's key is pressed: play it, or null to stop the row playing. */
  onPlayRow?: (row: number | null) => void;
  /** A cell with a loop starts to be dragged: the app writes what it carries. */
  onDragCell?: (at: GridAt, event: React.DragEvent<HTMLButtonElement>) => void;
  /** How a hue becomes a colour: the app's `bandStyle`; `--hue` alone without it. */
  toneStyle?: (hue: number) => React.CSSProperties;
  label?: string;
  className?: string;
};

const hueStyle = (hue: number) => ({ "--hue": hue }) as React.CSSProperties;

export function LoopGrid({
  tracks,
  rows,
  cells,
  selected = null,
  playing = null,
  onChoose,
  onStart,
  onPlayRow,
  onDragCell,
  toneStyle = hueStyle,
  label = "loops",
  className,
}: LoopGridProps) {
  const root = useRef<HTMLDivElement>(null);
  const focus = (at: GridAt) => root.current?.querySelector<HTMLButtonElement>(`[data-slot="loop-cell"][data-row="${at.row}"][data-col="${at.col}"]`)?.focus();
  const at0 = selected ?? { row: 0, col: 0 };
  const press = (at: GridAt) => (cells[at.row]?.[at.col] ? onChoose(at) : onStart?.(at));
  const onKey = (at: GridAt) => (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "p" || event.key === "P") {
      event.preventDefault();
      onPlayRow?.(playing === at.row ? null : at.row);
      return;
    }
    const next = gridMove(at, event.key, rows.length, tracks.length, event.ctrlKey || event.metaKey);
    if (!next) return;
    event.preventDefault();
    focus(next);
  };
  return (
    <div
      ref={root}
      role="grid"
      aria-label={label}
      aria-rowcount={rows.length + 1}
      aria-colcount={tracks.length + 1}
      data-slot="loop-grid"
      className={className}
      style={{ "--lofi-grid-cols": tracks.length } as React.CSSProperties}
    >
      <div role="row" data-slot="loop-grid-head">
        <span role="columnheader" data-slot="loop-grid-corner" aria-label="sections" />
        {tracks.map((t) => (
          <span key={t.id} role="columnheader" data-slot="loop-track" style={t.hue === undefined ? undefined : toneStyle(t.hue)}>
            {t.label}
          </span>
        ))}
      </div>
      {rows.map((r, row) => (
        <div key={r.id} role="row" data-slot="loop-row" data-playing={playing === row ? "" : undefined}>
          <span role="rowheader">
            <button
              type="button"
              data-slot="loop-row-key"
              aria-pressed={playing === row}
              aria-label={playing === row ? `stop ${r.label}` : `play ${r.label}, looped`}
              title={playing === row ? `Stop ${r.label}` : `Play ${r.label}, looped`}
              disabled={!onPlayRow || cells[row]?.every((c) => !c)}
              onClick={() => onPlayRow?.(playing === row ? null : row)}
            >
              <Icon name={playing === row ? "stop" : "play"} />
              <span data-slot="loop-row-name">{r.label}</span>
            </button>
          </span>
          {tracks.map((t, col) => {
            const cell = cells[row]?.[col] ?? null;
            const here = selected?.row === row && selected?.col === col;
            return (
              <span key={t.id} role="gridcell" aria-selected={here}>
                <button
                  type="button"
                  data-slot="loop-cell"
                  data-row={row}
                  data-col={col}
                  data-empty={cell ? undefined : ""}
                  data-selected={here ? "" : undefined}
                  tabIndex={row === at0.row && col === at0.col ? 0 : -1}
                  aria-label={cellName(t.label, r.label, cell)}
                  style={t.hue === undefined ? undefined : toneStyle(t.hue)}
                  draggable={Boolean(cell && onDragCell)}
                  onDragStart={cell && onDragCell ? (event) => onDragCell({ row, col }, event) : undefined}
                  disabled={!cell && !onStart}
                  onClick={() => press({ row, col })}
                  onKeyDown={onKey({ row, col })}
                >
                  {cell ? (
                    <>
                      <span data-slot="loop-cell-name">{cell.label}</span>
                      {cell.length && <span data-slot="loop-cell-length">{cell.length}</span>}
                    </>
                  ) : (
                    <span data-slot="loop-cell-add" aria-hidden>
                      +
                    </span>
                  )}
                </button>
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
}
