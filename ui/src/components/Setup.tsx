import { useEffect, useRef, useState } from "react";
import { tx, lang, setLang } from "../lib/i18n";
// The set face: the sets kept in this browser, this set's name, tempo and
// key, how recording behaves, and this device.
import Knob from "./kit/Knob";
import { tapTempo, app, act, live, saveFile, sendToBifrost, openFile, openSet, duplicateSet, removeSet, openDemo, engine } from "../lib/app";
import { previewOf } from "../lib/library";
import { desktop } from "../lib/desktop";
import { Icon } from "./lofisounds/react/Icon";
import { NOTE_NAMES } from "../lib/api";
import KeyPicker from "./KeyPicker";
import StyleCards from "./StyleCards";
import { controllers, clearLayout, layoutFile, takeLayout } from "../lib/controllers/index";
import { cx } from "../lib/dom";
import "./Setup.css";
import Setting from "./kit/Setting";
import Scheme from "./kit/Scheme";
import Colours from "./Colours";
import { ButtonGroup, Input } from "./lofisounds/react/ui";
import { Button } from "./kit/Button";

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
  ["shadow-walk.lf", "shadow walk"],
  ["fog.lf", "fog"],
  ["signal.lf", "signal"],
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
  return <Input data-pocket="rename-input" ref={ref} type="text" aria-label="name" defaultValue={value} />;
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

  // A project's preview, heard from the list: the first thirty seconds of its song as last exported.
  const [hearing, setHearing] = useState<string | null>(null);
  const stopHearing = useRef<(() => void) | null>(null);
  useEffect(() => () => stopHearing.current?.(), []);
  async function hear(id: string) {
    stopHearing.current?.();
    stopHearing.current = null;
    if (hearing === id) return setHearing(null);
    const wav = await previewOf(id);
    if (!wav) return;
    setHearing(id);
    stopHearing.current = await engine.hear(wav, () => setHearing((now) => (now === id ? null : now))).catch(() => null);
  }

  if (!p) return null;
  const names = [...new Set([...controllers.connected, ...Object.keys(controllers.layouts)])];
  return (
    <div className="set" data-s="Setup">
      <section>
        <div className="group">{tx("projects")}</div>
        <div className="sets" role="list">
          {app.sets.map((s) => (
            <div key={s.id} className={cx("row", { open: s.id === app.set })} data-pocket="set-row" data-open={s.id === app.set ? "" : undefined} data-negative={s.id === app.set ? "" : undefined} role="listitem">
              <div className="pick">
                <Button variant="ghost" data-pocket="set-pick" aria-current={s.id === app.set} onClick={() => openSet(s.id)}>
                  <span className="sname" data-pocket="set-name">{s.name.toLowerCase()}</span>
                </Button>
                <span className="label meta">
                  {s.bpm} bpm · {s.tracks} tracks · {when(s.updated)}
                </span>
              </div>
              {removing === s.id ? (
                <>
                  <Button
                    data-pocket="set-remove-sure"
                    onClick={() => {
                      setRemoving(null);
                      void removeSet(s.id);
                    }}
                  >
                    {tx("remove for good")}
                  </Button>
                  <Button data-pocket="set-keep" onClick={() => setRemoving(null)}>{tx("keep")}</Button>
                </>
              ) : (
                <>
                  {s.preview && (
                    <Button data-pocket="set-hear" aria-pressed={hearing === s.id} aria-label={`${tx("hear its preview")}: ${s.name}`} title={tx("hear its preview")} onClick={() => void hear(s.id)}>
                      <Icon name={hearing === s.id ? "stop" : "play"} />
                    </Button>
                  )}
                  <Button data-pocket="set-copy" aria-label={`copy ${s.name}`} onClick={() => duplicateSet(s.id)}>
                    {tx("copy")}
                  </Button>
                  <Button data-pocket="set-remove" aria-label={`remove ${s.name}`} onClick={() => setRemoving(s.id)}>
                    {tx("remove")}
                  </Button>
                </>
              )}
            </div>
          ))}
        </div>
        <div className="line wrap">
          <Button data-pocket="set-new" aria-expanded={choosing} onClick={() => setChoosing(!choosing)}>
            {tx("new project")}
          </Button>
          <Button data-pocket="set-open-file" onClick={openFile}>{tx("open a file")}</Button>
          {desktop ? (
            <>
              <Button data-pocket="set-save-file" onClick={() => void saveFile()}>{tx("save")}</Button>
              <Button data-pocket="set-save-as" onClick={() => void saveFile("as")}>{tx("save as")}</Button>
              <Button data-pocket="set-folder" onClick={() => void desktop?.projects.reveal(app.file ?? undefined)}>{tx("show the folder")}</Button>
            </>
          ) : (
            <Button data-pocket="set-save-file" onClick={() => void saveFile()}>{tx("save this project to a file")}</Button>
          )}
          <Button data-pocket="set-send-bifrost" onClick={() => void sendToBifrost()}>{tx("send to bifrost")}</Button>
        </div>
        {choosing && <StyleCards ondone={() => setChoosing(false)} />}
        <div className="line wrap">
          <span className="label">{tx("listen to a demo")}</span>
          {DEMOS.map(([file, name], i) => (
            <Button data-pocket="set-demo" data-at={i} key={i} onClick={() => openDemo(file)}>
              {name}
            </Button>
          ))}
        </div>
      </section>

      <section>
        <div className="group">{tx("this project")}</div>
        <div className="line">
          <NameInput value={p.name} />
        </div>
        <div className="knobs">
          <Knob
            value={bpmNorm(p.bpm)}
            name="setup-tempo" label="tempo"
            range={[BPM[0], BPM[1]]}
            format={(v) => `${Math.round(BPM[0] + v * (BPM[1] - BPM[0]))} bpm`}
            reset={bpmNorm(84)}
            onstart={() => void act({ type: "checkpoint", name: "tempo" })}
            onchange={(v) => {
              const bpm = Math.round(BPM[0] + v * (BPM[1] - BPM[0]));
              p.bpm = bpm;
              live({ type: "set_bpm", bpm });
            }}
          />
          <Knob
            value={p.swing}
            name="setup-swing" label="swing"
            reset={0}
            onstart={() => void act({ type: "checkpoint", name: "swing" })}
            onchange={(v) => {
              p.swing = v;
              live({ type: "set_swing", swing: v });
            }}
          />
          <div className="tempo">
            <Button data-pocket="setup-tap" onClick={tap}>tap</Button>
            <Button data-pocket="setup-slower" aria-label="slower" onClick={() => act({ type: "set_bpm", bpm: p.bpm - 1 })}>
              −
            </Button>
            <span className="big">{Math.round(p.bpm)}</span>
            <Button data-pocket="setup-faster" aria-label="faster" onClick={() => act({ type: "set_bpm", bpm: p.bpm + 1 })}>
              +
            </Button>
          </div>
        </div>
        <div className="line">
          <span className="label">key</span>
          <Button data-pocket="setup-key" aria-expanded={keyOpen} aria-pressed={keyOpen} onClick={() => setKeyOpen(!keyOpen)}>
            {NOTE_NAMES[p.scale.root % 12].toLowerCase()} {(kinds.find((k) => k.id === p.scale.kind)?.label ?? p.scale.kind).toLowerCase()}
          </Button>
        </div>
        {keyOpen && <KeyPicker />}
      </section>

      <section>
        <div className="group">{tx("recording")}</div>
        <div className="line wrap">
          <Setting name="setup-metronome" on={app.status?.metronome ?? false} onChange={(on) => live({ type: "set_metronome", on })}>
            {tx("metronome")}
          </Setting>
          <Setting name="setup-snap" on={p.record.quantize} onChange={(quantize) => record({ quantize })}>
            {tx("snap to the grid")}
          </Setting>
          <span className="label">{tx("count in")}</span>
          <ButtonGroup aria-label={tx("count in")}>
            {[0, 1, 2].map((b) => (
              <Button data-pocket="setup-count-in" data-at={b} key={b} aria-pressed={countIn === b} onClick={() => setCountIn(b)}>
                {b === 0 ? "none" : `${b} bar${b > 1 ? "s" : ""}`}
              </Button>
            ))}
          </ButtonGroup>
        </div>
      </section>

      <section>
        <div className="group">{tx("this device")}</div>
        <div className="line wrap">
          <Button data-pocket="setup-help" onClick={() => (app.help = true)}>{tx("how to play")}</Button>
          <span className="label">{tx("language")}</span>
          <ButtonGroup aria-label={tx("language")}>
            <Button data-pocket="lang-en" aria-pressed={lang.code === "en"} onClick={() => setLang("en")}>
              english
            </Button>
            <Button data-pocket="lang-es" aria-pressed={lang.code === "es"} onClick={() => setLang("es")}>
              español
            </Button>
          </ButtonGroup>
        </div>
        <div className="line wrap">
          <span className="label">{tx("colours")}</span>
        </div>
        <div className="line">
          <Scheme />
        </div>
        <Colours />
        <div className="line wrap readings">
          <span>
            <span className="label">{tx("output")}</span> {Math.round(engine.sampleRate() / 100) / 10} kHz · {engine.latencyMs()} ms
          </span>
          <span>
            <span className="label">midi</span> {app.midi.length ? app.midi.join(", ").toLowerCase() : tx("no controller")}
          </span>
        </div>
      </section>

      <section data-pocket="controllers">
        <div className="group">{tx("controllers")}</div>
        <p className="label">{tx("right click or hold a knob, a pad or play, choose learn, then move a knob or press a key")}</p>
        {names.length ? (
          names.map((name, i) => {
            const l = controllers.layouts[name];
            return (
              <div key={i} className="line wrap" data-pocket="controller">
                <span className="cname">{name.toLowerCase()}</span>
                <span className="label">
                  {controllers.connected.includes(name) ? tx("connected") : tx("not connected")} · {l?.bindings.length ?? 0} {tx("learned")}
                </span>
                <Button data-pocket="controller-clear" data-at={i} disabled={!l} onClick={() => clearLayout(name)}>
                  {tx("clear")}
                </Button>
                <Button data-pocket="controller-export" data-at={i} disabled={!l} onClick={() => saveLayout(name)}>
                  {tx("export")}
                </Button>
                <Button data-pocket="controller-import" data-at={i} onClick={() => openLayout(name)}>{tx("import")}</Button>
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
