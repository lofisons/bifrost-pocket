// lofisounds' knob: a ring of ticks, a hairline circle, the travel as an arc
// in the thing's own colour (`--tone`), a needle in ink. Its behaviour is the
// headless knob's (drag, wheel, keys, a typed value, ARIA, change and commit),
// on the UI SDK. Controlled: pass `value`, take it back from `onValueChange`.
import { useRef } from "react";
import { knob, knobSize } from "../core/geometry";
import { Knob as K } from "../primitives/knob/react";
import type { KnobPublicState } from "../primitives/knob/core";

type Details = { reason?: string };

export type KnobProps = {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  largeStep?: number;
  /** What a double click resets to. */
  defaultValue?: number;
  /** Where the travel starts from: the middle for a pan. */
  anchor?: number;
  scale?: "linear" | "log";
  label: string;
  /** Pixels; a finger gets 44 at least. */
  size?: number;
  disabled?: boolean;
  /** The value at rest under the word, for a row read at a glance (a mixer). */
  showValue?: boolean;
  /** The value in its unit, for the readout and a screen reader: "8.7 kHz". */
  format?: (value: number) => string;
  /** Once a gesture, before its first change: a step of undo. */
  onGestureStart?: () => void;
  onValueChange: (value: number, details: Details) => void;
  onValueCommitted?: (value: number, details: Details) => void;
  className?: string;
};

const coarse = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;

export function Knob({
  value,
  min = 0,
  max = 1,
  step,
  largeStep,
  defaultValue,
  anchor,
  scale = "linear",
  label,
  size = 32,
  disabled = false,
  showValue = false,
  format,
  onGestureStart = () => {},
  onValueChange,
  onValueCommitted = () => {},
  className,
}: KnobProps) {
  const px = knobSize(size, coarse);
  const upright = knob(px, 0.5).needleUp;
  const span = max - min;
  const moving = useRef(false);
  const show = (v: number) => (format ? format(v) : String(Math.round(v * 100) / 100));
  return (
    <K.Root
      value={value}
      min={min}
      max={max}
      step={step ?? (scale === "log" ? 0 : span / 1000)}
      largeStep={largeStep ?? span / 10}
      defaultValue={defaultValue}
      anchor={anchor}
      scale={scale}
      disabled={disabled}
      dragMode="vertical"
      className={className ? `lofi-knob ${className}` : "lofi-knob"}
      style={{ "--lofi-knob": `${px}px` } as React.CSSProperties}
      onValueChange={(v: number, d: Details) => {
        if (!moving.current) {
          moving.current = true;
          onGestureStart();
        }
        onValueChange(v, d);
      }}
      onValueCommitted={(v: number, d: Details) => {
        moving.current = false;
        onValueCommitted(v, d);
      }}
    >
      {(state: KnobPublicState) => {
        const drawing = knob(px, state.percent, state.anchorPercent);
        return (
          <>
            <K.Control>
              <svg width={px} height={px} viewBox={`0 0 ${px} ${px}`} aria-hidden="true">
                {drawing.ticks.map((t, i) => (
                  <line key={i} className={t.long ? "tick long" : "tick"} x1={t.from[0]} y1={t.from[1]} x2={t.to[0]} y2={t.to[1]} />
                ))}
                <circle className="ring" cx={drawing.ring.c} cy={drawing.ring.c} r={drawing.ring.r} />
                {drawing.travel && <path className="travel" d={drawing.travel} />}
              </svg>
              {/* the thumb is turned by the primitive; the needle is drawn upright in it */}
              <K.Thumb aria-label={label} getAriaValueText={(_: string, v: number) => show(v)}>
                {() => (
                  <svg width={px} height={px} viewBox={`0 0 ${px} ${px}`} aria-hidden="true">
                    <line className="needle" x1={upright.from[0]} y1={upright.from[1]} x2={upright.to[0]} y2={upright.to[1]} />
                  </svg>
                )}
              </K.Thumb>
            </K.Control>
            <K.Value editable>{(s: KnobPublicState) => show(s.value)}</K.Value>
            <span className="lofi-knob-name">{label}</span>
            {showValue && <span className="lofi-knob-at-rest">{show(state.value)}</span>}
          </>
        );
      }}
    </K.Root>
  );
}
