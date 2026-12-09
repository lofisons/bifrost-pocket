// lofisounds' pads and step lanes, Bifrost Pocket's drums by hand and by step.
//
// Pads: a grid of square-cornered pads, pad 1 at the bottom left (as on a
// drum machine), each with its number engraved and its name; a pad lights as
// hard as it is struck (the higher on the pad, the harder), in ink; its own
// colour (`--tone`, from `hue`) is its small square LED. The computer's keys play them as they lie
// ("zxcv" the bottom row). Controlled: `lit` is the app's (what the loop is
// hitting, how hard); the pads add what a finger holds.
//
// StepLane: a lane of steps for one sound, square keys (40 under a finger)
// with a breath before each beat; a lit step is filled in the lane's
// `--tone` as high as its level, a step that may not play is a dotted
// outline, its repeats a broken bar; the step being played is printed in
// negative (ink where lit, shaded where not). With `onMute` / `onSolo` the
// lane ends in its M and S keys. A tap switches a step; a lit step dragged up or down (or its
// arrows) sets its level; a long press or a right click picks it.
import { useEffect, useReducer, useRef } from "react";
import { padCell, padKey, strike, VELOCITY } from "../core/keys";

/* ------------------------------------------------------------------ pads */

export type PadId = string | number;

export type Pad = {
  id: PadId;
  /** Its name: "kick". */
  label: string;
  /** Its own colour, a hue (0..360): the pad's LED is `--tone`. */
  hue?: number;
  /** It already has steps in the loop: a dot after its number. */
  used?: boolean;
  /** It holds the key's root (a melodic pad): a dot after its name. */
  root?: boolean;
};

export type PadsProps = {
  pads: Pad[];
  columns?: number;
  /** Pad 1 at the bottom left (a drum machine's) or the top left. */
  from?: "bottom" | "top";
  /** How hard each pad is lit by the app (0..1): what the loop hits now. */
  lit?: Partial<Record<PadId, number>>;
  /** The pad in hand: shaded. */
  selected?: PadId | null;
  /** A pad is struck, this hard (0..1). */
  onStrike: (id: PadId, velocity: number) => void;
  /** A pad is let go. */
  onRelease?: (id: PadId) => void;
  /** The computer's keys play the pads as they lie, "zxcv" the bottom row. */
  computerKeyboard?: boolean;
  /** The softest strike, at the foot of a pad. */
  soft?: number;
  /** How a hue becomes a colour: the app's `bandStyle`; `--hue` alone without it. */
  toneStyle?: (hue: number) => React.CSSProperties;
  label?: string;
  disabled?: boolean;
  className?: string;
  /** What the app hangs on each pad (its name for it, for hints and tests). */
  padProps?: (pad: Pad, index: number) => Record<string, string | undefined>;
  /** Each pad's element, for what the app hangs on it (a controller to learn). */
  padRef?: (id: PadId, el: HTMLButtonElement | null) => void;
  /** What the app hangs on the pads as a whole. */
  rootProps?: Record<string, string | undefined>;
};

const typing = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

const hueStyle = (hue: number) => ({ "--hue": hue }) as React.CSSProperties;

