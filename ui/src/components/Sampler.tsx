// A sampler sound's page: its recording drawn to cut (where it starts, ends
// and loops back to, its hits marked), how it plays, and its knobs. Start,
// end and the loop's point land on a zero crossing unless snap is off or
// shift is held. A handle's drag and a knob's turn are each one step of
// undo; a switch is one step of its own. The part, or each hit, can be kept
// as a WAV file.
import { useEffect, useState } from "react";
import { app, act, live, keepPart, keepHits } from "../lib/app";
import * as engine from "../lib/engine";
import { noteName, type SamplerSettings, type SamplerView } from "../lib/api";
import { cuts, hitPlaces, loops, ms, places, settle } from "../lib/sampler";
import { tx } from "../lib/i18n";
import Waveform from "./kit/Waveform";
import Knob from "./kit/Knob";
import Setting from "./kit/Setting";
import { Button } from "./kit/Button";
import "./Sampler.css";

/** A time knob turns on a square law: fine near zero, seconds at the top. */
const curve = (lo: number, hi: number) => ({
  to: (v: number) => Math.sqrt(Math.max(0, (v - lo) / (hi - lo))),
  from: (n: number) => Math.round(lo + n * n * (hi - lo)),
});
const ATTACK = curve(0, 2000);
const RELEASE = curve(1, 4000);
const narrow = () => typeof matchMedia !== "undefined" && matchMedia("(max-width: 600px)").matches;

