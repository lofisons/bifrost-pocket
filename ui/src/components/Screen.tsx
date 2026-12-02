import { useEffect, useRef, useState } from "react";
import { tx } from "../lib/i18n";
// The screen: the signal itself, drawn as sand. Every point is a real
// sample of what is sounding; older frames fade like a long exposure.
import { toneColor, trackHue } from "../lib/bands";
import { app, act, signal, track, playing, tapTempo } from "../lib/app";
import { NOTE_NAMES } from "../lib/api";
import KeyPicker from "./KeyPicker";
import { cx } from "../lib/dom";
import "./Screen.css";

export default function Screen() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  const s = app.status;
  const position = s ? `${s.bar + 1}.${s.beat + 1}` : "1.1";
  // what the selected track is called (its sound, unless it was renamed)
  const sound = track()?.name ?? "";

  // ---- the tempo, changed where it is read
  const bpm = Math.round(app.project?.bpm ?? 0);
  // one sheet under the readings: the tempo, or the key
  const [tempo, setTempo] = useState<{ right: number; top: number } | null>(null);
  const [keyOpen, setKeyOpen] = useState<{ right: number; top: number } | null>(null);
  const sheet = useRef<HTMLDivElement | null>(null);
  const under = (e: React.MouseEvent) => {
    const b = (e.currentTarget as HTMLElement).closest(".br")!.getBoundingClientRect();
    return { right: Math.max(8, innerWidth - b.right - 8), top: b.bottom + 6 };
  };
  function openTempo(e: React.MouseEvent) {
    setKeyOpen(null);
    setTempo(tempo ? null : under(e));
  }
  function openKey(e: React.MouseEvent) {
    setTempo(null);
    setKeyOpen(keyOpen ? null : under(e));
  }
  const sc = app.project?.scale;
  const keyName = sc ? `${NOTE_NAMES[sc.root % 12].toLowerCase()} ${(app.info?.catalog.scales.find((k) => k.id === sc.kind)?.label ?? sc.kind).toLowerCase()}` : "";
  const nudge = (by: number) => act({ type: "set_bpm", bpm: Math.min(200, Math.max(40, bpm + by)) });
  useEffect(() => {
    if (!tempo && !keyOpen) return;
    const shut = () => {
      setTempo(null);
      setKeyOpen(null);
    };
    const away = (e: Event) => {
      const t = e.target as Element;
      if (!sheet.current?.contains(t) && !t.closest?.(".br")) shut();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      shut();
    };
    addEventListener("pointerdown", away, true);
    addEventListener("keydown", key, true);
    return () => {
      removeEventListener("pointerdown", away, true);
      removeEventListener("keydown", key, true);
    };
  }, [tempo, keyOpen]);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const box = boxRef.current!;
    const g = canvas.getContext("2d")!;
    let w = 0;
    let h = 0;
    let dpr = 1;
    const size = () => {
      dpr = Math.min(2, devicePixelRatio || 1);
      w = box.clientWidth;
      h = box.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    };
    size();
    const ro = new ResizeObserver(size);
    ro.observe(box);
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let seed = 1;
    const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const css = getComputedStyle(canvas);
      const bg = css.getPropertyValue("--ground").trim();
      // inside a track the trace is drawn in the track's colour
      const t = app.open ? track() : null;
      const fg = t ? toneColor(trackHue(t), document.documentElement.classList.contains("dark")) : css.getPropertyValue("--ink").trim();
      const faint = css.getPropertyValue("--faint").trim();
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      // the long exposure: the last frames stay, each a little fainter
      g.globalAlpha = still ? 1 : 0.22;
      g.fillStyle = bg;
      g.fillRect(0, 0, w, h);
      g.globalAlpha = 1;
      // a ruler: the zero line in ticks
      g.fillStyle = faint;
      for (let x = 0; x < w; x += 8) g.fillRect(x, Math.round(h / 2), 1, 1);
      const s = signal.scope;
      const n = s.length;
      // start on a rising zero crossing so the picture holds still
      let from = 0;
      for (let i = 1; i < n / 2; i++) {
        if (s[i - 1] <= 0 && s[i] > 0) {
          from = i;
          break;
        }
      }
      const span = n / 2;
      const gain = h * 0.42 * 1.6;
      g.fillStyle = fg;
      const grains = Math.max(1, Math.round(w / span) + 1);
      for (let i = 0; i < span; i++) {
        const a = s[from + i];
        const b = s[Math.min(n - 1, from + i + 1)];
        for (let k = 0; k < grains; k++) {
          const t = k / grains;
          const v = a + (b - a) * t;
          const x = ((i + t) / span) * w;
          const y = h / 2 - Math.max(-1, Math.min(1, v * 1.6)) * (gain / 1.6);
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

  const on = playing();
  const rec = app.project?.record.notes;
  return (
    <>
      <div className="screen" data-s="Screen" ref={boxRef}>
        <canvas ref={canvasRef}></canvas>
        <div className="tl">
          <span className="label">{String(app.track + 1).padStart(2, "0")}</span>
          <span>{sound.toLowerCase()}</span>
        </div>
        <div className="tr">
          <span className="label">bar</span>
          <span>{position}</span>
        </div>
        <div className="bl">
          <span className={cx("led", { gr: on && !rec, rd: on && rec })}></span>
          <span className={cx({ quiet: !on })}>{rec && on ? tx("recording") : on ? tx("playing") : tx("stopped")}</span>
        </div>
        <div className="br">
          <button className="plain read" aria-label={`key: ${keyName}`} aria-expanded={!!keyOpen} onClick={openKey}>
            {keyName}
          </button>
          <button className="plain read" aria-label={`tempo: ${bpm} bpm`} aria-expanded={!!tempo} onClick={openTempo}>
            <span>{bpm}</span>
            <span className="label">bpm</span>
          </button>
        </div>
      </div>

      {keyOpen && (
        <div className="tempo keys" data-s="Screen" ref={sheet} role="group" aria-label="key" style={{ right: `${keyOpen.right}px`, top: `${keyOpen.top}px` }}>
          <KeyPicker />
        </div>
      )}

      {tempo && (
        <div className="tempo" data-s="Screen" ref={sheet} role="group" aria-label="tempo" style={{ right: `${tempo.right}px`, top: `${tempo.top}px` }}>
          <button aria-label="slower by five" onClick={() => nudge(-5)}>
            −5
          </button>
          <button aria-label="slower" onClick={() => nudge(-1)}>
            −
          </button>
          <span className="now">{bpm}</span>
          <button aria-label="faster" onClick={() => nudge(1)}>
            +
          </button>
          <button aria-label="faster by five" onClick={() => nudge(5)}>
            +5
          </button>
          <button onClick={tapTempo}>tap</button>
        </div>
      )}
    </>
  );
}
