import { useEffect, useState } from "react";
import { controllers, learnable } from "./lib/controllers/index";
import { tx } from "./lib/i18n";
import Screen from "./components/Screen";
import Loops from "./components/Loops";
import Track from "./components/Track";
import Song from "./components/Song";
import Sound from "./components/Sound";
import Setup from "./components/Setup";
import Mix from "./components/Mix";
import Punch from "./components/Punch";
import Help from "./components/Help";
import Welcome from "./components/Welcome";
import Export from "./components/Export";
import Tuner from "./components/Tuner";
import { Icon } from "./components/lofisounds/react/Icon";
import LoopShelf from "./components/LoopShelf";
import { app, act, start, togglePlay, toggleRecord, playing, engine, openText, openFile, saveFile, newSet, addSample, run, type Face } from "./lib/app";
import { ACTIONS } from "./lib/api";
import { raw, useStore } from "./lib/store";
import { useAction } from "./lib/action";
import { cx } from "./lib/dom";
import "./App.css";

const FACES: Face[] = ["loops", "song", "mix", "set"];
const snapshot = <T,>(v: T): T => (v == null ? v : structuredClone(raw(v)));

function go(f: Face) {
  app.face = f;
  app.open = false;
}

function key(e: KeyboardEvent) {
  if ((e.target as HTMLElement).tagName === "INPUT") return;
  const mod = e.metaKey || e.ctrlKey;
  if (e.code === "Space") {
    e.preventDefault();
    void togglePlay();
  } else if (mod && e.key.toLowerCase() === "z") {
    e.preventDefault();
    void act({ type: e.shiftKey ? "redo" : "undo" });
  } else if (e.key === "?") {
    app.help = !app.help;
  } else if (e.key === "Escape" && (app.help || app.exporting)) {
    app.help = false;
    app.exporting = false;
  } else if (e.key === "Escape" && app.open && !e.defaultPrevented) {
    // (a sheet or a menu that Escape just closed has already answered it)
    app.open = false;
  } else if (e.key === "Tab" && !mod) {
    e.preventDefault();
    const i = FACES.indexOf(app.face);
    go(FACES[(i + (e.shiftKey ? FACES.length - 1 : 1)) % FACES.length]);
  }
}