export default function Sampler({ track }: { track: number }) {
  const t = app.project?.tracks[track];
  const spec = t?.instrument.type === "sampler" ? t.instrument : null;
  const [view, setView] = useState<SamplerView | null>(null);
  const sample = spec?.sample;
  useEffect(() => {
    if (sample === undefined) return;
    let gone = false;
    engine
      .call<SamplerView>({ type: "sampler_view", track, columns: 1024 })
      .then((v) => !gone && setView(v))
      .catch(() => !gone && setView(null));
    return () => {
      gone = true;
    };
  }, [track, sample]);
  if (!spec || !t) return null;
  const s = spec.settings;
  const frames = view?.frames ?? 1;
  const p = places(s, frames);
  const mode = s.mode;

  /** One step of undo opens here; what follows goes live until it is let go. */
  const begin = (what: string) => void act({ type: "checkpoint", name: `sampler ${what}` });
  function turn(next: SamplerSettings, free = true) {
    Object.assign(s, next);
    live({ type: "set_sampler", track, settings: next, free, live: true });
  }
  /** The settings as the engine kept them (snapped), then the project (its undo). */
  async function settleOn(next: SamplerSettings, free: boolean) {
    try {
      const kept = await engine.call<{ settings: SamplerSettings }>({ type: "set_sampler", track, settings: next, free, live: true });
      Object.assign(s, kept.settings);
    } catch (e) {
      app.note = String(e);
    }
    await act({ type: "get_project" });
  }
  /** A switch: a step of undo of its own. */
  const set = (change: Partial<SamplerSettings>) => void act({ type: "set_sampler", track, settings: { ...s, ...change } });

  const knobs: { name: string; label: string; show: boolean; el: React.ReactNode }[] = [
    {
      name: "sampler-root",
      label: tx("root"),
      show: mode === "keys" || mode === "grains",
      el: (
        <Knob
          size={36}
          name="sampler-root"
          label={tx("root")}
          value={(s.root - 24) / 72}
          range={[24, 96]}
          step={1}
          format={(n) => noteName(Math.round(24 + n * 72))}
          onstart={() => begin("root")}
          onchange={(n) => turn({ ...s, root: Math.round(24 + n * 72) })}
          onend={() => void act({ type: "get_project" })}
        />
      ),
    },
    {
      name: "sampler-pitch",
      label: tx("pitch"),
      show: mode !== "grains",
      el: (
        <Knob
          size={36}
          name="sampler-pitch"
          label={tx("pitch")}
          value={(s.pitch + 24) / 48}
          range={[-24, 24]}
          step={1}
          bipolar
          reset={0.5}
          format={(n) => `${Math.round(n * 48 - 24)} st`}
          onstart={() => begin("pitch")}
          onchange={(n) => turn({ ...s, pitch: Math.round(n * 48 - 24) })}
          onend={() => void act({ type: "get_project" })}
        />
      ),
    },
    {
      name: "sampler-fine",
      label: tx("fine"),
      show: mode !== "grains",
      el: (
        <Knob
          size={36}
          name="sampler-fine"
          label={tx("fine")}
          value={(s.fine + 100) / 200}
          range={[-100, 100]}
          step={1}
          bipolar
          reset={0.5}
          format={(n) => `${Math.round(n * 200 - 100)} ct`}
          onstart={() => begin("fine")}
          onchange={(n) => turn({ ...s, fine: Math.round(n * 200 - 100) })}
          onend={() => void act({ type: "get_project" })}
        />
      ),
    },
    {
      name: "sampler-attack",
      label: tx("attack"),
      show: mode !== "grains",
      el: (
        <Knob
          size={36}
          name="sampler-attack"
          label={tx("attack")}
          value={ATTACK.to(s.attack)}
          range={[0, 100]}
          format={(n) => ms(ATTACK.from(n))}
          onstart={() => begin("attack")}
          onchange={(n) => turn({ ...s, attack: ATTACK.from(n) })}
          onend={() => void act({ type: "get_project" })}
        />
      ),
    },
    {
      name: "sampler-release",
      label: tx("release"),
      show: mode !== "grains",
      el: (
        <Knob
          size={36}
          name="sampler-release"
          label={tx("release")}
          value={RELEASE.to(s.release)}
          range={[0, 100]}
          format={(n) => ms(RELEASE.from(n))}
          onstart={() => begin("release")}
          onchange={(n) => turn({ ...s, release: RELEASE.from(n) })}
          onend={() => void act({ type: "get_project" })}
        />
      ),
    },
    {
      name: "sampler-volume",
      label: tx("volume"),
      show: mode !== "grains",
      el: (
        <Knob
          size={36}
          name="sampler-volume"
          label={tx("volume")}
          value={s.volume}
          reset={0.8}
          format={(n) => `${Math.round(n * 100)}`}
          onstart={() => begin("volume")}
          onchange={(n) => turn({ ...s, volume: n })}
          onend={() => void act({ type: "get_project" })}
        />
      ),
    },
  ];

  return (
    <section className="sampler" data-s="Sampler" data-mjolnir="sampler" data-mode={mode} aria-label={tx("the recording")}>
      {view ? (
        <Waveform
          name="sampler-wave"
          label={tx("the recording")}
          title={t.name.toLowerCase()}
          peaks={view.peaks}
          seconds={view.frames / Math.max(1, view.rate)}
          start={cuts(mode) ? p.start : 0}
          end={cuts(mode) ? p.end : 1}
          loop={p.loop}
          hits={mode === "hits" ? hitPlaces(spec.cuts, frames) : []}
          disabled={!cuts(mode)}
          height={narrow() ? 120 : 150}
          onstart={() => begin("cut")}
          onchange={(v, d) => turn(settle(s, v, frames), d.free)}
          onend={(v, d) => void settleOn(settle(s, v, frames), d.free)}
        />
      ) : (
        <div className="label wait">{tx("reading the recording")}</div>
      )}
      {cuts(mode) ? (
        <div className="label">{!s.snap ? tx("drag a handle") : narrow() ? tx("drag a handle · it lands on a zero crossing") : tx("drag a handle · shift: off the zero crossings")}</div>
      ) : (
        <div className="label">{tx("the granular player reads all of it")}</div>
      )}

      <div className="switches">
        {loops(mode) && (
          <Setting name="sampler-loop" on={s.loop} onChange={(on) => set({ loop: on })}>
            {tx("loop")}
          </Setting>
        )}
        {cuts(mode) && (
          <>
            <Setting name="sampler-reverse" on={s.reverse} onChange={(on) => set({ reverse: on })}>
              {tx("reverse")}
            </Setting>
            <Setting name="sampler-normalise" on={s.normalise} onChange={(on) => set({ normalise: on })}>
              {tx("normalise")}
            </Setting>
            <Setting name="sampler-snap" on={s.snap} onChange={(on) => set({ snap: on })}>
              {tx("snap to zero")}
            </Setting>
          </>
        )}
      </div>

      <div className="knobs">
        {knobs
          .filter((k) => k.show)
          .map((k) => (
            <div key={k.name}>{k.el}</div>
          ))}
      </div>

      {cuts(mode) && (
        <div className="keeps">
          <Button data-mjolnir="sampler-keep" onClick={() => void keepPart(track)}>
            {tx("keep part as file")}
          </Button>
          {mode === "hits" && (
            <Button data-mjolnir="sampler-keep-hits" disabled={!spec.cuts.length} onClick={() => void keepHits(track)}>
              {tx("keep hits as files")}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
