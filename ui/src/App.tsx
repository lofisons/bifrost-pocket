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
import Notice from "./components/Notice";
import Tuner from "./components/Tuner";
import { Icon } from "./components/lofisounds/react/Icon";
import LoopShelf from "./components/LoopShelf";
import { app, act, start, togglePlay, toggleRecord, playing, engine, openText, openBytes, undo, openFile, saveFile, newSet, addSample, run, rowNow, openPicked, saveAndLeave, sendToBifrost, type Face } from "./lib/app";
import { desktop } from "./lib/desktop";
import { toBytes } from "./lib/library";
import { ACTIONS } from "./lib/api";
import { raw, useStore } from "./lib/store";
import { useAction } from "./lib/action";
import { cx } from "./lib/dom";
import "./App.css";
import Toggle from "./components/kit/Toggle";
import Tabs from "./components/kit/Tabs";
import { useAppKeys } from "./lib/keys";
import { TransportKeys } from "./components/lofisounds/react/TransportKeys";
import { watchHints } from "./lib/hinting";
import { HINTS } from "./lib/hints";
import { Button } from "./components/kit/Button";
import { schemeBack } from "./lib/scheme";

// the play key learns a controller once, however often the foot is drawn
const learnt = new WeakSet<HTMLElement>();

const FACES: Face[] = ["loops", "song", "mix", "set"];
const snapshot = <T,>(v: T): T => (v == null ? v : structuredClone(raw(v)));

function go(f: Face) {
  app.face = f;
  app.open = false;
}

function face(by: -1 | 1) {
  const i = FACES.indexOf(app.face);
  go(FACES[(i + (by < 0 ? FACES.length - 1 : 1)) % FACES.length]);
}

