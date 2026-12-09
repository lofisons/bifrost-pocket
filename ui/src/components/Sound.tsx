// The sound face: which sound, its seven macros, and, once opened, every
// part of the synth as a knob.
import { useCallback, useEffect, useRef, useState } from "react";
import { tx } from "../lib/i18n";
import Knob from "./kit/Knob";
import { app, act, live, track, setInstrument, selectTrack, sampleFromFile, addSample, refreshPads, engine, SAMPLE_SECONDS } from "../lib/app";
import { MACROS, type InstrumentSpec, type ParamSpec, type SamplerMode } from "../lib/api";
import { modesFor } from "../lib/sampler";
import Sampler from "./Sampler";
import { cx } from "../lib/dom";
import "./Sound.css";
import Toggle from "./kit/Toggle";
import List from "./kit/List";
import Tabs from "./kit/Tabs";
import Effects from "./Effects";
import { Display, Input, Led } from "./lofisounds/react/ui";
import { Button } from "./kit/Button";

interface Choice {
  label: string;
  category: string;
  spec: InstrumentSpec;
  octave?: number;
  open: boolean;
}
const ORDER = ["from the tracks", "synth kits", "chops", "bass", "keys", "pads", "leads", "yours"];
const canRecord = typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia;

export default function Sound() {
  const t = track();
  const catalog = app.info?.catalog;
  const drums = t?.kind === "drums";
  /** Every sound this kind of track can wear, filed by what it is. */
  const choices = ((): Choice[] => {
    if (!catalog) return [];
    if (drums)
      return catalog.kits.map((k) => ({
        label: k.label,
        category: k.category ?? "kits",
        spec: { type: "drums", kit: k.id },
        open: k.category === "synth kits",
      }));
    return [
      ...(catalog.macro_sounds ?? []).map((k) => ({
        label: k.label,
        category: k.category ?? "keys",
        spec: { type: "macro", name: k.label, patch: { ...k.patch } } as InstrumentSpec,
        octave: k.octave,
        open: true,
      })),
      ...catalog.presets.map((k) => ({
        label: k.label,
        category: k.category ?? "keys",
        spec: { type: "synth", preset: k.id } as InstrumentSpec,
        octave: k.octave,
        open: k.open ?? false,
      })),
      ...catalog.textures.map((k) => ({
        label: k.label,
        category: k.category ?? "pads",
        spec: { type: "granular", texture: k.id, sample: null } as InstrumentSpec,
        octave: k.octave,
        open: false,
      })),
    ];
  })();
  const categories = [...[...new Set(choices.map((c) => c.category))].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)), "yours"];
  const current = (() => {
    const i = t?.instrument;
    if (!i) return -1;
    return choices.findIndex(
      (c) =>
        (i.type === "macro" && c.spec.type === "macro" && c.spec.name === i.name) ||
        (i.type === "drums" && c.spec.type === "drums" && c.spec.kit === i.kit) ||
        (i.type === "synth" && c.spec.type === "synth" && c.spec.preset === i.preset) ||
        (i.type === "granular" && c.spec.type === "granular" && c.spec.texture === i.texture),
    );
  })();
  const name = (() => {
    const i = t?.instrument;
    if (!i) return "";
    if (i.type === "custom_synth" || i.type === "custom_kit" || i.type === "macro") return i.name;
    if (i.type === "sampler" || i.type === "sample_melodic" || i.type === "sample_kit" || (i.type === "granular" && i.sample != null)) return t?.name ?? "sample";
    return choices[current]?.label ?? i.type;
  })();
  const mine = (() => {
    const i = t?.instrument;
    return i?.type === "sampler" || i?.type === "sample_melodic" || i?.type === "sample_kit" || (i?.type === "granular" && i.sample != null);
  })();
  /** Only a synth has parts to open; a recording is what it is. */
  const openable = (choices[current]?.open ?? false) && t?.instrument.type !== "macro";
  const designed = t?.instrument.type === "custom_synth" || t?.instrument.type === "custom_kit" || t?.instrument.type === "macro";

  // the shelf on screen: the current sound's own, until another is picked
  const [picked, setPicked] = useState<string | null>(null);
  const shelf = picked && categories.includes(picked) ? picked : mine ? "yours" : (choices[current]?.category ?? categories[0]);
  useEffect(() => {
    // another track: back to its own shelf
    setPicked(null);
  }, [app.track]);

  function choose(c: Choice) {
    void setInstrument(c.spec, c.octave);
  }

  const macroValue = (i: number) => app.status?.tracks[app.track]?.macros[i] ?? t?.macros[i] ?? 0;
  const macroLabel = (id: string) => (catalog?.macros.find((m) => m.id === id)?.label ?? id).toLowerCase();

  // your own sounds: a file, or the microphone, and how the sampler plays them
  const sampler = t?.instrument.type === "sampler" ? t.instrument : null;
  const [chosen, setChosen] = useState<SamplerMode>("keys");
  useEffect(() => {
    setChosen(drums ? "hits" : "keys");
  }, [drums]);
  const modes = modesFor(drums);
  // the sound on the track says how it plays; the choice waits for the next recording
  const mode: SamplerMode = sampler?.settings.mode ?? (modes.includes(chosen) ? chosen : modes[0]);
  async function playAs(m: SamplerMode) {
    setChosen(m);
    if (!sampler || sampler.settings.mode === m) return;
    await act({ type: "set_sampler", track: app.track, settings: { ...sampler.settings, mode: m } });
    await refreshPads();
  }
  const [taking, setTaking] = useState<{ stop: () => Promise<AudioBuffer> } | null>(null);
  const [seconds, setSeconds] = useState(0);
  const keep = useRef<() => void>(() => {});
  keep.current = () => void recordToggle();
  useEffect(() => {
    if (!taking) return;
    // the microphone stops itself at the longest a recording is kept
    const began = performance.now();
    setSeconds(0);
    const tick = setInterval(() => {
      const s = (performance.now() - began) / 1000;
      setSeconds(Math.floor(s));
      if (s >= SAMPLE_SECONDS) keep.current();
    }, 250);
    return () => clearInterval(tick);
  }, [taking]);
  async function recordToggle() {
    if (taking) {
      const t = taking;
      setTaking(null);
      try {
        await addSample(await t.stop(), mode, "recording", app.track);
      } catch {
        app.note = "the recording could not be read";
      }
      return;
    }
    try {
      setTaking(await engine.record());
    } catch {
      app.note = "the microphone is not available here → use a file";
    }
  }
  const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

  // the designed sound: its parameters, from the engine's own table
  const specs = (t?.instrument.type === "macro" ? catalog?.macro_params : drums ? catalog?.drum_params : catalog?.synth_params) ?? [];
  const groups: { name: string; params: ParamSpec[] }[] = [];
  for (const p of specs) {
    const g = groups.find((x) => x.name === p.group);
    if (g) g.params.push(p);
    else groups.push({ name: p.group, params: [p] });
  }
  const patch = ((): Record<string, number> | null => {
    const i = t?.instrument;
    if (i?.type === "custom_synth" || i?.type === "macro") return i.patch;
    if (i?.type === "custom_kit") return i.pads[app.pad] ?? null;
    return null;
  })();

  const norm = (p: ParamSpec, v: number) => (p.log && p.min > 0 ? Math.log(v / p.min) / Math.log(p.max / p.min) : (v - p.min) / (p.max - p.min));
  function denorm(p: ParamSpec, n: number) {
    let v = p.log && p.min > 0 ? p.min * Math.pow(p.max / p.min, n) : p.min + n * (p.max - p.min);
    if (p.step > 0) v = Math.round(v / p.step) * p.step;
    return Math.min(p.max, Math.max(p.min, v));
  }
  function words(p: ParamSpec, v: number) {
    if (p.choices.length) return (p.choices[Math.round(v - p.min)] ?? "").toLowerCase();
    const n = Math.abs(v) >= 100 ? Math.round(v) : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2);
    return p.unit ? `${n} ${p.unit}` : `${n}`;
  }
  function turn(p: ParamSpec, n: number) {
    if (!patch) return;
    const v = denorm(p, n);
    patch[p.key] = v;
    live({ type: "set_sound_param", track: app.track, pad: drums ? app.pad : null, key: p.key, value: v });
  }

  async function removeTrack() {
    await act({ type: "remove_track", track: app.track });
    await selectTrack(Math.min(app.track, (app.project?.tracks.length ?? 1) - 1));
  }

  // the track's name: Svelte's one-way `value` and its `change` (on commit, not on every key)
  const renamed = useRef<(e: Event) => void>(() => {});
  renamed.current = (e) => {
    const v = (e.currentTarget as HTMLInputElement).value;
    void act({ type: "rename_track", track: app.track, name: v.trim() || name });
  };
  const nameEl = useRef<HTMLInputElement | null>(null);
  const nameRef = useCallback((el: HTMLInputElement | null) => {
    nameEl.current = el;
    if (!el) return;
    const on = (e: Event) => renamed.current(e);
    el.addEventListener("change", on);
    return () => el.removeEventListener("change", on);
  }, []);
  const tname = t?.name;
  useEffect(() => {
    if (nameEl.current && tname !== undefined && nameEl.current.value !== tname) nameEl.current.value = tname;
  }, [tname]);

  if (!t) return null;
  return (
    <div className="sound" data-s="Sound">
      <Display as="h2" size="title" className="name" data-pocket="sound-name">
        {name.toLowerCase()}
      </Display>

      <Tabs
        name="sound-shelf"
        className="shelves"
        label="kinds of sound"
        value={shelf}
        items={categories.map((c) => ({ value: c, label: tx(c) }))}
        onChange={(c) => setPicked(c)}
      />
      {shelf === "yours" ? (
        <div className="yours">
          <div className="tools">
            <span className="label">{tx("play it")}</span>
            {modes.includes("keys") && (
              <Button data-pocket="sample-melodic" aria-pressed={mode === "keys"} onClick={() => void playAs("keys")}>
                {tx("across the keys")}
              </Button>
            )}
            <Button data-pocket="sample-shot" aria-pressed={mode === "one_shot"} onClick={() => void playAs("one_shot")}>
              {tx("once, to its end")}
            </Button>
            <Button data-pocket="sample-kit" aria-pressed={mode === "hits"} onClick={() => void playAs("hits")}>
              {tx("a hit per pad")}
            </Button>
            {modes.includes("grains") && (
              <Button data-pocket="sample-granular" aria-pressed={mode === "grains"} onClick={() => void playAs("grains")}>
                {tx("as grains")}
              </Button>
            )}
          </div>
          <div className="tools">
            <Button data-pocket="sample-file" onClick={() => sampleFromFile(mode, app.track)}>{tx("from a file")}</Button>
            {canRecord && (
              <>
                <Button data-pocket="sample-record" className="lit" aria-pressed={!!taking} onClick={recordToggle}>
                  <Led signal={taking ? "stop" : "off"} blink={!!taking} />
                  {taking ? `${tx("stop and keep")} · ${clock(seconds)}` : tx("record the microphone")}
                </Button>
                <Toggle name="sample-tune" pressed={app.tuning} onPressed={(on) => (app.tuning = on)}>
                  {tx("tune first")}
                </Toggle>
              </>
            )}
          </div>
          <span className="label">{tx("up to a minute; it replaces this track's sound")}</span>
          {sampler && <Sampler track={app.track} />}
        </div>
      ) : (
        <List
          name="sound-choice"
          className="shelf"
          label={tx("sounds")}
          items={choices.filter((c) => c.category === shelf).map((c) => ({ value: c.label, label: c.label.toLowerCase() }))}
          value={choices.some((c) => c.category === shelf && c.label === name) ? name : null}
          onPick={(label) => {
            const c = choices.find((c) => c.category === shelf && c.label === label);
            if (c) choose(c);
          }}
        />
      )}

      <div className="knobs">
        {MACROS.map((m, i) => (
          <Knob
            key={i}
            value={macroValue(i)}
            name="sound-macro" label={macroLabel(m)}
            reset={m === "cutoff" ? 1 : m === "volume" ? 0.8 : m === "resonance" ? 0.1 : 0}
            onstart={() => live({ type: "touch", track: app.track, param: m, touching: true })}
            onchange={(v) => {
              t.macros[i] = v;
              live({ type: "set_macro", track: app.track, param: m, value: v });
            }}
            onend={() => void act({ type: "touch", track: app.track, param: m, touching: false })}
          />
        ))}
      </div>

      <Effects track={app.track} />

      <div className="tools">
        <Input
          data-pocket="track-name"
          type="text"
          className="tname"
          aria-label="name of the track"
          maxLength={24}
          defaultValue={t.name}
          ref={nameRef}
        />
        <Toggle name="track-mute" pressed={t.mute} onPressed={(mute) => act({ type: "set_mute", track: app.track, mute })}>
          mute
        </Toggle>
        <Toggle name="track-solo" pressed={t.solo} onPressed={(solo) => act({ type: "set_solo", track: app.track, solo })}>
          solo
        </Toggle>

        <Knob
          size={28}
          value={t.humanize}
          name="sound-loose" label="loose"
          reset={0.3}
          onchange={(v) => {
            t.humanize = v;
            live({ type: "set_humanize", track: app.track, amount: v });
          }}
        />
        <span className="grow"></span>
        <Button data-pocket="track-remove" disabled={(app.project?.tracks.length ?? 0) < 2} onClick={removeTrack}>
          {tx("remove track")}
        </Button>
      </div>

      {!designed && openable ? (
        <div className="tools">
          <Button data-pocket="sound-design" onClick={() => act({ type: "design_sound", track: app.track })}>{tx("open the sound")}</Button>
        </div>
      ) : patch ? (
        <>
          {drums && (
            <div className="label">
              pad {String(app.pad + 1).padStart(2, "0")} · {(app.pads[app.pad]?.label ?? "").toLowerCase()}
            </div>
          )}
          {groups.map((g, gi) => (
            <section key={gi}>
              <div className="group" data-pocket="sound-group">{g.name.toLowerCase()}</div>
              <div className="knobs small">
                {g.params.map((p, pi) => {
                  const v = patch[p.key] ?? p.min;
                  return (
                    <Knob
                      key={pi}
                      size={36}
                      value={norm(p, v)}
                      label={p.label.toLowerCase()}
                      format={(n) => words(p, denorm(p, n))}
                      name="sound-param"
                      onstart={() => void act({ type: "checkpoint", name: p.label.toLowerCase() })}
                      onchange={(n) => turn(p, n)}
                    />
                  );
                })}
              </div>
            </section>
          ))}
        </>
      ) : null}
    </div>
  );
}
