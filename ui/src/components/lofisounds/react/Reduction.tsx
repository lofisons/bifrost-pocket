// lofisounds' gain reduction: how much a compressor holds back, as a line in
// ink drawn from the right on a 0 / −6 / −12 dB scale, with its value in
// figures. It falls at once and comes back slowly, so the eye can follow it;
// it paints itself, so a moving reduction never re-renders React.
import { useEffect, useRef } from "react";
import { reductionEase, reductionShare, reductionText } from "../core/geometry";

export type ReductionProps = {
  /** The reduction now, in dB (0 or less); read every frame. */
  read: () => number;
  /** How many dB the whole line is. */
  range?: number;
  /** The word before the line. */
  label?: string;
  rootProps?: Record<string, string | undefined>;
  className?: string;
};

export function Reduction({ read, range = 12, label = "reduction", rootProps, className }: ReductionProps) {
  const line = useRef<HTMLSpanElement>(null);
  const value = useRef<HTMLElement>(null);
  const reader = useRef(read);
  reader.current = read;
  useEffect(() => {
    let shown = 0;
    let at = performance.now();
    let text = "";
    let frame = 0;
    const paint = (t: number) => {
      shown = reductionEase(shown, Math.min(0, reader.current() || 0), t - at);
      at = t;
      if (line.current) line.current.style.transform = `scaleX(${reductionShare(shown, range).toFixed(3)})`;
      const next = reductionText(shown);
      if (value.current && next !== text) value.current.textContent = text = next;
      frame = requestAnimationFrame(paint);
    };
    frame = requestAnimationFrame(paint);
    return () => cancelAnimationFrame(frame);
  }, [range]);
  const half = Math.round(range / 2);
  return (
    <div {...rootProps} className={className ? `lofi-reduction ${className}` : "lofi-reduction"} data-slot="reduction">
      <span className="lbl">{label}</span>
      <span data-slot="reduction-line" aria-hidden="true">
        <span ref={line} data-slot="reduction-held" />
        <i style={{ right: 0 }}>0</i>
        <i style={{ right: "50%" }}>−{half}</i>
        <i style={{ right: "100%" }}>−{range}</i>
      </span>
      <b ref={value} data-slot="reduction-value" aria-hidden="true">
        {reductionText(0)}
      </b>
    </div>
  );
}
