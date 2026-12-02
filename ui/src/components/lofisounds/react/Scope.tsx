// lofisounds' scope: the sound as it plays, drawn as sand. Every grain is a
// real sample; older frames fade like a long exposure (not when motion is
// reduced); the picture is held still on a rising zero crossing (a trigger).
// It paints itself from its source each frame: it never re-renders React.
// The trace is `--tone` where the scope sits in a thing that has one, else ink.
import { useEffect, useRef } from "react";
import { trigger } from "../core/geometry";

export type ScopeProps = {
  /** The latest samples, −1..1, read each frame. */
  read: () => ArrayLike<number>;
  /** The trace's colour, read each frame (a band's colour); ink when none. */
  tone?: () => string | null;
  gain?: number;
  label?: string;
  /** What the app hangs on the part as a whole (its name for it). */
  rootProps?: Record<string, string | undefined>;
  className?: string;
  children?: React.ReactNode;
};

export function Scope({ read, tone, gain = 1.6, label = "the sound as it plays", rootProps, className, children }: ScopeProps) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const src = useRef({ read, tone, gain });
  src.current = { read, tone, gain };
  useEffect(() => {
    const c = canvas.current!;
    const el = box.current!;
    const g = c.getContext("2d")!;
    let w = 0;
    let h = 0;
    let dpr = 1;
    const size = () => {
      dpr = Math.min(2, devicePixelRatio || 1);
      w = el.clientWidth;
      h = el.clientHeight;
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
    };
    size();
    const ro = new ResizeObserver(size);
    ro.observe(el);
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let seed = 1;
    const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const css = getComputedStyle(c);
      const bg = css.getPropertyValue("--ground").trim() || css.getPropertyValue("--background").trim();
      const fg = src.current.tone?.() || css.getPropertyValue("--ink").trim() || css.getPropertyValue("--foreground").trim();
      const faint = css.getPropertyValue("--faint").trim() || css.getPropertyValue("--border").trim();
      const k = src.current.gain;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      // the long exposure: the last frames stay, each a little fainter
      g.globalAlpha = still ? 1 : 0.22;
      g.fillStyle = bg;
      g.fillRect(0, 0, w, h);
      g.globalAlpha = 1;
      // the zero line in ticks
      g.fillStyle = faint;
      for (let x = 0; x < w; x += 8) g.fillRect(x, Math.round(h / 2), 1, 1);
      const s = src.current.read();
      const n = s.length;
      if (!n) return;
      const from = trigger(s);
      const span = Math.floor(n / 2);
      const amp = h * 0.42;
      g.fillStyle = fg;
      const grains = Math.max(1, Math.round(w / span) + 1);
      for (let i = 0; i < span; i++) {
        const a = s[from + i];
        const b = s[Math.min(n - 1, from + i + 1)];
        for (let j = 0; j < grains; j++) {
          const t = j / grains;
          const v = a + (b - a) * t;
          const x = ((i + t) / span) * w;
          const y = h / 2 - Math.max(-1, Math.min(1, v * k)) * amp;
          // sand: uneven weight, a few grains fall out
          const r = rnd();
          if (r < 0.17) continue;
          g.globalAlpha = 0.35 + 0.65 * r;
          g.fillRect(x, y, 1, 1);
        }
      }
      g.globalAlpha = 1;
    };
    draw();
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, []);
  return (
    <div {...rootProps} className={className ? `lofi-scope ${className}` : "lofi-scope"} ref={box}>
      <canvas ref={canvas} aria-label={label} />
      {children}
    </div>
  );
}