export function Pads({
  pads,
  columns = 4,
  from = "bottom",
  lit,
  selected,
  onStrike,
  onRelease = () => {},
  computerKeyboard = false,
  soft = 0.5,
  toneStyle = hueStyle,
  label = "pads",
  disabled = false,
  className,
  padProps,
  padRef,
  rootProps,
}: PadsProps) {
  const [, redraw] = useReducer((x: number) => x + 1, 0);
  // what a finger or a key holds, and how hard it struck
  const holding = useRef(new Map<PadId, { by: Set<string>; velocity: number }>());
  const calls = useRef({ onStrike, onRelease });
  calls.current = { onStrike, onRelease };

  const strikeOne = (by: string, id: PadId, velocity: number) => {
    const h = holding.current.get(id);
    if (h) {
      h.by.add(by);
      h.velocity = velocity;
    } else holding.current.set(id, { by: new Set([by]), velocity });
    calls.current.onStrike(id, velocity);
    redraw();
  };
  const releaseOne = (by: string, id: PadId) => {
    const h = holding.current.get(id);
    if (!h || !h.by.delete(by)) return;
    if (h.by.size === 0) {
      holding.current.delete(id);
      calls.current.onRelease(id);
    }
    redraw();
  };
  const fns = useRef({ strikeOne, releaseOne, pads, columns, from, disabled });
  fns.current = { strikeOne, releaseOne, pads, columns, from, disabled };
  const releaseAll = () => {
    for (const [id, h] of [...holding.current]) for (const by of [...h.by]) fns.current.releaseOne(by, id);
  };

  useEffect(() => {
    addEventListener("blur", releaseAll);
    return () => {
      removeEventListener("blur", releaseAll);
      releaseAll();
    };
  }, []);
  useEffect(() => {
    if (disabled) releaseAll();
  }, [disabled]);

  useEffect(() => {
    if (!computerKeyboard) return;
    const held = new Map<string, PadId>();
    const down = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || typing(e.target) || fns.current.disabled) return;
      const { pads, columns, from } = fns.current;
      const i = padKey(e.key, columns, pads.length, from);
      if (i < 0) return;
      const k = e.key.toLowerCase();
      held.set(k, pads[i].id);
      fns.current.strikeOne(`key:${k}`, pads[i].id, VELOCITY);
    };
    const up = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      const id = held.get(k);
      if (id === undefined) return;
      held.delete(k);
      fns.current.releaseOne(`key:${k}`, id);
    };
    addEventListener("keydown", down);
    addEventListener("keyup", up);
    return () => {
      removeEventListener("keydown", down);
      removeEventListener("keyup", up);
      for (const [k, id] of held) fns.current.releaseOne(`key:${k}`, id);
    };
  }, [computerKeyboard]);

  return (
    <div
      {...rootProps}
      data-slot="pads"
      data-disabled={disabled || undefined}
      className={className}
      role="group"
      aria-label={label}
      style={{ "--lofi-pad-columns": columns, "--lofi-pad-rows": Math.ceil(pads.length / columns) } as React.CSSProperties}
      onContextMenu={(e) => e.preventDefault()}
    >
      {pads.map((pad, i) => {
        const cell = padCell(i, columns, pads.length, from);
        const h = holding.current.get(pad.id);
        const level = Math.max(h ? h.velocity : 0, Math.min(1, Math.max(0, lit?.[pad.id] ?? 0)));
        const number = String(i + 1).padStart(2, "0");
        const end = (e: React.PointerEvent) => releaseOne(`pointer:${e.pointerId}`, pad.id);
        return (
          <button
            ref={padRef ? (el) => padRef(pad.id, el) : undefined}
            key={pad.id}
            type="button"
            data-slot="pad"
            data-held={h ? true : undefined}
            data-lit={level > 0 ? (level >= 0.5 ? "strong" : "soft") : undefined}
            data-selected={selected === pad.id || undefined}
            data-used={pad.used || undefined}
            data-root={pad.root || undefined}
            aria-label={`pad ${i + 1}, ${pad.label}`}
            aria-pressed={!!h}
            disabled={disabled}
            style={{
              ...(pad.hue === undefined ? null : toneStyle(pad.hue)),
              gridRow: cell.row,
              gridColumn: cell.column,
              "--lit": level,
            } as React.CSSProperties}
            // the app's names last: its own accessible name too, where it keeps one
            {...padProps?.(pad, i)}
            onPointerDown={(e) => {
              if (e.pointerType === "mouse" && e.button !== 0) return;
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                /* a pointer that is already gone */
              }
              // the higher on the pad, the harder the hit
              const r = e.currentTarget.getBoundingClientRect();
              strikeOne(`pointer:${e.pointerId}`, pad.id, strike(1 - (e.clientY - r.top) / r.height, soft));
            }}
            onPointerUp={end}
            onPointerCancel={end}
            onLostPointerCapture={end}
            onKeyDown={(e) => {
              if ((e.key === "Enter" || e.key === " ") && !e.repeat) {
                e.preventDefault();
                strikeOne("focus", pad.id, VELOCITY);
              }
            }}
            onKeyUp={(e) => (e.key === "Enter" || e.key === " ") && releaseOne("focus", pad.id)}
            onBlur={() => releaseOne("focus", pad.id)}
          >
            <span data-slot="pad-number" aria-hidden="true">
              {number}
              {pad.used ? " ·" : ""}
            </span>
            <span data-slot="pad-name" aria-hidden="true">{pad.label}</span>
            {pad.hue === undefined ? null : <span data-slot="pad-led" aria-hidden="true" />}
          </button>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------- step lane */

export type Step = {
  on: boolean;
  /** How loud (0..1): the step's height. 1 when not said. */
  level?: number;
  /** It may not play (a chance): a dotted outline. */
  maybe?: boolean;
  /** It plays this many times in its step: a broken bar. */
  repeat?: number;
};

export type StepLaneProps = {
  /** The sound's name: "kick". */
  label: string;
  steps: Step[];
  /** The step being played, or none. */
  playing?: number | null;
  /** Steps in a beat: a breath before each. */
  beat?: number;
  /** A step is switched on or off. */
  onToggle: (i: number) => void;
  /** A lit step's level is set (0..1), while dragged or by its arrows. */
  onLevel?: (i: number, level: number) => void;
  /** A lit step is picked (a long press, a right click): its detail. */
  onPick?: (i: number) => void;
  /** The picked step: a small square in its corner. */
  picked?: number | null;
  /** The lane's name plays its sound when this is given. */
  onPlay?: (velocity: number) => void;
  onRelease?: () => void;
  /** The lane's sound is the one in hand: its name outlined. */
  active?: boolean;
  /** The lane is muted: its M key in ink. */
  muted?: boolean;
  /** The lane plays alone: its S key in ink. */
  solo?: boolean;
  /** The lane's M key is pressed; the key is drawn when this is given. */
  onMute?: () => void;
  /** The lane's S key is pressed; the key is drawn when this is given. */
  onSolo?: () => void;
  disabled?: boolean;
  className?: string;
  style?: React.CSSProperties;
};

const PICK_MS = 320;
// pixels a lit step is dragged for its level to follow, and for the whole range
const SLOP = 4;
const RANGE = 96;

export function StepLane({
  label,
  steps,
  playing = null,
  beat = 4,
  onToggle,
  onLevel,
  onPick,
  picked = null,
  onPlay,
  onRelease = () => {},
  active = false,
  muted = false,
  solo = false,
  onMute,
  onSolo,
  disabled = false,
  className,
  style,
}: StepLaneProps) {
  // one gesture on a step: a tap switches it, a drag sets its level, a long press picks it
  const gesture = useRef<{ i: number; id: number; y: number; level: number; dragging: boolean; done: boolean; timer?: ReturnType<typeof setTimeout> } | null>(null);
  const playing$ = useRef(false);
  useEffect(
    () => () => {
      if (gesture.current?.timer) clearTimeout(gesture.current.timer);
    },
    [],
  );

  const end = (commit: boolean) => {
    const g = gesture.current;
    if (!g) return;
    if (g.timer) clearTimeout(g.timer);
    gesture.current = null;
    if (commit && !g.done && !g.dragging) onToggle(g.i);
  };
  const lvl = (s: Step) => Math.min(1, Math.max(0, s.level ?? 1));
  const said = (s: Step) =>
    !s.on ? "" : [lvl(s) < 1 ? `level ${Math.round(lvl(s) * 100)} %` : "", s.maybe ? "maybe" : "", (s.repeat ?? 1) > 1 ? `${s.repeat} repeats` : ""].filter(Boolean).join(", ");

  return (
    <div
      data-slot="step-lane"
      data-disabled={disabled || undefined}
      className={className}
      role="group"
      aria-label={`${label}, steps`}
      style={{ ...style, "--lofi-steps": steps.length } as React.CSSProperties}
      onContextMenu={(e) => e.preventDefault()}
    >
      {onPlay ? (
        <button
          type="button"
          data-slot="step-lane-label"
          data-active={active || undefined}
          aria-label={`${label}: play`}
          aria-pressed={active}
          disabled={disabled}
          onPointerDown={(e) => {
            if (e.pointerType === "mouse" && e.button !== 0) return;
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              /* a pointer that is already gone */
            }
            playing$.current = true;
            onPlay(VELOCITY);
          }}
          onPointerUp={() => playing$.current && ((playing$.current = false), onRelease())}
          onPointerCancel={() => playing$.current && ((playing$.current = false), onRelease())}
          onKeyDown={(e) => {
            if ((e.key === "Enter" || e.key === " ") && !e.repeat) {
              e.preventDefault();
              playing$.current = true;
              onPlay(VELOCITY);
            }
          }}
          onKeyUp={(e) => (e.key === "Enter" || e.key === " ") && playing$.current && ((playing$.current = false), onRelease())}
        >
          {label}
        </button>
      ) : (
        <span data-slot="step-lane-label" data-active={active || undefined} aria-hidden="true">
          {label}
        </span>
      )}
      {steps.map((s, i) => {
        const level = lvl(s);
        const repeat = Math.max(1, Math.round(s.repeat ?? 1));
        const detail = said(s);
        return (
          <button
            key={i}
            type="button"
            data-slot="step"
            data-on={s.on || undefined}
            data-beat={i % beat === 0 || undefined}
            data-playing={playing === i || undefined}
            data-picked={picked === i || undefined}
            data-maybe={(s.on && s.maybe) || undefined}
            data-repeat={s.on && repeat > 1 ? repeat : undefined}
            aria-label={`${label}, step ${i + 1}${detail ? `, ${detail}` : ""}`}
            aria-pressed={s.on}
            disabled={disabled}
            style={{ "--level": level, "--repeat": repeat } as React.CSSProperties}
            onPointerDown={(e) => {
              // the right button asks about a step; it never writes one
              if (e.pointerType === "mouse" && e.button !== 0) return;
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                /* a pointer that is already gone */
              }
              const g: NonNullable<typeof gesture.current> = { i, id: e.pointerId, y: e.clientY, level, dragging: false, done: false };
              if (s.on && onPick)
                g.timer = setTimeout(() => {
                  if (gesture.current !== g || g.dragging) return;
                  g.done = true;
                  onPick(i);
                }, PICK_MS);
              gesture.current = g;
            }}
            onPointerMove={(e) => {
              const g = gesture.current;
              if (!g || g.id !== e.pointerId || g.done || !s.on || !onLevel) return;
              const dy = g.y - e.clientY;
              if (!g.dragging && Math.abs(dy) < SLOP) return;
              if (!g.dragging) {
                g.dragging = true;
                if (g.timer) clearTimeout(g.timer);
              }
              onLevel(i, Math.round(Math.min(1, Math.max(0, g.level + dy / RANGE)) * 100) / 100);
            }}
            onPointerUp={(e) => gesture.current?.id === e.pointerId && end(true)}
            onPointerCancel={() => end(false)}
            onContextMenu={(e) => {
              e.preventDefault();
              if (s.on && onPick) onPick(i);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                if (!e.repeat) onToggle(i);
              } else if (s.on && onLevel && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
                e.preventDefault();
                onLevel(i, Math.round(Math.min(1, Math.max(0, level + (e.key === "ArrowUp" ? 0.1 : -0.1))) * 100) / 100);
              }
            }}
          >
            <span data-slot="step-fill" aria-hidden="true" />
          </button>
        );
      })}
      {onMute && (
        <button type="button" data-slot="step-lane-key" data-key="mute" aria-label={`${label}: mute`} aria-pressed={muted} disabled={disabled} onClick={onMute}>
          M
        </button>
      )}
      {onSolo && (
        <button type="button" data-slot="step-lane-key" data-key="solo" aria-label={`${label}: solo`} aria-pressed={solo} disabled={disabled} onClick={onSolo}>
          S
        </button>
      )}
    </div>
  );
}
