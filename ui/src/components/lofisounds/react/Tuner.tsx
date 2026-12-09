// The tuner, Bifrost Pocket's: the note at arm's length with its octave, the cents
// and the hertz under it, a ±50 ruler with a long middle tick and a needle.
// Within ±5 (`data-in-tune`) the sheet prints the span it must fall in in
// peach and the note off register (2.0: no signal colour). The needle is
// smoothed over about a tenth of a second so it reads still. The reference pitch (A4) is said,
// and settable when the app takes it.
//
// It paints itself from its source, like Level: the pitch never re-renders
// React. It announces only when its meaning changes ("in tune").
import { useEffect, useRef } from "react";
import { A4, A4_RANGE, centsText, hzText, hzToMidi, pitchOf, smoothPitch, type PitchSource } from "../core/pitch";
import { tuning } from "../core/geometry";
import { NumberBox } from "./ui/display";

export type TunerProps = {
  /** the pitch heard, pushed by the engine: `{ hz }`, null while nothing is heard */
  source: PitchSource;
  /** A4, in Hz (440) */
  reference?: number;
  /** given, the reference can be set (in `referenceRange`); without it, it is only said */
  onReferenceChange?: (hz: number) => void;
  /** where the reference can be set (415 … 466 Hz: baroque to modern orchestras) */
  referenceRange?: readonly [number, number];
  /** ms the needle takes to follow (100); 0 shows every reading as it comes */
  smoothing?: number;
  /** what is said while nothing is heard ("play a note") */
  idle?: string;
  /** its accessible name ("tuner") */
  label?: string;
  /** said when it comes in tune ("in tune") */
  inTuneText?: string;
};

const TICKS = [-50, -25, 0, 25, 50];

export function Tuner({
  source,
  reference = A4,
  onReferenceChange,
  referenceRange = A4_RANGE,
  smoothing = 100,
  idle = "play a note",
  label = "tuner",
  inTuneText = "in tune",
}: TunerProps) {
  const root = useRef<HTMLDivElement>(null);
  const note = useRef<HTMLSpanElement>(null);
  const octave = useRef<HTMLSpanElement>(null);
  const cents = useRef<HTMLSpanElement>(null);
  const hz = useRef<HTMLSpanElement>(null);
  const needle = useRef<HTMLSpanElement>(null);
  const status = useRef<HTMLSpanElement>(null);
  // read by the painter without resubscribing
  const opts = useRef({ reference, smoothing, idle, inTuneText });
  opts.current = { reference, smoothing, idle, inTuneText };
  const repaint = useRef(() => {});

  useEffect(() => {
    let shown: number | null = null;
    let heard: number | null = null;
    let raf = 0;
    let last = 0;
    // what is on the page, so only what changed is written
    const on = { note: "", octave: "", cents: "", hz: "", left: "", heard: false, inTune: false };
    const text = (el: HTMLElement | null, key: "note" | "octave" | "cents" | "hz", s: string) => {
      if (el && on[key] !== s) el.textContent = on[key] = s;
    };

    const paint = () => {
      const el = root.current;
      if (!el) return;
      const { reference, idle, inTuneText } = opts.current;
      const p = shown == null ? null : pitchOf(shown, reference);
      const r = p ? tuning(p.cents) : null;
      text(note.current, "note", p ? p.name : "–");
      text(octave.current, "octave", p ? String(p.octave) : "");
      text(cents.current, "cents", p ? centsText(p.cents) : idle);
      text(hz.current, "hz", p ? hzText(p.hz) : "");
      if (r && needle.current) {
        const left = `${(r.share * 100).toFixed(2)}%`;
        if (left !== on.left) needle.current.style.left = on.left = left;
      }
      const isHeard = !!p;
      if (isHeard !== on.heard) el.toggleAttribute("data-heard", (on.heard = isHeard));
      const inTune = !!r?.inTune;
      if (inTune !== on.inTune) {
        el.toggleAttribute("data-in-tune", (on.inTune = inTune));
        // said when it comes in tune; going out of tune is seen, not said
        if (status.current) status.current.textContent = inTune && p ? `${inTuneText}: ${p.name}${p.octave}` : "";
      }
    };

    const step = (now: number) => {
      const dt = last ? now - last : 16;
      last = now;
      shown = smoothPitch(shown, heard, dt, opts.current.smoothing);
      paint();
      // keep stepping until the needle has arrived (a hundredth of a cent)
      raf = shown != null && heard != null && Math.abs(heard - shown) > 1e-4 ? requestAnimationFrame(step) : 0;
      if (!raf) last = 0;
    };
    const wake = () => {
      if (!raf) raf = requestAnimationFrame(step);
    };
    const read = () => {
      heard = hzToMidi(source.getSnapshot().hz, opts.current.reference);
      if (heard == null || shown == null || Math.abs(heard - shown) > 0.5) {
        // silence, the first reading or a new note: shown at once
        shown = heard;
        paint();
        if (heard == null) return;
      }
      wake();
    };
    repaint.current = read;
    read();
    const off = source.subscribe(read);
    return () => {
      off();
      cancelAnimationFrame(raf);
      repaint.current = () => {};
    };
  }, [source]);

  // a new reference re-reads the pitch heard against it; new words are written
  useEffect(() => repaint.current(), [reference, idle, inTuneText]);

  const [lo, hi] = referenceRange;
  return (
    <div className="lofi-tuner" data-slot="tuner" ref={root} role="group" aria-label={label}>
      <div data-slot="tuner-reading">
        <span data-slot="tuner-note">
          <span data-slot="tuner-name" ref={note} />
          <span data-slot="tuner-octave" ref={octave} />
        </span>
        <span data-slot="tuner-detail">
          <span data-slot="tuner-cents" ref={cents} />
          <span data-slot="tuner-hz" ref={hz} />
        </span>
      </div>
      <div data-slot="tuner-ruler" aria-hidden="true">
        {TICKS.map((c) => (
          <span key={c} data-slot="tuner-tick" data-middle={c === 0 ? "" : undefined} style={{ left: `${50 + c}%` }} />
        ))}
        <span data-slot="tuner-needle" ref={needle} />
      </div>
      <span data-slot="tuner-status" role="status" ref={status} />
      {onReferenceChange ? (
        <div data-slot="tuner-reference">
          <NumberBox
            label="A4"
            unit="Hz"
            min={lo}
            max={hi}
            step={1}
            value={reference}
            onValueChange={(v) => {
              if (v != null && v >= lo && v <= hi) onReferenceChange(v);
            }}
          />
        </div>
      ) : (
        <span data-slot="tuner-reference">A4 = {reference} Hz</span>
      )}
    </div>
  );
}
