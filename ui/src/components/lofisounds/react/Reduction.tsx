// lofisounds' gain reduction: what a compressor or a limiter takes off, as
// a slot outlined in ink that fills with ink from the right (2.0: the level's
// slot laid down), with its scale under it (0, −6, −12 … in dB) and the number after it. It
// falls slowly (a pump is read, not a flicker). It paints itself each frame
// from `read` (the dB taken now, 0 or more): it never re-renders React.
import { useEffect, useRef, type ComponentProps } from "react";
import { reductionHeld, reductionMarks, reductionShare } from "../core/geometry";

export type ReductionProps = {
  /** The dB it takes off now (0 or more), read every frame. */
  read: () => number;
  /** What it is the reduction of, for a screen reader: "gain reduction of the compressor". */
  label: string;
  /** The scale's reach in dB. */
  range?: number;
  /** The word engraved before it. */
  legend?: string;
  className?: string;
} & Omit<ComponentProps<"div">, "children">;

const said = (db: number) => (db > 0 ? `−${db.toFixed(1)} dB` : "0.0 dB");

export function Reduction({ read, label, range = 12, legend = "reduction", className, ...rest }: ReductionProps) {
  const root = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const out = useRef<HTMLOutputElement>(null);
  const reader = useRef(read);
  useEffect(() => {
    reader.current = read;
  });
  useEffect(() => {
    let frame = 0;
    let held = 0;
    let shown = "";
    let last = performance.now();
    const paint = () => {
      const now = performance.now();
      held = reductionHeld(reader.current(), held, Math.min(0.5, (now - last) / 1000));
      last = now;
      if (bar.current) bar.current.style.transform = `scaleX(${reductionShare(held, range)})`;
      const text = said(held);
      if (text !== shown && out.current && root.current) {
        shown = text;
        out.current.textContent = text;
        root.current.setAttribute("aria-valuenow", held.toFixed(1));
        root.current.setAttribute("aria-valuetext", `taking ${held.toFixed(1)} dB off`);
      }
      frame = requestAnimationFrame(paint);
    };
    paint();
    return () => cancelAnimationFrame(frame);
  }, [range]);
  return (
    <div
      ref={root}
      className={className ? `lofi-reduction ${className}` : "lofi-reduction"}
      data-slot="reduction"
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={range}
      aria-valuenow={0}
      {...rest}
    >
      <span className="legend">{legend}</span>
      <span className="run" aria-hidden="true">
        <span className="bar" ref={bar} />
        {reductionMarks(range).map((m) => (
          <i key={m.db} style={{ right: `${m.share * 100}%` }}>
            {m.db ? `−${m.db}` : "0"}
          </i>
        ))}
      </span>
      <output ref={out}>0.0 dB</output>
    </div>
  );
}
