// lofisounds' keys: outlined white keys, black ones on the screen's ground,
// a dot on each note of the key and two on its root, C and the root named.
// Velocity from where a key is struck (harder toward its far end); a finger
// that slides across the keys glides from one to the next; the computer
// keyboard plays it as a piano (a s d f… for the white keys, w e t y… above).
// Controlled for what is held from outside (`lit`); what a hand holds is the
// keys' own until it lets go.
import { useEffect, useReducer, useRef } from "react";
import { blackKey, computerKey, isRoot, keyboard, pitchName, strike } from "../core/geometry";

export type KeysProps = {
  /** The lowest key: a C. */
  low: number;
  octaves?: number;
  /** Notes of the key (a dot), and its root as a pitch class (two dots, named). */
  inKey?: (pitch: number) => boolean;
  root?: number;
  /** Keys lit from outside (a sequence playing, a controller). */
  lit?: ReadonlySet<number>;
  /** The computer keyboard plays it (while nothing that takes text has the focus). */
  computerKeys?: boolean;
  label?: string;
  /** A key's name for a screen reader and its corner: "c4". */
  name?: (pitch: number) => string;
  onNoteOn: (pitch: number, velocity: number) => void;
  onNoteOff: (pitch: number) => void;
  /** What the app hangs on the part as a whole (its name for it). */
  rootProps?: Record<string, string | undefined>;
  className?: string;
};

const typing = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
};

export function Keys({ low, octaves = 2, inKey = () => true, root = 0, lit, computerKeys = false, label = "keyboard", name = pitchName, onNoteOn, onNoteOff, rootProps, className }: KeysProps) {
  const { whites, blacks } = keyboard(low, octaves);
  const held = useRef(new Map<number, number>()); // pointer or key → pitch
  const [, redraw] = useReducer((x: number) => x + 1, 0);
  const on = (who: number, pitch: number, velocity: number) => {
    const was = held.current.get(who);
    if (was === pitch) return;
    if (was !== undefined) off(who);
    held.current.set(who, pitch);
    redraw();
    onNoteOn(pitch, velocity);
  };
  const off = (who: number) => {
    const p = held.current.get(who);
    if (p === undefined) return;
    held.current.delete(who);
    redraw();
    if (![...held.current.values()].includes(p)) onNoteOff(p);
  };
  // the far end of a white key is its front; a black key's, its tip
  const velocityAt = (e: React.PointerEvent, el: Element) => {
    const r = el.getBoundingClientRect();
    return strike((e.clientY - r.top) / Math.max(1, r.height));
  };
  const pitchUnder = (e: React.PointerEvent) => {
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-pitch]") as HTMLElement | null;
    return el && e.currentTarget.contains(el) ? { pitch: Number(el.dataset.pitch), el } : null;
  };

  const handlers = useRef({ low, onNoteOn, onNoteOff });
  handlers.current = { low, onNoteOn, onNoteOff };
  useEffect(() => {
    if (!computerKeys) return;
    const down = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || typing(e.target)) return;
      const p = computerKey(e.key, handlers.current.low);
      if (p >= 0) on(-1 - e.key.toLowerCase().charCodeAt(0), p, 0.85);
    };
    const up = (e: KeyboardEvent) => off(-1 - e.key.toLowerCase().charCodeAt(0));
    addEventListener("keydown", down);
    addEventListener("keyup", up);
    return () => {
      removeEventListener("keydown", down);
      removeEventListener("keyup", up);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [computerKeys]);

  const down = new Set(held.current.values());
  const isLit = (p: number) => down.has(p) || !!lit?.has(p);
  const mark = (p: number) => (inKey(p) ? (isRoot(p, root) ? "··" : "·") : "");
  return (
    <div
      {...rootProps}
      className={className ? `lofi-keys ${className}` : "lofi-keys"}
      role="group"
      aria-label={label}
      onPointerDown={(e) => {
        const k = pitchUnder(e);
        if (!k) return;
        // the keys hold the pointer, so a finger that slides glides across them
        e.currentTarget.setPointerCapture?.(e.pointerId);
        on(e.pointerId, k.pitch, velocityAt(e, k.el));
      }}
      onPointerMove={(e) => {
        if (!held.current.has(e.pointerId)) return;
        const k = pitchUnder(e);
        if (k) on(e.pointerId, k.pitch, velocityAt(e, k.el));
      }}
      onPointerUp={(e) => off(e.pointerId)}
      onPointerCancel={(e) => off(e.pointerId)}
      onContextMenu={(e) => e.preventDefault()}
    >
      {whites.map((p) => (
        <button key={p} type="button" tabIndex={-1} data-slot="keys-white" data-pitch={p} data-lit={isLit(p) ? "" : undefined} aria-label={name(p)}>
          <span className="mark">{mark(p)}</span>
          <span className="n">{p % 12 === 0 || (inKey(p) && isRoot(p, root)) ? name(p) : ""}</span>
        </button>
      ))}
      {blacks.map((b) => {
        const k = blackKey(b.at, whites.length);
        return (
          <button
            key={b.pitch}
            type="button"
            tabIndex={-1}
            data-slot="keys-black"
            data-pitch={b.pitch}
            data-lit={isLit(b.pitch) ? "" : undefined}
            aria-label={name(b.pitch)}
            style={{ left: `${k.left * 100}%`, width: `${k.width * 100}%` }}
          >
            <span className="mark">{mark(b.pitch)}</span>
          </button>
        );
      })}
    </div>
  );
}
