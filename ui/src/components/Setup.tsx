import { useEffect, useRef, useState } from "react";
import { tx, lang, setLang } from "../lib/i18n";
// The set face: the sets kept in this browser, this set's name, tempo and
// key, how recording behaves, and this device.
import Knob from "./kit/Knob";
import { tapTempo, app, act, live, saveFile, openFile, openSet, duplicateSet, removeSet, openDemo, engine } from "../lib/app";
import { NOTE_NAMES } from "../lib/api";
import KeyPicker from "./KeyPicker";
import StyleCards from "./StyleCards";
import { controllers, clearLayout, layoutFile, takeLayout } from "../lib/controllers/index";
import { cx } from "../lib/dom";
import "./Setup.css";

function saveLayout(name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([layoutFile(name)], { type: "application/json" }));
  a.download = `${name.replace(/[^\w-]+/g, "_")}.controller.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
async function openLayout(name: string) {
  const text = await engine.pickText(".json,application/json");
  if (!text) return;
  try {
    takeLayout(text, name);
  } catch (e) {
    app.note = (e as Error).message;
  }
}

const BPM = [40, 200];
const bpmNorm = (b: number) => (b - BPM[0]) / (BPM[1] - BPM[0]);
const DEMOS: [string, string][] = [
  ["shadow-walk.mjolnir", "shadow walk"],
  ["fog.mjolnir", "fog"],
  ["signal.mjolnir", "signal"],
];

function when(ms: number) {
  const d = (Date.now() - ms) / 1000;
  if (d < 90) return "now";
  if (d < 3600) return `${Math.round(d / 60)} min ago`;
  if (d < 86400) return `${Math.round(d / 3600)} h ago`;
  return `${Math.round(d / 86400)} d ago`;
}

// the name: typed freely, kept when it is changed (Svelte's `value` + `onchange`)
function NameInput({ value }: { value: string }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current && ref.current.value !== value) ref.current.value = value;
  }, [value]);
  useEffect(() => {
    const el = ref.current!;
    const change = () => void act({ type: "set_name", name: el.value });
    el.addEventListener("change", change);
    return () => el.removeEventListener("change", change);
  }, []);
  return <input ref={ref} type="text" aria-label="name" defaultValue={value} />;
}

export default function Setup() {
  const [choosing, setChoosing] = useState(false);
  const [keyOpen, setKeyOpen] = useState(false);

  const p = app.project;
  const kinds = app.info?.catalog.scales ?? [];
  const [removing, setRemoving] = useState<string | null>(null);
  const [countIn, setCountInState] = useState(0);

  async function record(patch: { quantize?: boolean }) {
    if (!p) return;
    const r = { ...p.record, ...patch };
    await act({ type: "set_record", notes: r.notes, automation: r.automation, quantize: r.quantize, song: r.song });
  }
  const tap = tapTempo;
  async function setCountIn(bars: number) {
    setCountInState(bars);
    await act({ type: "set_count_in", bars });
  }

  if (!p) return null;
  const names = [...new Set([...controllers.connected, ...Object.keys(controllers.layouts)])];
  return (
    <div className="set" data-s="Setup">
      <section>
        <div className="group">{tx("sets")}</div>
        <div className="sets" role="list">
          {app.sets.map((s) => (
            <div key={s.id} className={cx("row", { open: s.id === app.set })} role="listitem">
              <button className="plain pick" aria-current={s.id === app.set} onClick={() => openSet(s.id)}>
                <span className="sname">{s.name.toLowerCase()}</span>
                <span className="label">
                  {s.bpm} bpm · {s.tracks} tracks · {when(s.updated)}
                </span>
              </button>
              {removing === s.id ? (
                <>
                  <button
                    onClick={() => {
                      setRemoving(null);
                      void removeSet(s.id);
                    }}
                  >
                    {tx("remove for good")}
                  </button>
                  <button onClick={() => setRemoving(null)}>{tx("keep")}</button>
                </>
              ) : (
                <>
                  <button aria-label={`copy ${s.name}`} onClick={() => duplicateSet(s.id)}>
                    {tx("copy")}
                  </button>
                  <button aria-label={`remove ${s.name}`} onClick={() => setRemoving(s.id)}>
                    {tx("remove")}
                  </button>
                </>
              )}
            </div>
          ))}
        </div>
        <div className="line wrap">
          <button data-mjolnir="set-new" aria-expanded={choosing} onClick={() => setChoosing(!choosing)}>
            {tx("new set")}
          </button>
          <button onClick={openFile}>{tx("open a file")}</button>
          <button onClick={saveFile}>{tx("save this set to a file")}</button>
        </div>
        {choosing && <StyleCards ondone={() => setChoosing(false)} />}
        <div className="line wrap">
          <span className="label">{tx("listen to a demo")}</span>
          {DEMOS.map(([file, name], i) => (
            <button key={i} onClick={() => openDemo(file)}>
              {name}
            </button>
          ))}
        </div>
      </section>

      <section>
        <div className="group">{tx("this set")}</div>
        <div className="line">
          <NameInput value={p.name} />
        </div>
        <div className="knobs">
          <Knob
            value={bpmNorm(p.bpm)}
            label="tempo"
            range={[BPM[0], BPM[1]]}
            format={(v) => `${Math.round(BPM[0] + v * (BPM[1] - BPM[0]))} bpm`}
            reset={bpmNorm(84)}
            onstart={() => void act({ type: "checkpoint" })}
            onchange={(v) => {
              const bpm = Math.round(BPM[0] + v * (BPM[1] - BPM[0]));
              p.bpm = bpm;
              live({ type: "set_bpm", bpm });
            }}
          />
          <Knob
            value={p.swing}
            label="swing"
            reset={0}
            onstart={() => void act({ type: "checkpoint" })}
            onchange={(v) => {
              p.swing = v;
              live({ type: "set_swing", swing: v });
            }}
          />
          <div className="tempo">
            <button onClick={tap}>tap</button>
            <button aria-label="slower" onClick={() => act({ type: "set_bpm", bpm: p.bpm - 1 })}>
              −
            </button>
            <span className="big">{Math.round(p.bpm)}</span>
            <button aria-label="faster" onClick={() => act({ type: "set_bpm", bpm: p.bpm + 1 })}>
              +
            </button>
          </div>
        </div>
        <div className="line">
          <span className="label">key</span>
          <button aria-expanded={keyOpen} aria-pressed={keyOpen} onClick={() => setKeyOpen(!keyOpen)}>
            {NOTE_NAMES[p.scale.root % 12].toLowerCase()} {(kinds.find((k) => k.id === p.scale.kind)?.label ?? p.scale.kind).toLowerCase()}
          </button>
        </div>
        {keyOpen && <KeyPicker />}
      </section>

      <section>
        <div className="group">{tx("recording")}</div>
        <div className="line wrap">
          <button aria-pressed={app.status?.metronome ?? false} onClick={() => live({ type: "set_metronome", on: !app.status?.metronome })}>
            {tx("metronome")}
          </button>
          <button aria-pressed={p.record.quantize} onClick={() => record({ quantize: !p.record.quantize })}>
            {tx("snap to the grid")}
          </button>
          <span className="label">{tx("count in")}</span>
          {[0, 1, 2].map((b) => (
            <button key={b} aria-pressed={countIn === b} onClick={() => setCountIn(b)}>
              {b === 0 ? "none" : `${b} bar${b > 1 ? "s" : ""}`}
            </button>
          ))}
        </div>
      </section>

      <section>
        <div className="group">{tx("this device")}</div>
        <div className="line wrap">
          <button onClick={() => (app.help = true)}>{tx("how to play")}</button>
          <span className="label">{tx("language")}</span>
          <button aria-pressed={lang.code === "en"} onClick={() => setLang("en")}>
            english
          </button>
          <button aria-pressed={lang.code === "es"} onClick={() => setLang("es")}>
            español
          </button>
        </div>
        <div className="line wrap readings">
          <span>
            <span className="label">{tx("output")}</span> {Math.round(engine.sampleRate() / 100) / 10} kHz · {engine.latencyMs()} ms
          </span>
          <span>
            <span className="label">midi</span> {app.midi.length ? app.midi.join(", ").toLowerCase() : tx("no controller")}
          </span>
        </div>
      </section>

      <section data-mjolnir="controllers">
        <div className="group">{tx("controllers")}</div>
        <p className="label">{tx("right click or hold a knob, a pad or play, choose learn, then move a knob or press a key")}</p>
        {names.length ? (
          names.map((name, i) => {
            const l = controllers.layouts[name];
            return (
              <div key={i} className="line wrap" data-mjolnir="controller">
                <span className="cname">{name.toLowerCase()}</span>
                <span className="label">
                  {controllers.connected.includes(name) ? tx("connected") : tx("not connected")} · {l?.bindings.length ?? 0} {tx("learned")}
                </span>
                <button disabled={!l} onClick={() => clearLayout(name)}>
                  {tx("clear")}
                </button>
                <button disabled={!l} onClick={() => saveLayout(name)}>
                  {tx("export")}
                </button>
                <button onClick={() => openLayout(name)}>{tx("import")}</button>
              </div>
            );
          })
        ) : (
          <p className="label">{tx("no controller")}</p>
        )}
      </section>
    </div>
  );
}
