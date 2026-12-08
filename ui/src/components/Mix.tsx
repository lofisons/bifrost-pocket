// The mix face: every track's level, place, and how much of it goes to the
// echo and to the room; then the master: the room itself, the pump, and
// the tape.
import { useState } from "react";
import Knob from "./kit/Knob";
import Fader from "./kit/Fader";
import { app, act, live, openCell, trackStyle, measureSong, slotAt, rowNow } from "../lib/app";
import type { Echo, Effect, MacroParam, Measure } from "../lib/api";
import { effectState, fromKnob, toKnob, valueWords } from "../lib/effects";
import Effects from "./Effects";
import MixIt from "./MixIt";
import { roleWords } from "../lib/mix";
import Setting from "./kit/Setting";
import { Device } from "./lofisounds/react/Device";

const ECHO_DEFAULT: Echo = { time: 380, sync: 4, feedback: 0.45, tone: 0.5, wobble: 0.25, drive: 0.2, ping: true };
import { loudnessLine, masterMeter, trackMeter } from "../lib/meters";
import { lang, tx } from "../lib/i18n";
import { useAction } from "../lib/action";
import { css, cx } from "../lib/dom";
import "./Mix.css";
import Toggle from "./kit/Toggle";
import { Button } from "./kit/Button";

const M = { volume: 6, reverb: 4, delay: 5 };

