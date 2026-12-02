// lofisounds' fader: a hairline groove, the travel as a heavier line, a
// narrow cap, a tick at unity, and the level of what it sets as a line of the
// thing's own colour under it. Its behaviour is the headless fader's. A level
// is set in dB on a square-law travel: pass `dbTaper(k)` as `taper`.
// Controlled, as the knob is.
import { useRef } from "react";
import type { dbTaper } from "../core/geometry";
import type { LevelSource } from "../core/level";
import { Fader as F } from "../primitives/fader/react";
import type { FaderPublicState } from "../primitives/fader/core";
import { Level } from "./Level";

type Details = { reason?: string };

export type FaderProps = {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  largeStep?: number;
  defaultValue?: number;
  /** A level in dB: the travel, its range and where unity is (`dbTaper`). Overrides min and max. */
  taper?: ReturnType<typeof dbTaper>;
  label: string;
  disabled?: boolean;
  /** The value at rest beside the travel, for a mixer read at a glance (and on a phone, which cannot hover). */
  showValue?: boolean;
  format?: (value: number) => string;
  /** The live level (dB) of what it sets. */
  level?: LevelSource;
  onGestureStart?: () => void;
  onValueChange: (value: number, details: Details) => void;
  onValueCommitted?: (value: number, details: Details) => void;
};

export function Fader({
  value,
  min = 0,
  max = 1,
  step,
  largeStep,
  defaultValue,
  taper,
  label,
  disabled = false,
  showValue = false,
  format,
  level,
  onGestureStart = () => {},
  onValueChange,
  onValueCommitted = () => {},
}: FaderProps) {
  const lo = taper ? taper.min : min;
  const hi = taper ? taper.max : max;
  const moving = useRef(false);
  const show = (v: number) => (format ? format(v) : String(Math.round(v * 100) / 100));
  return (
    <div
      className="lofi-fader"
      data-show-value={showValue || undefined}
      style={taper ? ({ "--lofi-unity": taper.unity, "--lofi-unity-shown": "block" } as React.CSSProperties) : undefined}
    >
      <F.Root
        orientation="horizontal"
        value={value}
        min={lo}
        max={hi}
        step={step ?? (taper ? 0.1 : (hi - lo) / 1000)}
        largeStep={largeStep ?? (taper ? 3 : (hi - lo) / 10)}
        defaultValue={defaultValue}
        scale={taper?.scale ?? "linear"}
        disabled={disabled}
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
        <F.Control>
          <F.Track>
            <F.Indicator />
          </F.Track>
          <F.Thumb aria-label={label} getAriaValueText={(_: string, v: number) => show(v)} />
        </F.Control>
        <F.Value editable>{(state: FaderPublicState) => show(state.value)}</F.Value>
      </F.Root>
      {level && <Level source={level} />}
    </div>
  );
}
