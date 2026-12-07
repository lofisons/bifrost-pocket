// lofisounds' chain: a track's effects in the order the sound goes through
// them. One row each, a row tall: a grip to drag it to another place (or
// alt and an arrow on its name), an on key with its LED, its name (pressed
// while its panel is open), its state in words and a key to remove it. The
// head says where the chain sits and how many of how many.
import { useRef, useState, type ReactNode } from "react";
import { chainDrop } from "../core/geometry";
import { Icon } from "./Icon";

export type ChainItem = { name: string; on: boolean; state?: string };

export type ChainProps = {
  items: ChainItem[];
  /** The row whose panel is open. */
  selected?: number | null;
  onSelect?: (index: number) => void;
  onToggle?: (index: number, on: boolean) => void;
  /** A row dragged (or moved with alt and an arrow) to another place. */
  onMove?: (from: number, to: number) => void;
  onRemove?: (index: number) => void;
  /** What the head says: "fx · 2 / 3 · before the fader". */
  head?: ReactNode;
  /** The app's keys after the rows (add). */
  tail?: ReactNode;
  words?: { on: string; remove: string; move: string };
  /** What the app hangs on each row's parts (its names for them). */
  rowProps?: (index: number) => { row?: Record<string, string | undefined>; name?: Record<string, string | undefined>; on?: Record<string, string | undefined>; remove?: Record<string, string | undefined> };
  rootProps?: Record<string, string | undefined>;
  className?: string;
};

const WORDS = { on: "on", remove: "remove", move: "alt and an arrow move it" };

export function Chain({ items, selected = null, onSelect, onToggle, onMove, onRemove, head, tail, words = WORDS, rowProps, rootProps, className }: ChainProps) {
  const [drag, setDrag] = useState<{ from: number; dy: number } | null>(null);
  const start = useRef<{ y: number; row: number } | null>(null);
  const to = drag ? chainDrop(drag.from, drag.dy, start.current?.row ?? 1, items.length) : null;
  return (
    <div {...rootProps} className={className ? `lofi-chain ${className}` : "lofi-chain"} data-slot="chain">
      {head && <div data-slot="chain-head">{head}</div>}
      <ol data-slot="chain-rows">
        {items.map((item, i) => {
          const p = rowProps?.(i) ?? {};
          const moving = drag?.from === i;
          return (
            <li
              {...p.row}
              key={i}
              data-slot="chain-row"
              data-off={item.on ? undefined : ""}
              data-selected={selected === i ? "" : undefined}
              data-dragging={moving ? "" : undefined}
              data-target={drag && !moving && to === i ? "" : undefined}
              style={moving ? { translate: `0 ${drag!.dy}px` } : undefined}
            >
              <span
                data-slot="chain-grip"
                aria-hidden="true"
                onPointerDown={(e) => {
                  if (!onMove || items.length < 2) return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  start.current = { y: e.clientY, row: (e.currentTarget.parentElement as HTMLElement).offsetHeight || 1 };
                  setDrag({ from: i, dy: 0 });
                }}
                onPointerMove={(e) => start.current && drag && setDrag({ from: drag.from, dy: e.clientY - start.current.y })}
                onPointerUp={() => {
                  if (drag && to !== null && to !== drag.from) onMove?.(drag.from, to);
                  start.current = null;
                  setDrag(null);
                }}
                onPointerCancel={() => ((start.current = null), setDrag(null))}
                onKeyDown={(e) => e.key === "Escape" && ((start.current = null), setDrag(null))}
              >
                <Icon name="grip" size={16} />
              </span>
              {onToggle ? (
                <button {...p.on} type="button" data-slot="chain-on" aria-pressed={item.on} aria-label={`${item.name} ${words.on}`} onClick={() => onToggle(i, !item.on)}>
                  <span className="lofi-led" data-slot="led" data-led={item.on ? "go" : "off"} aria-hidden="true" />
                </button>
              ) : (
                <span className="lofi-led" data-slot="led" data-led={item.on ? "go" : "off"} aria-hidden="true" />
              )}
              <button
                {...p.name}
                type="button"
                data-slot="chain-name"
                aria-pressed={selected === i}
                aria-keyshortcuts={onMove ? "Alt+ArrowUp Alt+ArrowDown" : undefined}
                title={onMove ? words.move : undefined}
                onClick={() => onSelect?.(i)}
                onKeyDown={(e) => {
                  if (!onMove || !e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
                  e.preventDefault();
                  const t = chainDrop(i, e.key === "ArrowUp" ? -1 : 1, 1, items.length);
                  if (t !== i) onMove(i, t);
                }}
              >
                {item.name}
              </button>
              <span data-slot="chain-state">{item.state}</span>
              {onRemove && (
                <button {...p.remove} type="button" data-slot="chain-remove" aria-label={`${words.remove} ${item.name}`} onClick={() => onRemove(i)}>
                  <Icon name="close" size={12} />
                </button>
              )}
            </li>
          );
        })}
      </ol>
      {tail && <div data-slot="chain-tail">{tail}</div>}
    </div>
  );
}
