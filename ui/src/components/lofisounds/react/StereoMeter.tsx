// lofisounds' stereo meter (2.0.1, board 06's output): the left channel over
// the right, each a box 5 px high outlined in a hairline of ink, lit from the
// left in the lit-LED lime (`--led-lit`) on the level's curve (`levelShare`:
// 0 dBFS at nine tenths). Its word, a legend, after it ("output").
//
// It paints itself from its source (the same `LevelSource` a Level reads,
// `levels[0]` the left, `levels[1]` the right; one channel shows on both),
// writing only what changed: the level never re-renders React. Each frame
// is the level as it is: no easing, no transition, nothing scales but the
// lit line along its own box. A moving level is shown, not announced: its
// word says what it is the level of.
import { useEffect, useRef, type CSSProperties } from "react";
import { stereoShares } from "../core/geometry";
import type { LevelSource } from "../core/level";

export type StereoMeterProps = {
  /** The live level, in dB per channel: `levels[0]` left, `levels[1]` right. */
  source: LevelSource;
  /** The legend after it, in capitals ("output"); none by default. */
  label?: string;
  /** Its boxes' length in px (120, board 06's); "fill" takes the width it is given. */
  length?: number | "fill";
  className?: string;
  style?: CSSProperties;
};

export function StereoMeter({ source, label, length = 120, className, style }: StereoMeterProps) {
  const left = useRef<HTMLSpanElement>(null);
  const right = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let shown: [number, number] = [-1, -1];
    const paint = () => {
      const now = stereoShares(source.getSnapshot().levels);
      if (now[0] !== shown[0] && left.current) left.current.style.transform = `scaleX(${now[0]})`;
      if (now[1] !== shown[1] && right.current) right.current.style.transform = `scaleX(${now[1]})`;
      shown = now;
    };
    paint();
    return source.subscribe(paint);
  }, [source]);
  return (
    <span
      className={className ? `lofi-stereo ${className}` : "lofi-stereo"}
      data-slot="stereo-meter"
      data-fill={length === "fill" || undefined}
      style={{ ...(length === "fill" ? {} : ({ "--lofi-stereo": `${length}px` } as CSSProperties)), ...style }}
    >
      <span data-slot="stereo-meter-channels" aria-hidden="true">
        <span data-slot="stereo-meter-channel" data-channel="left">
          <span data-slot="stereo-meter-bar" ref={left} />
        </span>
        <span data-slot="stereo-meter-channel" data-channel="right">
          <span data-slot="stereo-meter-bar" ref={right} />
        </span>
      </span>
      {label && <span data-slot="stereo-meter-label">{label}</span>}
    </span>
  );
}
