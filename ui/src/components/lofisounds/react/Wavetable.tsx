// lofisounds' wavetable (2.0, the print): the table in a hairline frame of
// ink. The frame that plays in front, a 2 px line of ink over a flat fill
// (the thing's own colour, peach without one) down to its foot; a few of the
// other frames behind it in perspective, as hairlines of ink; the table's
// name in the top left corner, which frame of how many in the top right.
// Drawn at its box's own size, so the lines keep their weight at any width.
// A display.
import { useEffect, useRef, useState } from "react";
import { wavetable } from "../core/geometry";

export type WavetableProps = {
  /** The table's frames, each a cycle of samples. */
  frames: readonly (readonly number[])[];
  /** The frame that plays: a share of the table (0..1). */
  position: number;
  label?: string;
  /** The table's name, in the top left corner ("basic shapes"). */
  name?: string;
  className?: string;
};

// four frames behind read as the table's shape; more is a smear
const BEHIND = 4;
// the fill stops this far above the frame's lower edge
const FOOT = 10;

export function Wavetable({ frames, position, label = "wavetable", name, className }: WavetableProps) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 300, h: 120 });
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: Math.max(80, e.contentRect.width), h: Math.max(60, e.contentRect.height) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const { w, h } = size;
  const t = wavetable(frames, position * Math.max(0, frames.length - 1), w, h, BEHIND);
  // the fill runs from the line down to the frame's foot
  const foot = h - FOOT;
  const fill = t.count ? `${t.front}L${t.zero.x2.toFixed(1)} ${foot}L${t.zero.x1.toFixed(1)} ${foot}Z` : "";
  return (
    <div className={className ? `lofi-wavetable ${className}` : "lofi-wavetable"} data-slot="wavetable" ref={box}>
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={t.count ? `${name ?? label}, frame ${t.at + 1} of ${t.count}` : (name ?? label)}>
        {t.back.map((b, i) => (
          <path key={i} className="frame" d={b.path} strokeOpacity={b.opacity} />
        ))}
        {t.count > 0 && (
          <>
            <path className="wash" d={fill} />
            <path className="now" d={t.front} />
          </>
        )}
      </svg>
      {name ? (
        <span className="name" aria-hidden="true">
          {name}
        </span>
      ) : null}
      <span className="where" aria-hidden="true">
        {t.count ? `${t.at + 1} / ${t.count}` : ""}
      </span>
    </div>
  );
}
