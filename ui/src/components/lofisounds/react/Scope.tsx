// The scope (2.0, the print): the signal itself as one 2 px line of ink in a
// hairline frame, over a faint grid of dots; behind it the same line printed
// again off register, 2.5 px down and to the right, in the thing's own colour
// (`--tone`) inside a parent that has one, in peach without. Flat: no trail,
// no blur. Every point is a real sample of what is sounding; the picture is
// held still on a rising zero crossing. Four readings may sit in its corners
// (its name top left, a level bottom right), in capitals.
//
// It paints a canvas from its source, like Level: the signal never
// re-renders React. A moving picture is silent: the canvas is hidden from
// screen readers, the readings are read as they are.
import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { SCOPE, trace, type WaveSource } from "../core/scope";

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

export function Scope({ source, topLeft, topRight, bottomLeft, bottomRight, height = 112, gain = SCOPE.gain, label, className, style }: ScopeProps) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stale = useRef(() => {});
  const gainNow = useRef(gain);
  gainNow.current = gain;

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
    const draw = (now: number) => {
      // a once-a-second look at the colours, for a tone set without a render
      if (++frames % 60 === 0) colours = null;
      const { ink, register } = colours ?? read();
      raf = now - heardAt < IDLE_MS && w > 0 ? requestAnimationFrame(draw) : 0;
      if (!w || !h) return;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      // a print has no trail: each frame is the whole picture
      g.clearRect(0, 0, w, h);
      // from a rising zero crossing, so the picture holds still
      const line = trace(source.getSnapshot(), w, h, gainNow.current);
      if (!line.length) return;
      g.lineWidth = SCOPE.line;
      g.lineJoin = "round";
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