export default function App() {
  // the whole interface is drawn from the store: drawn again when it changes
  useStore();
  const [wide, setWide] = useState(false);
  const learn = useAction(learnable, undefined);

  useEffect(() => {
    const mq = matchMedia("(min-width: 860px)");
    const fit = () => setWide(mq.matches);
    fit();
    mq.addEventListener("change", fit);
    void start();
    const wake = () => engine.wake();
    addEventListener("pointerdown", wake, true);
    addEventListener("keydown", wake, true);
    addEventListener("keydown", key);

    // a set handed over by the system: a desktop app's "open with", an
    // installed web app's file handler, or a file dropped on the window
    addEventListener("mjolnir-open", (e) => void openText((e as CustomEvent<string>).detail));
    const queue = (window as { launchQueue?: { setConsumer: (f: (p: { files: { getFile: () => Promise<File> }[] }) => void) => void } }).launchQueue;
    queue?.setConsumer(async (p) => {
      const file = await p.files[0]?.getFile();
      if (file) void openText(await file.text());
    });
    addEventListener("dragover", (e) => e.preventDefault());
    addEventListener("drop", async (e) => {
      e.preventDefault();
      const file = e.dataTransfer?.files?.[0];
      if (!file) return;
      if (/\.(mjolnir|yggdrasil|tinydaw|json)$/i.test(file.name)) return void openText(await file.text());
      // anything else is taken for sound: it becomes a new track
      try {
        const audio = await engine.decode(await file.arrayBuffer());
        await addSample(audio, "melodic", file.name.replace(/\.[^.]+$/, "").slice(0, 24));
      } catch {
        app.note = "that file is neither a set nor a sound";
      }
    });
    // the Android app: its back button, and leaving it
    const host = window as { mjolnirBack?: () => boolean; mjolnirPause?: () => void; mjolnir?: unknown };
    // the one door, for a script or a test: every action by name, and what the screen holds
    host.mjolnir = { actions: ACTIONS, run, project: () => snapshot(app.project), status: () => snapshot(app.status) };
    host.mjolnirBack = () => {
      if (app.help) app.help = false;
      else if (app.open) app.open = false;
      else if (app.face !== "loops") app.face = "loops";
      else return false;
      return true;
    };
    host.mjolnirPause = () => {
      if (playing()) void act({ type: "stop" });
    };
    // the menu of a desktop app
    addEventListener("mjolnir-menu", (e) => {
      const what = (e as CustomEvent<string>).detail;
      if (what === "new") void newSet();
      else if (what === "open") void openFile();
      else if (what === "save") void saveFile();
      else if (what === "export") app.exporting = true;
      else if (what === "undo" || what === "redo") void act({ type: what });
      else if (what === "help") app.help = true;
    });
  }, []);

  const scenes = app.project?.scenes ?? [];
  const recording = (app.project?.record.notes ?? false) && playing();

  // one sentence: what is wrong, else what is happening
  const sentence = (() => {
    if (app.note) return tx(app.note);
    if (controllers.learning) return `${tx("learn")} ${controllers.learning.part} · ${tx("move a knob or press a key")}`;
    if (controllers.said) return controllers.said;
    if (app.busy) return tx(app.busy);
    if (!app.awake) return tx("touch to wake the sound");
    const s = app.status;
    if (s?.count_in) return `${tx("count in")} ${s.count_in}`;
    if (recording) return tx("recording · play the pads");
    if (s?.song_mode && playing()) return tx("playing the timeline");
    if (playing()) return `${tx("playing")} · ${(scenes[app.section]?.name ?? "").toLowerCase()}`;
    if (app.face === "loops" && !app.open) return tx(app.project?.tracks.some((t) => t.slots.some(Boolean)) ? "click: play · double: open · hold: more" : "touch + to begin");
    return tx("stopped");
  })();

  return (
    <>
      {app.failed ? (
        <main className="failed" data-s="App">
          <p>mjolnir could not start: {app.failed}</p>
          <p>→ reload the page; a recent browser is needed (Chrome, Firefox or Safari).</p>
          <p>nothing was lost.</p>
        </main>
      ) : !app.ready ? (
        <main className="failed" data-s="App">
          <p>{tx("loading the engine")}</p>
        </main>
      ) : (
        <div className={cx("shell", { wide })} data-s="App">
          <header className="bar">
            <span className="app">mjolnir</span>
            <div className="nav" role="tablist">
              {FACES.map((f) => (
                <button key={f} className="plain tab" role="tab" aria-selected={app.face === f} onClick={() => go(f)}>
                  {f === "song" ? "timeline" : f}
                </button>
              ))}
            </div>
            <button className="plain slim tools" data-mjolnir="tools-tuner" aria-label={tx("tuner")} aria-pressed={app.tuning} onClick={() => (app.tuning = !app.tuning)}>
              {/* a tuning fork */}
              <Icon name="tuner" />
            </button>
            <div className="history">
              <button className="plain slim" aria-label={tx("undo")} title={`${tx("undo")} · ctrl z`} disabled={!app.project?.history.undo} onClick={() => act({ type: "undo" })}>
                <Icon name="undo" />
                <span className="word">{tx("undo")}</span>
              </button>
              <button className="plain slim" aria-label={tx("redo")} title={`${tx("redo")} · ctrl shift z`} disabled={!app.project?.history.redo} onClick={() => act({ type: "redo" })}>
                <Icon name="redo" />
                <span className="word">{tx("redo")}</span>
              </button>
            </div>
          </header>

          <div className="work">
            <Screen />
            <main className="face">
              {app.tuning && <Tuner />}
              {app.shelf && <LoopShelf />}
              {app.face === "loops" && app.open ? (
                <Track wide={wide} />
              ) : app.face === "loops" ? (
                <div className="from-left fill">
                  <Loops />
                </div>
              ) : app.face === "song" ? (
                <div className="from-right fill">
                  <Song />
                </div>
              ) : app.face === "mix" ? (
                <div className="from-right fill">
                  <Mix />
                </div>
              ) : (
                <div className="from-right fill">
                  <Setup />
                </div>
              )}
            </main>
          </div>

          {wide && (
            <aside className="panel">
              <Sound />
            </aside>
          )}

          {app.punch && (
            <div className="punchbar">
              <Punch />
            </div>
          )}

          <footer className="status">
            <span className={cx("sentence", { warn: !!app.note })} role="status">
              {sentence}
            </span>
            <button aria-pressed={app.punch} onClick={() => (app.punch = !app.punch)}>
              fx
            </button>
            <button className="lit" aria-pressed={app.project?.record.notes ?? false} onClick={toggleRecord}>
              <span className={cx("led", { rd: app.project?.record.notes, blink: recording })}></span>rec
            </button>
            <button className="primary lit" data-mjolnir="transport-play" aria-label="play" ref={learn} aria-pressed={playing()} onClick={togglePlay}>
              <span className={cx("led", { gr: playing() })}></span>
              <Icon name={playing() ? "stop" : "play"} size={12} />
              {playing() ? "stop" : "play"}
            </button>
          </footer>
        </div>
      )}
      {app.welcome && <Welcome />}
      {app.help && <Help />}
      {app.exporting && <Export />}
    </>
  );
}
