// A level as a line of the thing's own colour (`--tone`), on the meter's
// curve, with the highest level of the last moment held as a tick and a clip
// that stays lit until it is touched. It paints itself from its source,
// writing only what changed: the level never re-renders React. `from="right"`
// draws a gain reduction, in ink, from the right. Upright
// (`orientation="vertical"`) it rises from the bottom (a reduction falls from
// the top), beside a fader in a strip: since 2.0 a thin column outlined in
// 1 px that fills with ink, its held peak a vermilion tick across it.
import { useEffect, useRef, useState } from "react";
import { levelShare } from "../core/geometry";
import type { LevelSource } from "../core/level";

export type LevelProps = { source: LevelSource; from?: "left" | "right"; hold?: number; orientation?: "horizontal" | "vertical" };

export function Level({ source, from = "left", hold = 1500, orientation = "horizontal" }: LevelProps) {
  const bar = useRef<HTMLSpanElement>(null);
  const peak = useRef<HTMLSpanElement>(null);
  const [clipped, setClipped] = useState(false);
  const clear = useRef(() => {});
  const upright = orientation === "vertical";
  useEffect(() => {
    let shown = -1;
    let held = -1;
    let heldAt = 0;
    let lit = false;
    const paint = () => {
      if (!bar.current || !peak.current) return;
      let db = -120;
      for (const l of source.getSnapshot().levels) if (l > db) db = l;
      const share = Math.round(levelShare(db) * 500) / 500;
      if (share !== shown) {
        shown = share;
        bar.current.style.transform = upright ? `scaleY(${share})` : `scaleX(${share})`;
      }
      const now = performance.now();
      if (share >= held || now - heldAt > hold) {
        const moved = share !== held;
        held = share;
        heldAt = now;
        if (moved) {
          const at = from === "right" ? `${(1 - share) * 100}%` : `calc(${share * 100}% - 1px)`;
          if (upright) peak.current.style.bottom = at;
          else peak.current.style.left = at;
          peak.current.style.opacity = share > 0 ? "1" : "0";
        }
      }
      if (db > 0 && from === "left" && !lit) {
        lit = true;
        setClipped(true);
      }
    };
    paint();
    const off = source.subscribe(paint);
    // a cleared latch can light again
    clear.current = () => (lit = false);
    return off;
  }, [source, from, hold, upright]);
  // a moving level is shown, not announced: what it is the level of carries the name
  return (
    <span className="lofi-level" data-from={from} data-orientation={orientation}>
      <span className="bar" ref={bar} aria-hidden="true" />
      <span className="peak" ref={peak} aria-hidden="true" />
      {clipped && (
        <button
          className="clip"
          aria-label="clipped: touch to clear"
          title="clipped · touch to clear"
          onClick={() => {
            setClipped(false);
            clear.current();
          }}
        />
      )}
    </span>
  );
}
