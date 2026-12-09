// lofisounds' keyboard (2.0, board 03): a piano, the same in both themes. One
// outline round all the keys, the white ones cream and parted by hairlines,
// the black ones solid ink, 0.7 of a white key wide; each C and the root are
// named at the key's foot; with a `scale`, the key's notes carry a dot, its
// root two; a held key is peach. Its wheels (pitch, mod) are upright faders:
// `<Fader orientation="vertical" className="lofi-wheel">`, beside it. It plays: a finger strikes as hard
// as where it lands (the nearer the front of the key, the harder), glides
// from key to key, and several fingers play at once; the computer's row
// "awsedftgyhujkolp;" plays it from its lowest C; a focused key plays on
// Enter or Space and the arrows walk the keys.
//
// Controlled: what sounds is the app's. The keyboard says which notes start
// and stop (`onNoteOn`, `onNoteOff`) and draws `held` (notes from elsewhere:
// MIDI in, a playing part) pressed, with the ones its own fingers hold.
import { useEffect, useReducer, useRef, useState } from "react";
import { keyboard, keys } from "../core/geometry";
import { isNamed, markDots, noteName, noteSpoken, pianoKey, scaleMark, strike, VELOCITY, type Scale } from "../core/keys";

export type KeysProps = {
  /** The lowest key, a C, as a MIDI pitch (60: middle C); any key with `high`. */
  low?: number;
  /** How many octaves; the keyboard ends on the C above them. */
  octaves?: number;
  /** The highest key, in place of `octaves`: any span from any `low` (the 88 keys are 21–108); a black key at either end is left out. */
  high?: number;
  /** Pitches drawn pressed besides the ones played here: MIDI in, a part playing. */
  held?: Iterable<number>;
  /** The key: its notes carry a dot, its root two and its name. */
  scale?: Scale | null;
  /**
   * What a white key says in place of its note's name (each C and the root):
   * a kit's sound on the key that plays it. `null` leaves the key unnamed. A
   * name longer than a key is wide is written up the key, as Bifrost Pocket writes a
   * long word on a narrow pad.
   */
  names?: (pitch: number) => string | null;
  /** A key's dots in place of the scale's: 1 on a key that plays something (a kit's sound), 2 on the one that stands first. */
  marks?: (pitch: number) => 0 | 1 | 2;
  /** A note starts: its pitch and how hard (0..1). */
  onNoteOn: (pitch: number, velocity: number) => void;
  /** A note stops. */
  onNoteOff: (pitch: number) => void;
  /** The computer's row "awsedftgyhujkolp;" plays from `low` while this is on. */
  computerKeyboard?: boolean;
  /** The softest strike, at the back of a key (0..1). */
  soft?: number;
  /** The keyboard's accessible name. */
  label?: string;
  disabled?: boolean;
  className?: string;
};

/** A black key's width, in white keys: as on a piano (board 03). */
const BLACK = 0.7;

/** Typing into these never plays a note. */
const typing = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

