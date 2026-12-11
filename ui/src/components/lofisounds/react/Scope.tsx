// The scope (2.0, the print): the signal itself as one 2 px line of ink in a
// hairline frame, over a faint grid of dots; behind it the same line printed
// again off register, 2.5 px down and to the right, in the thing's own colour
// (`--tone`) inside a parent that has one, in peach without. Flat: no trail,
// no blur. Every point is a real sample of what is sounding; the picture is
// held still on a rising zero crossing. Four readings may sit in its corners
// (its name top left, a level bottom right), in capitals.
//
// 2.0.2: `smooth` draws it like a cartoon: a few points softened into one
// curve that leans towards the sound instead of jumping to it, and settles
// flat a moment after it stops (Ragnarok's, under its disc).
//
// 2.0.1: the scope is the line alone, edge to edge on the ground, with no
// frame, no dots and no fill (as Ragnarok draws it under its clocks: the
// owner's choice over boards 03 and 04). A scope given a reading in a corner,
// or `framed`, is the screen it was: the hairline frame and the dots.
//
// It paints a canvas from its source, like Level: the signal never
// re-renders React. A moving picture is silent: the canvas is hidden from
// screen readers, the readings are read as they are.
import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { lean, SCOPE, shape, trace, type WaveSource } from "../core/scope";

export type ScopeProps = {
  /** the last samples heard, −1 … 1, pushed by the engine (Bifrost Pocket's are 512 a frame) */
  source: WaveSource;
  /** the readings in its corners: words, a LED, a button (the bottom two share a line) */
  topLeft?: ReactNode;
  topRight?: ReactNode;
  bottomLeft?: ReactNode;
  bottomRight?: ReactNode;
  /** its height in px (112); it takes its width from its parent */
  height?: number;
  /** how much louder the signal is drawn before it is held to the screen (1.6) */
  gain?: number;
  /** drawn like a cartoon: a few points softened into one curve that leans towards the sound
   * instead of jumping to it, and settles flat a moment after it stops (off: every sample) */
  smooth?: boolean;
  /** 2.0.1: the hairline frame and the grid of dots (a screen); on by default when a corner has a reading, else the line alone */
  framed?: boolean;
  /** its accessible name, if it should be found as a group (the readings are read either way) */
  label?: string;
  className?: string;
  style?: CSSProperties;
};

/** A reading's word, engraved (`bar`, `bpm`, a track's number). */
export function ScopeLabel({ children }: { children: ReactNode }) {
  return <span data-slot="scope-label">{children}</span>;
}

// the canvas carries the colours it draws with, as tokens, so the browser
// resolves them (color-mix included) and the drawing reads them back: the
// line in ink, its register in the thing's colour or peach
const INKS: CSSProperties = {
  color: "var(--ink)",
  outlineColor: "var(--tone, var(--peach))",
};

// a still picture stops asking for frames this long after the last samples came
const IDLE_MS = 2000;

