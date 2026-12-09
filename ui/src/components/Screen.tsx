import { useEffect, useRef, useState } from "react";
import { tx } from "../lib/i18n";
// The screen: the signal itself, drawn as sand. Every point is a real
// sample of what is sounding; older frames fade like a long exposure.
import { bandStyle, trackHue } from "../lib/bands";
import { app, act, signal, track, playing, tapTempo } from "../lib/app";
import { DEFAULT_METER, NOTE_NAMES } from "../lib/api";
import KeyPicker from "./KeyPicker";
import { Scope } from "./lofisounds/react/Scope";
import { Readout } from "./lofisounds/react/Readout";
import { clock } from "./lofisounds/core/geometry";
import { cx } from "../lib/dom";
import "./Screen.css";
import { Display, Led } from "./lofisounds/react/ui";
import { Button } from "./kit/Button";

// the last samples heard, read again each frame while the page is shown
const SCOPE = {
  getSnapshot: () => signal.scope,
  subscribe: (wake: () => void) => {
    let raf = 0;
    const tick = () => {
      wake();
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  },
};

/** `loud`: the track's name is the view's one loud word (when no sound panel shows it). */
export default function Screen({ loud = false }: { loud?: boolean }) {

  const s = app.status;
  const position = s ? `${s.bar + 1}.${s.beat + 1}` : "1.1";
  // the time it took to get there, at this tempo and meter
  const meter = app.project?.meter ?? DEFAULT_METER;
  const beats = (s?.bar ?? 0) * meter.beats + (s?.beat ?? 0);
  const seconds = (beats * (4 / meter.unit) * 60) / Math.max(1, app.project?.bpm ?? 120);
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

  const on = playing();
  const rec = app.project?.record.notes;
  return (
    <>
      <div className="screen" data-s="Screen" data-pocket="screen">
        <div className="sand" data-pocket="screen-scope" style={app.open && track() ? bandStyle(trackHue(track()!)) : undefined}>
          {/* inside a track the line's register is printed in the track's band;
              the four readings are the screen's own, in its corners */}
          <Scope
            source={SCOPE}
            label="the sound as it plays"
            style={{ height: "100%" }}
            topLeft={
              <div className="tl">
                {loud ? (
                  <span className="lofi-readout" data-slot="readout" data-pocket="screen-track">
                    <span data-slot="readout-label">{String(app.track + 1).padStart(2, "0")}</span>
                    <Display as="span" size="title" className="loud">
                      {sound.toLowerCase()}
                    </Display>
                  </span>
                ) : (
                  <Readout label={String(app.track + 1).padStart(2, "0")} value={sound.toLowerCase()} rootProps={{ "data-pocket": "screen-track" }} />
                )}
              </div>
            }
            topRight={
              <div className="tr">
                <Readout label="bar" value={position} sub={on ? clock(seconds) : undefined} rootProps={{ "data-pocket": "screen-position" }} />
              </div>
            }
            bottomLeft={
              <div className="bl">
                <Led signal={on ? (rec ? "stop" : "go") : "off"} />
                <span className={cx({ quiet: !on })}>{rec && on ? tx("recording") : on ? tx("playing") : tx("stopped")}</span>
              </div>
            }
            bottomRight={
              <div className="br">
                <Readout value={keyName} ariaLabel={`key: ${keyName}`} open={!!keyOpen} onPress={openKey} rootProps={{ "data-pocket": "screen-key" }} />
                <Readout value={bpm} unit="bpm" ariaLabel={`tempo: ${bpm} bpm`} open={!!tempo} onPress={openTempo} rootProps={{ "data-pocket": "screen-tempo" }} />
              </div>
            }
          />
        </div>
      </div>

      {keyOpen && (
        <div className="tempo keys" data-s="Screen" ref={sheet} role="group" aria-label="key" style={{ right: `${keyOpen.right}px`, top: `${keyOpen.top}px` }}>
          <KeyPicker />
        </div>
      )}

      {tempo && (
        <div className="tempo" data-s="Screen" ref={sheet} role="group" aria-label="tempo" style={{ right: `${tempo.right}px`, top: `${tempo.top}px` }}>
          <Button data-pocket="tempo-down-5" aria-label="slower by five" onClick={() => nudge(-5)}>
            −5
          </Button>
          <Button data-pocket="tempo-down" aria-label="slower" onClick={() => nudge(-1)}>
            −
          </Button>
          <span className="now">{bpm}</span>
          <Button data-pocket="tempo-up" aria-label="faster" onClick={() => nudge(1)}>
            +
          </Button>
          <Button data-pocket="tempo-up-5" aria-label="faster by five" onClick={() => nudge(5)}>
            +5
          </Button>
          <Button data-pocket="tempo-tap" onClick={tapTempo}>tap</Button>
        </div>
      )}
    </>
  );
}
