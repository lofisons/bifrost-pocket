// lofisounds' tuner: the note, how far off in cents and in Hz, a needle on a
// ruler of ±50 cents eased over about 100 ms so it reads still, in tune
// within ±5, and the reference pitch said (A4 = 440 Hz). Silent: it is read,
// not announced, while it moves.
import { useEffect, useRef, useState } from "react";
import { ease, hertz, tuning } from "../core/geometry";

export type TunerProps = {
  /** What is heard: a MIDI note and cents off it, or nothing. */
  reading?: { note: number; cents: number } | null;
  a4?: number;
  /** A note's name: "a", "f♯". */
  name: (note: number) => string;
  /** Words: what to do when nothing is heard, in tune, too low, too high. */
  words?: { idle: string; inTune: string; low: string; high: string };
  /** What the app hangs on the part as a whole (its name for it). */
  rootProps?: Record<string, string | undefined>;
  className?: string;
};

const WORDS = { idle: "play a string", inTune: "in tune", low: "tighten", high: "loosen" };

export function Tuner({ reading, a4 = 440, name, words = WORDS, rootProps, className }: TunerProps) {
  const heard = !!reading;
  const [shown, setShown] = useState(reading?.cents ?? 0);
  const target = useRef(reading?.cents ?? 0);
  target.current = reading?.cents ?? 0;
  useEffect(() => {
    if (!heard) return;
    let raf = 0;
    let last = performance.now();
    const step = (now: number) => {
      setShown((s) => {
        const next = ease(s, target.current, now - last);
        return Math.abs(next - s) < 0.01 ? s : next;
      });
      last = now;
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [heard]);
  const t = tuning(shown);
  const inTune = heard && tuning(reading!.cents).inTune;
  return (
    <div {...rootProps} className={className ? `lofi-tuner ${className}` : "lofi-tuner"} data-in-tune={inTune ? "" : undefined} data-heard={heard ? "" : undefined}>
      <span className="note" data-slot="tuner-note">
        {heard ? name(reading!.note) : "–"}
      </span>
      <span className="cents">
        {heard ? `${reading!.cents > 0 ? "+" : reading!.cents < 0 ? "−" : ""}${Math.abs(reading!.cents).toFixed(0)} ¢ · ${hertz(reading!.note, reading!.cents, a4).toFixed(1)} Hz` : words.idle}
      </span>
      <div className="ruler" aria-hidden="true">
        {[-50, -25, 0, 25, 50].map((c) => (
          <span key={c} className="tick" data-zero={c === 0 ? "" : undefined} style={{ left: `${50 + c}%` }} />
        ))}
        {heard && <span className="needle" style={{ left: `${t.share * 100}%` }} />}
      </div>
      <span className="verdict">{inTune ? words.inTune : heard ? (reading!.cents < 0 ? words.low : words.high) : ""}</span>
      <span className="reference">A4 = {a4} Hz</span>
    </div>
  );
}
