// lofisounds' position: where a song or a recording is, across its length,
// and a way to go to another moment. A hairline groove, what has played as
// the travel (in the thing's own colour, `--tone`, ink without one), and the
// one handle (an 8 × 8 square of ink on the ground, filled while dragged).
// Its behaviour is the headless fader's: a press jumps there, a drag scrubs,
// the arrows step a tenth of a second (Page five seconds), Home and End.
//
// Two hands drew it the same week, and both are kept:
// - in a transport (1.2, lowkey) the playhead is a hairline with the handle
//   at its foot, the song's sections or songs are short ticks (`marks`), and
//   the transport's readout says the time;
// - in a player (1.1.1, Ragnarok) a clock sits at each end, the moment and
//   the length (`clocks`), and the handle sits on the groove.
//
// The moment is live (`time`): the bar paints a tenth of a second at a time
// and re-renders itself, never the app. While dragged it shows where it would
// go; let go, it commits.
import { useRef, useState, useSyncExternalStore } from "react";
import { clockText, positionMarks } from "../core/geometry";
import type { TimeSource } from "../core/time";
import { Fader as F } from "../primitives/fader/react";

type Details = { reason?: string };

export type PositionProps = {
  /** The song's clock, in seconds, as a live source. */
  time: TimeSource;
  /** The song's length, in seconds. */
  duration: number;
  /** What it is the position of: "position", "song". */
  label: string;
  /** Times to mark on the groove: sections, the songs of a set. */
  marks?: readonly number[];
  /** A clock at each end, the moment and the length (a player's position). */
  clocks?: boolean;
  disabled?: boolean;
  /** How a time reads: the clock at each end and a screen reader's words. */
  format?: (seconds: number) => string;
  /** Once a gesture, before its first move. */
  onGestureStart?: () => void;
  /** While dragged, each moment it passes: where to hear it from, if the app scrubs live. */
  onSeek?: (seconds: number, details: Details) => void;
  /** Let go, or a key: go to this moment. */
  onSeekCommitted?: (seconds: number, details: Details) => void;
  className?: string;
};

/** The source read in tenths: what the eye and the clock can tell apart. */
export const useTenths = (time: TimeSource) =>
  useSyncExternalStore(time.subscribe, () => Math.floor(time.getSnapshot() * 10) / 10, () => 0);

export function Position({
  time,
  duration,
  label,
  marks = [],
  clocks = false,
  disabled = false,
  format = (t) => clockText(t, !clocks),
  onGestureStart = () => {},
  onSeek = () => {},
  onSeekCommitted = () => {},
  className,
}: PositionProps) {
  const now = useTenths(time);
  const moving = useRef(false);
  const [draft, setDraft] = useState<number | null>(null);
  const max = Math.max(0.1, duration);
  const value = Math.min(max, Math.max(0, draft ?? now));
  return (
    <div
      className={className ? `lofi-position ${className}` : "lofi-position"}
      data-clocks={clocks || undefined}
      data-dragging={draft !== null || undefined}
    >
      {clocks ? (
        <span className="lofi-clock" data-slot="position-at">
          {format(value)}
        </span>
      ) : null}
      <F.Root
        orientation="horizontal"
        value={value}
        min={0}
        max={max}
        step={0.1}
        largeStep={5}
        defaultValue={0}
        disabled={disabled || duration <= 0}
        onValueChange={(v: number, d: Details) => {
          if (!moving.current) {
            moving.current = true;
            onGestureStart();
          }
          setDraft(v);
          onSeek(v, d);
        }}
        onValueCommitted={(v: number, d: Details) => {
          moving.current = false;
          setDraft(null);
          onSeekCommitted(v, d);
        }}
      >
        <F.Control>
          <F.Track>
            <F.Indicator />
            {positionMarks(marks, duration).map((share) => (
              <span key={share} className="lofi-position-mark" style={{ left: `${share * 100}%` }} aria-hidden="true" />
            ))}
          </F.Track>
          <F.Thumb aria-label={label} getAriaValueText={(_: string, v: number) => `${format(v)} of ${format(duration)}`} />
        </F.Control>
      </F.Root>
      {clocks ? (
        <span className="lofi-clock" data-slot="position-length">
          {format(duration)}
        </span>
      ) : null}
    </div>
  );
}