export function Keys({
  low = 60,
  octaves = 2,
  high,
  held,
  scale,
  names,
  marks,
  onNoteOn,
  onNoteOff,
  computerKeyboard = false,
  soft = 0.5,
  label = "keyboard",
  disabled = false,
  className,
}: KeysProps) {
  const { whites, blacks } = high === undefined ? keyboard(low, octaves) : keys(low, high);
  const top = whites[whites.length - 1];
  const n = whites.length;
  const root = useRef<HTMLDivElement>(null);
  const [, redraw] = useReducer((x: number) => x + 1, 0);
  const [focus, setFocus] = useState(() => (low <= 60 && 60 <= (high ?? low + octaves * 12) ? 60 : low));
  const at = Math.min(top, Math.max(low, focus));

  // what this keyboard holds: each source (a pointer, a computer key, the
  // focused key) holds one pitch; a pitch sounds while any source holds it
  const sources = useRef(new Map<string, number>());
  const counts = useRef(new Map<number, number>());
  const calls = useRef({ onNoteOn, onNoteOff });
  calls.current = { onNoteOn, onNoteOff };

  const press = (source: string, pitch: number, velocity: number) => {
    if (sources.current.get(source) === pitch) return;
    release(source);
    sources.current.set(source, pitch);
    const c = counts.current.get(pitch) ?? 0;
    counts.current.set(pitch, c + 1);
    if (c === 0) calls.current.onNoteOn(pitch, velocity);
    redraw();
  };
  function release(source: string) {
    const pitch = sources.current.get(source);
    if (pitch === undefined) return;
    sources.current.delete(source);
    const c = (counts.current.get(pitch) ?? 1) - 1;
    if (c > 0) counts.current.set(pitch, c);
    else {
      counts.current.delete(pitch);
      calls.current.onNoteOff(pitch);
    }
    redraw();
  }
  // the listeners below outlive a render: they call the latest of these
  const pressRef = useRef(press);
  pressRef.current = press;
  const releaseFn = useRef(release);
  releaseFn.current = release;
  const releaseAll = () => [...sources.current.keys()].forEach((s) => releaseFn.current(s));

  // nothing is left sounding: not when the window loses the keys, not when the keyboard goes
  useEffect(() => {
    const off = releaseAll;
    addEventListener("blur", off);
    return () => {
      removeEventListener("blur", off);
      off();
    };
  }, []);
  useEffect(() => {
    if (disabled) releaseAll();
  }, [disabled]);

  // the computer's row
  const span = { low, top, disabled };
  const spanRef = useRef(span);
  spanRef.current = span;
  useEffect(() => {
    if (!computerKeyboard) return;
    const down = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || typing(e.target) || spanRef.current.disabled) return;
      const i = pianoKey(e.key);
      const pitch = spanRef.current.low + i;
      if (i < 0 || pitch > spanRef.current.top) return;
      pressRef.current(`key:${e.key.toLowerCase()}`, pitch, VELOCITY);
    };
    const up = (e: KeyboardEvent) => {
      if (pianoKey(e.key) >= 0) releaseFn.current(`key:${e.key.toLowerCase()}`);
    };
    addEventListener("keydown", down);
    addEventListener("keyup", up);
    return () => {
      removeEventListener("keydown", down);
      removeEventListener("keyup", up);
      for (const s of [...sources.current.keys()]) if (s.startsWith("key:")) releaseFn.current(s);
    };
  }, [computerKeyboard]);

  /** The key under a point, if it is this keyboard's. */
  const keyAt = (x: number, y: number) => {
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-pitch]");
    return el && root.current?.contains(el) ? el : null;
  };
  /** How hard a key is struck at a height: the front of the key is the hard end. */
  const velocityAt = (el: HTMLElement, y: number) => {
    const r = el.getBoundingClientRect();
    return strike((y - r.top) / r.height, soft);
  };

  const sounding = new Set<number>(counts.current.keys());
  for (const p of held ?? []) sounding.add(p);

  const drawKey = (pitch: number, kind: "white" | "black", style?: React.CSSProperties) => {
    const mark = marks ? marks(pitch) : scaleMark(pitch, scale);
    const word = kind !== "white" ? null : names ? names(pitch) : isNamed(pitch, scale) ? noteName(pitch) : null;
    const name = noteSpoken(pitch) + (names ? (word ? `, ${word}` : "") : mark === 2 ? ", root" : mark === 1 ? ", in key" : "");
    return (
      <button
        key={pitch}
        type="button"
        data-slot={kind === "white" ? "keys-white" : "keys-black"}
        data-pitch={pitch}
        data-held={sounding.has(pitch) || undefined}
        data-mark={mark ? (mark === 2 ? "root" : "in-key") : undefined}
        aria-label={name}
        tabIndex={pitch === at ? 0 : -1}
        disabled={disabled}
        style={style}
        onFocus={() => setFocus(pitch)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            if (!e.repeat) press("focus", pitch, VELOCITY);
            return;
          }
          const to =
            e.key === "ArrowRight" || e.key === "ArrowUp" ? pitch + 1
            : e.key === "ArrowLeft" || e.key === "ArrowDown" ? pitch - 1
            : e.key === "Home" ? low
            : e.key === "End" ? top
            : null;
          if (to === null) return;
          e.preventDefault();
          const next = Math.min(top, Math.max(low, to));
          setFocus(next);
          root.current?.querySelector<HTMLElement>(`[data-pitch="${next}"]`)?.focus();
        }}
        onKeyUp={(e) => (e.key === "Enter" || e.key === " ") && release("focus")}
        onBlur={() => release("focus")}
      >
        <span data-slot="keys-mark" aria-hidden="true">{markDots(mark)}</span>
        {kind === "white" && (
          <span data-slot="keys-name" data-long={word && word.length > 3 ? "" : undefined} aria-hidden="true">{word ?? ""}</span>
        )}
      </button>
    );
  };

  return (
    <div
      ref={root}
      data-slot="keys"
      data-disabled={disabled || undefined}
      className={className}
      role="group"
      aria-label={label}
      onPointerDown={(e) => {
        if (disabled || (e.pointerType === "mouse" && e.button !== 0)) return;
        const el = (e.target as Element).closest<HTMLElement>("[data-pitch]");
        if (!el) return;
        // the keyboard keeps the pointer, so a finger glides from key to key
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          /* a pointer that is already gone */
        }
        press(`pointer:${e.pointerId}`, Number(el.dataset.pitch), velocityAt(el, e.clientY));
      }}
      onPointerMove={(e) => {
        const id = `pointer:${e.pointerId}`;
        if (!sources.current.has(id)) return;
        const el = keyAt(e.clientX, e.clientY);
        if (!el) return; // off the keys: the note holds until the finger lands on another or lifts
        const pitch = Number(el.dataset.pitch);
        if (pitch !== sources.current.get(id)) press(id, pitch, velocityAt(el, e.clientY));
      }}
      onPointerUp={(e) => release(`pointer:${e.pointerId}`)}
      onPointerCancel={(e) => release(`pointer:${e.pointerId}`)}
      onLostPointerCapture={(e) => release(`pointer:${e.pointerId}`)}
      onContextMenu={(e) => e.preventDefault()}
    >
      {whites.map((p) => drawKey(p, "white"))}
      {blacks.map((b) =>
        drawKey(b.pitch, "black", {
          left: `calc(${(b.at / n) * 100}% - ${((BLACK / 2) / n) * 100}%)`,
          width: `${(BLACK / n) * 100}%`,
        }),
      )}
    </div>
  );
}
