// lofisounds' fader: a hairline groove, the travel as a heavier line, a
// narrow cap, a tick at unity, and the level of what it sets as a line of the
// thing's own colour under it. Its behaviour is the headless fader's. A level
// is set in dB on a square-law travel: pass `dbTaper(k)` as `taper`.
// Controlled, as the knob is. Up (`orientation="vertical"`) it is a
// drawbar or a wheel, with its word under it; with `length="fill"` (1.4) it
// is a mixer's strip, filling the height it is given, its level beside it and
// its `marks` (0, −6, −12… dB) along the groove.
// 2.0: the groove is a 1 px thread and the cap a small plate outlined in ink
// with a line across it. In a strip the thread stands alone (no travel, no
// tick at unity), the level is an outlined column beside it and, with
// `showValue`, the value is under both; the strip itself (its band, its name,
// its M and S keys) is the app's.
import { useRef } from "react";
import { faderMarks, type dbTaper } from "../core/geometry";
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
  /** A typed text read in the unit shown ("40" on a percent is 0.4; "1.2k" on a frequency is 1200); null keeps the value. A bare number by default. */
  parse?: (text: string) => number | null;
  /** The live level (dB) of what it sets. */
  level?: LevelSource;
  /** Across (a mixer's row, the default) or up (a drawbar, a wheel). */
  orientation?: "horizontal" | "vertical";
  /** Where the travel is drawn from: the middle for a pitch wheel. */
  anchor?: number;
  /** Up, in px: its travel's length (96); "fill" fills the height it is given, as a mixer's strip does (1.4). */
  length?: number | "fill";
  /** Values marked beside the groove, in the fader's unit (dB on a taper: `[0, -6, -12, -24, -48]`), written short (1.4). */
  marks?: readonly number[];
  className?: string;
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
  parse,
  level,
  orientation = "horizontal",
  anchor,
  length = 96,
  marks,
  className,
  onGestureStart = () => {},
  onValueChange,
  onValueCommitted = () => {},
}: FaderProps) {
  const lo = taper ? taper.min : min;
  const hi = taper ? taper.max : max;
  const moving = useRef(false);
  const show = (v: number) => (format ? format(v) : String(Math.round(v * 100) / 100));
  // a mark is written short: "−6" on a taper, else as the value is shown
  const written = (v: number) => (taper ? faderMarks(taper, [v])[0].text : show(v));
  const fill = orientation === "vertical" && length === "fill";
  return (
    <div
      className={className ? `lofi-fader ${className}` : "lofi-fader"}
      data-show-value={showValue || undefined}
      data-orientation={orientation}
      data-fill={fill || undefined}
      data-anchor={anchor == null ? undefined : ""}
      data-marks={marks?.length ? "" : undefined}
      style={
        {
          ...(taper ? { "--lofi-unity": taper.unity, "--lofi-unity-shown": "block" } : {}),
          ...(orientation === "vertical" && !fill ? { "--lofi-fader": `${length}px` } : {}),
        } as React.CSSProperties
      }
    >
      <F.Root
        orientation={orientation}
        anchor={anchor}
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
          {marks?.map((m) => (
            <F.Mark key={m} value={m}>
              <span>{written(m)}</span>
            </F.Mark>
          ))}
          <F.Thumb aria-label={label} getAriaValueText={(_: string, v: number) => show(v)} />
        </F.Control>
        <F.Value editable parse={parse}>{(state: FaderPublicState) => show(state.value)}</F.Value>
      </F.Root>
      {orientation === "vertical" && <span className="lofi-fader-name">{label}</span>}
      {level && (orientation === "horizontal" || fill) && <Level source={level} orientation={orientation} />}
    </div>
  );
}
