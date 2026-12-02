// lofisounds' pads: a grid of sixteen as on a pad controller (the first at
// the bottom left), each lit as hard as it is struck (higher on a pad is
// harder) and while a sequence plays it; the computer keyboard plays them as
// they are laid out (z x c v, a s d f, q w e r, 1 2 3 4).
import { useEffect, useReducer, useRef } from "react";
import { COMPUTER_PADS, padPlace, strike } from "../core/geometry";

export type PadsProps = {
  pads: { name: string; used?: boolean; root?: boolean }[];
  /** The pad in hand. */
  picked?: number;
  /** Pads lit from outside (a sequence playing). */
  lit?: ReadonlySet<number>;
  computerKeys?: boolean;
  label?: string;
  onPadOn: (pad: number, velocity: number) => void;
  onPadOff: (pad: number) => void;
  /** Each pad's element, for what the app hangs on it (a controller to learn). */
  padRef?: (pad: number, el: HTMLButtonElement | null) => void;
  padProps?: (pad: number) => Record<string, string | undefined>;
  /** What the app hangs on the pads as a whole (its name for them). */
  rootProps?: Record<string, string | undefined>;
  className?: string;
};

const typing = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
};

export function Pads({ pads, picked = -1, lit, computerKeys = false, label = "pads", onPadOn, onPadOff, padRef, padProps, rootProps, className }: PadsProps) {
  const held = useRef(new Map<number, number>()); // pad → its strength while held
  const [, redraw] = useReducer((x: number) => x + 1, 0);
  const on = (i: number, v: number) => {
    held.current.set(i, v);
    redraw();
    onPadOn(i, v);
  };
  const off = (i: number) => {
    if (!held.current.delete(i)) return;
    redraw();
    onPadOff(i);
  };
  const live = useRef({ on, off, count: pads.length });
  live.current = { on, off, count: pads.length };
  useEffect(() => {
    if (!computerKeys) return;
    const down = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || typing(e.target)) return;
      const i = COMPUTER_PADS.indexOf(e.key.toLowerCase());
      if (i >= 0 && i < live.current.count) live.current.on(i, 0.85);
    };
    const up = (e: KeyboardEvent) => {
      const i = COMPUTER_PADS.indexOf(e.key.toLowerCase());
      if (i >= 0) live.current.off(i);
    };
    addEventListener("keydown", down);
    addEventListener("keyup", up);
    return () => {
      removeEventListener("keydown", down);
      removeEventListener("keyup", up);
    };
  }, [computerKeys]);
  return (
    <div {...rootProps} className={className ? `lofi-pads ${className}` : "lofi-pads"} role="group" aria-label={label}>
      {pads.map((p, i) => {
        const at = padPlace(i);
        const v = held.current.get(i);
        return (
          <button
            key={i}
            type="button"
            ref={padRef ? (el) => void padRef(i, el) : undefined}
            data-slot="pad"
            data-lit={v !== undefined || lit?.has(i) ? "" : undefined}
            data-picked={picked === i ? "" : undefined}
            data-root={p.root ? "" : undefined}
            aria-label={`pad ${i + 1}: ${p.name}`}
            style={{ gridRow: at.row, gridColumn: at.column, "--strike": v ?? 1 } as React.CSSProperties}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture?.(e.pointerId);
              const r = e.currentTarget.getBoundingClientRect();
              // the higher on the pad, the harder the hit
              on(i, strike(1 - (e.clientY - r.top) / Math.max(1, r.height), 0.5));
            }}
            onPointerUp={() => off(i)}
            onPointerCancel={() => off(i)}
            onContextMenu={(e) => e.preventDefault()}
            {...padProps?.(i)}
          >
            <span className="n">
              {String(i + 1).padStart(2, "0")}
              {p.used ? " ·" : ""}
            </span>
            <span className="name">{p.name}</span>
          </button>
        );
      })}
    </div>
  );
}