export function Scope({ source, topLeft, topRight, bottomLeft, bottomRight, height = 112, gain = SCOPE.gain, framed, smooth = false, label, className, style }: ScopeProps) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stale = useRef(() => {});
  const gainNow = useRef(gain);
  gainNow.current = gain;
  const smoothNow = useRef(smooth);
  smoothNow.current = smooth;

  useEffect(() => {
    const el = box.current!;
    const cv = canvas.current!;
    const g = cv.getContext("2d");
    if (!g) return;
    let w = 0;
    let h = 0;
    let dpr = 1;
    const size = () => {
      dpr = Math.min(2, devicePixelRatio || 1);
      w = el.clientWidth;
      h = el.clientHeight;
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      stale.current();
    };

    // the colours, read again when the theme (or the tone) changes
    let colours: { ink: string; register: string } | null = null;
    const read = () => {
      const css = getComputedStyle(cv);
      return (colours = { ink: css.color, register: css.outlineColor });
    };
    stale.current = () => {
      colours = null;
      wake();
    };
    const theme = new MutationObserver(() => stale.current());
    for (const n of [document.documentElement, document.body]) theme.observe(n, { attributes: true, attributeFilter: ["class", "style", "data-theme"] });
    const dark = matchMedia("(prefers-color-scheme: dark)");
    const onDark = () => stale.current();
    dark.addEventListener("change", onDark);

    let raf = 0;
    let heardAt = performance.now();
    let frames = 0;
    let last = 0;
    // drawn: the line as it is now, leaning towards the sound a little each frame
    const drawn = new Float32Array(SCOPE.points);
    const draw = (now: number) => {
      // a once-a-second look at the colours, for a tone set without a render
      if (++frames % 60 === 0) colours = null;
      const { ink, register } = colours ?? read();
      const seconds = last ? (now - last) / 1000 : 1 / 60;
      last = now;
      let moving = false;
      if (smoothNow.current) {
        const target = shape(source.getSnapshot(), SCOPE.points, gainNow.current);
        const loud = target.some((v) => Math.abs(v) > 0.002);
        moving = lean(drawn, target, seconds, loud ? SCOPE.follow : SCOPE.settle);
      }
      raf = (now - heardAt < IDLE_MS || moving) && w > 0 ? requestAnimationFrame(draw) : 0;
      if (!raf) last = 0;
      if (!w || !h) return;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      // a print has no trail: each frame is the whole picture
      g.clearRect(0, 0, w, h);
      g.lineWidth = SCOPE.line;
      g.lineJoin = "round";
      if (smoothNow.current) {
        // a soft curve through the points: through the middle of each pair, bent at each point
        const n = drawn.length;
        const x = (i: number) => (i / (n - 1)) * w;
        const y = (i: number) => h / 2 - drawn[i] * h * SCOPE.reach;
        const curve = (colour: string, off: number) => {
          g.strokeStyle = colour;
          g.beginPath();
          g.moveTo(x(0) + off, y(0) + off);
          for (let i = 1; i < n - 1; i++) g.quadraticCurveTo(x(i) + off, y(i) + off, (x(i) + x(i + 1)) / 2 + off, (y(i) + y(i + 1)) / 2 + off);
          g.lineTo(x(n - 1) + off, y(n - 1) + off);
          g.stroke();
        };
        curve(register, SCOPE.register);
        curve(ink, 0);
        return;
      }
      // from a rising zero crossing, so the picture holds still
      const line = trace(source.getSnapshot(), w, h, gainNow.current);
      if (!line.length) return;
      const stroke = (colour: string, off: number) => {
        g.strokeStyle = colour;
        g.beginPath();
        for (let i = 0; i < line.length; i++) {
          if (i) g.lineTo(line[i][0] + off, line[i][1] + off);
          else g.moveTo(line[i][0] + off, line[i][1] + off);
        }
        g.stroke();
      };
      // its register first, printed off; then the ink over it
      stroke(register, SCOPE.register);
      stroke(ink, 0);
    };
    function wake() {
      heardAt = performance.now();
      if (!raf) raf = requestAnimationFrame(draw);
    }

    size();
    const ro = new ResizeObserver(size);
    ro.observe(el);
    const off = source.subscribe(wake);
    return () => {
      off();
      cancelAnimationFrame(raf);
      ro.disconnect();
      theme.disconnect();
      dark.removeEventListener("change", onDark);
      stale.current = () => {};
    };
  }, [source]);

  // a render may have moved it under another tone
  useEffect(() => stale.current());

  const corner = (where: string, node: ReactNode) =>
    node == null || node === false ? null : (
      <div data-slot="scope-reading" data-corner={where}>
        {node}
      </div>
    );
  return (
    <div
      className={className ? `lofi-scope ${className}` : "lofi-scope"}
      data-slot="scope"
      data-framed={(framed ?? [topLeft, topRight, bottomLeft, bottomRight].some((n) => n != null && n !== false)) || undefined}
      ref={box}
      role={label ? "group" : undefined}
      aria-label={label}
      style={{ height, ...style }}
    >
      <canvas data-slot="scope-canvas" ref={canvas} aria-hidden="true" style={INKS} />
      {corner("top-left", topLeft)}
      {corner("top-right", topRight)}
      {corner("bottom-left", bottomLeft)}
      {corner("bottom-right", bottomRight)}
    </div>
  );
}