export default function Mix() {
  // what to fix: bounced and measured in a worker, the song playing on
  const [measuring, setMeasuring] = useState(false);
  const [found, setFound] = useState<Measure | null>(null);
  async function notes() {
    setMeasuring(true);
    try {
      setFound(await measureSong());
    } catch (e) {
      app.note = String(e);
    } finally {
      setMeasuring(false);
    }
  }

  const tracks = app.project?.tracks ?? [];
  const p = app.project;

  function macro(t: number, param: MacroParam, index: number, v: number) {
    tracks[t].macros[index] = v;
    live({ type: "set_macro", track: t, param, value: v });
  }
  const touch = (t: number, param: MacroParam, on: boolean) =>
    on ? live({ type: "touch", track: t, param, touching: true }) : void act({ type: "touch", track: t, param, touching: false });
  const shown = (t: number, i: number) => app.status?.tracks[t]?.macros[i] ?? tracks[t].macros[i];

  // on a phone a strip is its name, its fader and its gates; the rest opens
  // for one strip at a time
  const [more, setMore] = useState<number | null>(null);

  function master(key: "volume" | "tape" | "vinyl" | "warmth" | "space" | "pump" | "crush" | "age" | "width", v: number) {
    if (!p) return;
    p.master[key] = v;
    live({ type: "set_master", master: { ...p.master } });
  }
  // the shared tape echo: its knobs are the vendored unit's, its values the master's
  const echoSpec = app.info?.catalog.effects?.find((e) => e.id === "tape_echo");
  const ECHO_FIELDS: Record<string, keyof Echo> = { time: "time", sync: "sync", feedback: "feedback", tone: "tone", wobble: "wobble", drive: "drive", "ping pong": "ping" };
  const echo: Echo = { ...ECHO_DEFAULT, ...(p?.master.echo ?? {}) };
  function setEcho(field: keyof Echo, v: number | boolean, step = false) {
    if (!p) return;
    p.master.echo = { ...echo, [field]: v };
    const m = { type: "set_master" as const, master: { ...p.master } };
    if (step) void act(m);
    else live(m);
  }
  const echoAsEffect = (): Effect => ({ kind: "tape_echo", on: true, values: (echoSpec?.params ?? []).map((q) => { const f = ECHO_FIELDS[q.name]; const v = f ? echo[f] : 1; return typeof v === "boolean" ? (v ? 1 : 0) : v; }) });

  const loud = useAction(loudnessLine, undefined);

  if (!p) return null;
  return (
    <div className="mix" data-s="Mix">
      <MixIt />
      {tracks.map((t, i) => (
        <div key={i} className={cx("strip", { sel: app.track === i, open: more === i })} data-mjolnir="mix-strip" data-picked={app.track === i ? "" : undefined} style={css(trackStyle(t))}>
          <Button variant="ghost" data-mjolnir="mix-open" data-at={i} className={cx("plain name", { off: t.mute })} onClick={() => openCell(i, slotAt(i, rowNow()), rowNow())} title="open">
            <span className="chip"></span>
            <span className="called">{t.name.toLowerCase()}</span>
            {app.roles[t.id] && (
              <span className="role" data-mjolnir="mix-role" data-role={app.roles[t.id]} title={tx("what the mix heard it as")}>
                {tx(roleWords(app.roles[t.id]))}
              </span>
            )}
          </Button>
          <div className="fade">
            <Fader
              value={shown(i, M.volume)}
              label={`${t.name} level`}
              meter={trackMeter(i)}
              name="strip-level"
              showValue
              onstart={() => touch(i, "volume", true)}
              onchange={(v) => macro(i, "volume", M.volume, v)}
              onend={() => touch(i, "volume", false)}
            />
          </div>
          <div className="knobs">
            <Knob
              size={32}
              value={(t.pan + 1) / 2}
              label="pan"
              reset={0.5}
              bipolar
              range={[-100, 100]}
              name="strip-pan"
              format={(v) => (Math.abs(v * 2 - 1) < 0.02 ? "C" : `${v < 0.5 ? "L" : "R"}${Math.round(Math.abs(v * 2 - 1) * 100)}`)}
              showValue
              onchange={(v) => {
                t.pan = v * 2 - 1;
                live({ type: "set_pan", track: i, pan: t.pan });
              }}
            />
            <Knob
              size={32}
              value={shown(i, M.reverb)}
              name="strip-room" label="room"
              reset={0}
              showValue
              format={(v) => `${Math.round(v * 100)}`}
              onstart={() => touch(i, "reverb", true)}
              onchange={(v) => macro(i, "reverb", M.reverb, v)}
              onend={() => touch(i, "reverb", false)}
            />
            <Knob
              size={32}
              value={shown(i, M.delay)}
              name="strip-echo" label="echo"
              reset={0}
              showValue
              format={(v) => `${Math.round(v * 100)}`}
              onstart={() => touch(i, "delay", true)}
              onchange={(v) => macro(i, "delay", M.delay, v)}
              onend={() => touch(i, "delay", false)}
            />
          </div>
          <div className="gates">
            <Button data-mjolnir="mix-more" data-at={i} className="fx" aria-expanded={more === i} aria-label={`${t.name}: pan, room, echo`} onClick={() => setMore(more === i ? null : i)}>
              ···
            </Button>
            <Toggle name="mix-mute" pressed={t.mute} onPressed={(mute) => act({ type: "set_mute", track: i, mute })}>
              mute
            </Toggle>
            <Toggle name="mix-solo" pressed={t.solo} onPressed={(solo) => act({ type: "set_solo", track: i, solo })}>
              solo
            </Toggle>
            <Toggle name="mix-lock" pressed={!!t.mix_lock} aria-label={`${t.name}: ${tx("lock")}`} title={tx("mix it leaves it as it is")} onPressed={(locked) => act({ type: "set_mix_lock", track: i, locked })}>
              {tx("lock")}
            </Toggle>
          </div>
        </div>
      ))}

      <div className="strip master" data-mjolnir="mix-master">
        <span className="name">master</span>
        <p className="loud" data-mjolnir="master-loudness" ref={loud}></p>
        <Button className="notes" data-mjolnir="mix-notes" aria-busy={measuring} disabled={measuring} onClick={notes}>
          {measuring ? tx("listening…") : tx("notes")}
        </Button>
        <div className="fade">
          <Fader
            value={p.master.volume}
            label="master level"
            k={1.5}
            onstart={() => void act({ type: "checkpoint", name: "master level" })}
            meter={masterMeter()}
            name="master-level"
            showValue
            onchange={(v) => master("volume", v)}
          />
        </div>
        <div className="knobs wide">
          <Knob size={32} value={p.master.space} name="master-room" label="room size" reset={0.6} onstart={() => void act({ type: "checkpoint", name: "room size" })} showValue format={(v) => `${Math.round(v * 100)}`} onchange={(v) => master("space", v)} />
          <Knob size={32} value={p.master.pump} name="master-pump" label="pump" reset={0} onstart={() => void act({ type: "checkpoint", name: "pump" })} showValue format={(v) => `${Math.round(v * 100)}`} onchange={(v) => master("pump", v)} />
          <Knob size={32} value={p.master.tape} name="master-tape" label="tape" reset={0} onstart={() => void act({ type: "checkpoint", name: "tape" })} showValue format={(v) => `${Math.round(v * 100)}`} onchange={(v) => master("tape", v)} />
          <Knob size={32} value={p.master.vinyl} name="master-vinyl" label="vinyl" reset={0} onstart={() => void act({ type: "checkpoint", name: "vinyl" })} showValue format={(v) => `${Math.round(v * 100)}`} onchange={(v) => master("vinyl", v)} />
          <Knob size={32} value={p.master.warmth} name="master-warmth" label="warmth" reset={0} onstart={() => void act({ type: "checkpoint", name: "warmth" })} showValue format={(v) => `${Math.round(v * 100)}`} onchange={(v) => master("warmth", v)} />
          <Knob size={32} value={p.master.crush ?? 0} name="master-crush" label="crush" reset={0} onstart={() => void act({ type: "checkpoint", name: "crush" })} showValue format={(v) => `${Math.round(v * 100)}`} onchange={(v) => master("crush", v)} />
          <Knob size={32} value={p.master.age ?? 0} name="master-age" label="age" reset={0} onstart={() => void act({ type: "checkpoint", name: "age" })} showValue format={(v) => `${Math.round(v * 100)}`} onchange={(v) => master("age", v)} />
          <Knob size={32} value={p.master.width ?? 0.5} name="master-width" label="width" reset={0.5} bipolar range={[-100, 100]} onstart={() => void act({ type: "checkpoint", name: "width" })} showValue format={(v) => (Math.abs(v - 0.5) < 0.01 ? "as is" : `${Math.round(v * 200)} %`)} onchange={(v) => master("width", v)} />
        </div>
      </div>
      <div className="masterfx">
        {echoSpec && (
          <Device name={tx("echo")} on state={effectState(echoSpec, echoAsEffect())} rootProps={{ "data-mjolnir": "mix-echo" }}>
            {echoSpec.params.map((q, qi) => {
              const f = ECHO_FIELDS[q.name];
              if (!f) return null;
              const v = echo[f];
              if (typeof v === "boolean")
                return (
                  <Setting key={qi} name="echo-ping" on={v} onChange={(on) => setEcho(f, on, true)}>
                    {tx(q.name)}
                  </Setting>
                );
              return (
                <Knob
                  key={qi}
                  size={32}
                  name={`echo-${f}`}
                  label={tx(q.name)}
                  value={toKnob(q, v)}
                  reset={toKnob(q, q.default)}
                  range={q.kind === "amount" ? [0, 100] : [q.min, q.max]}
                  step={q.kind === "choice" || q.kind === "whole" ? 1 : undefined}
                  showValue
                  format={(n) => valueWords(q, fromKnob(q, n))}
                  onstart={() => void act({ type: "checkpoint", name: `echo ${q.name}` })}
                  onchange={(n) => setEcho(f, fromKnob(q, n))}
                />
              );
            })}
          </Device>
        )}
        <Effects track={null} />
      </div>
      {found && (
        <section className="found" data-mjolnir="mix-notes-list" aria-live="polite">
          <header>
            <span>
              {found.lufs <= -70 ? "–" : found.lufs.toFixed(1)} LUFS · {tx("aiming")} {found.target_lufs} · peak {found.true_peak.toFixed(1)}
            </span>
            <Button variant="ghost" data-mjolnir="mix-found-close" className="plain" aria-label={tx("close")} onClick={() => setFound(null)}>
              ×
            </Button>
          </header>
          {found.notes.length === 0 && <p>{tx("nothing to fix")}</p>}
          {found.notes.map((n, i) => (
            <p key={i} data-code={n.code}>
              {lang.code === "es" ? n.es : n.en}
            </p>
          ))}
        </section>
      )}
    </div>
  );
}