export default function App() {
  // the whole interface is drawn from the store: drawn again when it changes
  useStore();
  const [wide, setWide] = useState(false);
  const learn = useAction(learnable, undefined);
  useAppKeys({
    play: () => void togglePlay(),
    undo: (redo) => void undo(redo),
    help: () => (app.help = !app.help),
    face,
    back: () => (app.open ? ((app.open = false), true) : false),
  });

  useEffect(() => {
    const mq = matchMedia("(min-width: 860px)");
    const fit = () => setWide(mq.matches);
    fit();
    mq.addEventListener("change", fit);
    // the desktop app's files wait until the page has started
    void start().then(() => desktop?.ready());
    watchHints();
    const wake = () => engine.wake();
    addEventListener("pointerdown", wake, true);
    addEventListener("keydown", wake, true);
    // the last hand on the app, a pointer's or the keys': what a key brings comes at once (app.css)
    const by = (how: "hand" | "keys") => () => {
      if (document.documentElement.dataset.by !== how) document.documentElement.dataset.by = how;
    };
    addEventListener("pointerdown", by("hand"), true);
    addEventListener("keydown", by("keys"), true);

    // a set handed over by the system: a desktop app's "open with", an
    // installed web app's file handler, or a file dropped on the window
    // (the detail: an older set's text, or a project file's bytes as `{ base64 }`)
    addEventListener("pocket-open", (e) => {
      const d = (e as CustomEvent<string | { base64: string }>).detail;
      void (typeof d === "string" ? openText(d) : openBytes(toBytes(d.base64)));
    });
    const queue = (window as { launchQueue?: { setConsumer: (f: (p: { files: { getFile: () => Promise<File> }[] }) => void) => void } }).launchQueue;
    queue?.setConsumer(async (p) => {
      const file = await p.files[0]?.getFile();
      if (file) void openBytes(new Uint8Array(await file.arrayBuffer()));
    });
    addEventListener("dragover", (e) => e.preventDefault());
    addEventListener("drop", async (e) => {
      e.preventDefault();
      const file = e.dataTransfer?.files?.[0];
      if (!file) return;
      if (/\.(lf|mjolnir|yggdrasil|tinydaw|json)$/i.test(file.name)) return void openBytes(new Uint8Array(await file.arrayBuffer()));
      // anything else is taken for sound: it becomes a new track
      try {
        const audio = await engine.decode(await file.arrayBuffer());
        await addSample(audio, "melodic", file.name.replace(/\.[^.]+$/, "").slice(0, 24));
      } catch {
        app.note = "that file is neither a project nor a sound";
      }
    });
    // the Android app: its back button, and leaving it
    const host = window as { pocketBack?: () => boolean; pocketPause?: () => void; pocket?: unknown };
    // the one door, for a script or a test: every action by name, and what the screen holds
    host.pocket = { actions: ACTIONS, run, project: () => snapshot(app.project), status: () => snapshot(app.status), hint: (name: string) => HINTS[name] ?? null };
    host.pocketBack = () => {
      if (schemeBack()) return true;
      if (app.help) app.help = false;
      else if (app.open) app.open = false;
      else if (app.face !== "loops") app.face = "loops";
      else return false;
      return true;
    };
    host.pocketPause = () => {
      if (playing()) void act({ type: "stop" });
    };
    // the menu of the desktop app, and the files the system hands it
    desktop?.onMenu((what) => {
      if (what === "new") void newSet();
      else if (what === "open") void openFile();
      else if (what === "save") void saveFile();
      else if (what === "save-as") void saveFile("as");
      else if (what === "save-copy") void saveFile("copy");
      else if (what === "save-and-close") void saveAndLeave();
      else if (what === "export") app.exporting = true;
      else if (what === "send-to-bifrost") void sendToBifrost();
      else if (what === "undo" || what === "redo") void undo(what === "redo");
      else if (what === "help") app.help = true;
    });
    desktop?.onOpen((f) => void openPicked(f));
  }, []);

  const scenes = app.project?.scenes ?? [];
  const recording = (app.project?.record.notes ?? false) && playing();

  // one sentence: what is wrong, else what is happening
  const sentence = (() => {
    if (app.note) return tx(app.note);
    if (app.hinting) return app.hint || tx("hints: touch a part to see what it does");
    if (app.comparing) return tx("as it was");
    if (app.said) return app.said;
    if (controllers.learning) return `${tx("learn")} ${controllers.learning.part} · ${tx("move a knob or press a key")}`;
    if (controllers.said) return controllers.said;
    if (app.hint) return app.hint;
    if (app.busy) return tx(app.busy);
    if (!app.awake) return tx("touch to wake the sound");
    const s = app.status;
    if (s?.count_in) return `${tx("count in")} ${s.count_in}`;
    if (recording) return tx("recording · play the pads");
    if (s?.song_mode && playing()) return tx("playing the timeline");
    if (playing()) return `${tx("playing")} · ${(scenes[rowNow()]?.name ?? "").toLowerCase()}`;
    if (app.face === "loops" && !app.open) return tx(app.project?.tracks.some((t) => t.slots.some(Boolean)) ? "click: play · double: open · hold: more" : "touch + to begin");
    return tx("stopped");
  })();

  return (
    <>
      {app.failed ? (
        <main className="failed" data-s="App">
          <p>bifrost pocket could not start: {app.failed}</p>
          <p>→ reload the page; a recent browser is needed (Chrome, Firefox or Safari).</p>
          <p>nothing was lost.</p>
        </main>
      ) : !app.ready ? (
        <main className="failed" data-s="App">
          <p>{tx("loading the engine")}</p>
        </main>
      ) : (
        <div className={cx("shell", { wide })} data-s="App" data-pocket="shell">
          <header className="bar">
            <span className="app">bifrost pocket</span>
            <Tabs
              name="face"
              className="nav"
              variant="keys"
              label="faces"
              value={app.face}
              items={FACES.map((f) => ({ value: f, label: f === "song" ? "timeline" : f }))}
              onChange={(f) => go(f as typeof app.face)}
            />
            <Button variant="ghost" className="plain slim tools" data-pocket="tools-tuner" aria-label={tx("tuner")} aria-pressed={app.tuning} onClick={() => (app.tuning = !app.tuning)}>
              {/* a tuning fork */}
              <Icon name="tuner" />
            </Button>
            <div className="history">
              <Button variant="ghost" data-pocket="app-undo" className="plain slim" aria-label={tx("undo")} title={`${tx("undo")} · ctrl z`} disabled={!app.project?.history.undo} onClick={() => void undo()}>
                <Icon name="undo" />
                <span className="word">{tx("undo")}</span>
              </Button>
              <Button variant="ghost" data-pocket="app-redo" className="plain slim" aria-label={tx("redo")} title={`${tx("redo")} · ctrl shift z`} disabled={!app.project?.history.redo} onClick={() => void undo(true)}>
                <Icon name="redo" />
                <span className="word">{tx("redo")}</span>
              </Button>
            </div>
          </header>

          <div className="work">
            {/* the track's name is the loud word where no sound panel says it */}
            <Screen loud={!wide && !(app.face === "loops" && app.open && app.pane === "sound")} />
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

          <footer className="status" data-pocket="status">
            <span className={cx("sentence", { warn: !!app.note })} data-pocket="status-sentence" data-warn={app.note ? "" : undefined} data-hint={!app.note && (app.hinting || (!!app.hint && sentence === app.hint)) ? "" : undefined} data-hinting={app.hinting ? "" : undefined} role="status">
              {sentence}
            </span>
            {app.update && (
              <a className="update" data-pocket="update" href={app.update.url} target="_blank" rel="noreferrer">
                {tx("a newer version is out")}: {app.update.version}
              </a>
            )}
            <TransportKeys
              className="keys"
              playing={playing()}
              armed={app.project?.record.notes ?? false}
              countingIn={!!app.status?.count_in}
              onPlay={() => void togglePlay()}
              onRecord={() => void toggleRecord()}
              keyProps={{ play: { "data-pocket": "transport-play" }, rec: { "data-pocket": "record-notes" } }}
              keyRef={(k, el) => k === "play" && el && !learnt.has(el) && (learnt.add(el), learn(el))}
            >
              <Toggle name="hint-mode" pressed={app.hinting} onPressed={(on) => ((app.hinting = on), (app.hint = ""))} aria-label={tx("hints")}>
                ?
              </Toggle>
              <Toggle name="punch" pressed={app.punch} onPressed={(on) => (app.punch = on)}>
                fx
              </Toggle>
            </TransportKeys>
          </footer>
        </div>
      )}
      {app.welcome && <Welcome />}
      {app.help && <Help />}
      {app.exporting && <Export />}
      {app.notice && !app.welcome && <Notice />}
    </>
  );
}
