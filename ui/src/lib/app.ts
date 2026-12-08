// What the screen knows: the project as the engine last answered it, the
// transport, and what the person has selected.

import type { Action, Info, InstrumentSpec, Measure, Notice, PadInfo, Pattern, Project, SampleMode, Status, Track } from "./api";
import type { Style } from "./styles.ts";
import { loopNamed } from "./loops/index.ts";
import { place } from "./loops/place.ts";
import { untilBar } from "./loops/audition.ts";
import { bandCss, trackHue } from "./bands";
import { pushLevels } from "./meters";
import { connected as connectedMidi, heard as heardMidi, loadLayouts } from "./controllers/index";
import { TICKS_PER_STEP, barTicks } from "./api";
import * as engine from "./engine";
import * as library from "./library";
import { desktop } from "./desktop";
import { tx } from "./i18n";
import { reactive, streaming } from "./store";

export type Face = "loops" | "song" | "mix" | "set";
export type Pane = "notes" | "sound";
const RECOVERY = "mjolnir.recovery";
const CURRENT = "mjolnir.set";
/** On a desktop: the browser's library of an earlier version was carried into the folder. */
const CARRIED = "mjolnir.carried-to-folder";

export const app = reactive({
  ready: false,
  /** Why the app could not start, when it could not. */
  failed: "",
  project: null as Project | null,
  status: null as Status | null,
  info: null as Info | null,
  face: "loops" as Face,
  /** Inside a track: the loops face shows its notes or its sound instead of the grid. */
  open: false,
  pane: "notes" as Pane,
  track: 0,
  /** The slot of the open loop (its section, in Bifrost Pocket's own grid, where row N is slot N). */
  section: 0,
  /** The row of the loops face last touched: it differs from `section` only in a grid built from a file's markers, where two rows can share one loop (`rowNow`). */
  row: 0,
  pad: 0,
  /** The bar of the loop the step keys show. */
  page: 0,
  pads: [] as PadInfo[],
  /** The last thing that went wrong, for the status line. */
  note: "",
  /** What the project just opened keeps and does not play: said once, on a sheet. */
  notice: null as Notice | null,
  /** What was just done that the screen does not show (an undo): said for a moment. */
  said: "",
  /** How a melodic track is played on screen. */
  surface: "keys" as "keys" | "pads",
  /** Length of a note written in the roll, in sixteenths. */
  noteLen: 2,
  /** Sound is running (it needs a first touch). */
  awake: false,
  busy: "",
  /** An export in progress: how far, 0..1 (null: none). */
  exportProgress: null as number | null,
  /** The set on screen: its id in this browser's library. */
  set: "",
  sets: [] as library.SetInfo[],
  /** The note whose detail is on screen. */
  pick: null as { start: number; pitch: number } | null,
  /** The loop last copied, to paste into another cell. */
  clip: null as { track: number; slot: number } | null,
  /** The export sheet is open. */
  exporting: false,
  /** The punch strip is out. */
  punch: false,
  help: false,
  /** What the part under the pointer (or, in hint mode, the finger) does. */
  hint: "",
  /** Hint mode: a touch shows a part's hint and does nothing else. */
  hinting: false,
  /** The style the set was started in: the add menu offers its bass and keys first. */
  style: null as Style | null,
  /** The shelf of ready-made loops is open for this cell: its track, its slot and its row (whose chords it plays over). */
  shelf: null as { track: number; slot: number; row: number } | null,
  /** The tuner is open over the face. */
  tuning: false,
  /** The first time: a choice between a blank set and a finished piece. */
  welcome: false,
  /** Connected MIDI controllers. */
  midi: [] as string[],
  /** *mix it* is listening: how far, 0..1 (null: not mixing). */
  mixing: null as number | null,
  /** *compare* is on: the song without its mix chains, as loud as the mix. */
  comparing: false,
  /** What the last *mix it* heard each track as, by track id ("drums", "bass"…). */
  roles: {} as Record<number, string>,
  /** On a desktop (ADR 0002): the file the project is bound to (null: none yet). */
  file: null as string | null,
  /** On a desktop: there are changes the file does not hold. */
  dirty: false,
  /** A newer release than this one, found by the desktop app at start. */
  update: null as { version: string; url: string } | null,
});

/** The picture of the signal: not reactive, the screen reads it every frame. */
export const signal: { scope: Float32Array; level: number } = { scope: new Float32Array(512), level: 0 };

let revision = 0;
let unsaved = false;
/** A project brought back after a crash: unsaved until it is saved, whatever the engine says. */
let held = false;

/** On a desktop: the unsaved mark follows the engine's (changed since opened or saved), and the title follows it. */
function follow(): void {
  if (!desktop) return;
  app.dirty = held || !!app.project?.session?.dirty;
  desktop.dirty(app.dirty, label(), app.file);
}

/** What the window and the questions call the project: its file's name, else its own. */
const label = () => (app.file ? app.file.split(/[\\/]/).pop()!.replace(/\.lf$/i, "") : app.project?.name || "Untitled");

/** On a desktop: the project is now bound to `file` (or to none), and as clean as the engine says. */
function bind(file: string | null, keepHeld = false): void {
  app.file = file;
  if (file) app.set = file;
  held = keepHeld;
  follow();
}

/**
 * On a desktop, before another project replaces this one: the changes are
 * saved, let go of, or the person stays. Answers whether to go on.
 */
async function mayLeave(): Promise<boolean> {
  if (!desktop || !app.dirty) return true;
  const answer = await desktop.ask(label());
  if (answer === "cancel") return false;
  if (answer === "save") return saveFile();
  await desktop.projects.discard();
  return true;
}

function adopt(reply: unknown): void {
  const r = reply as { tracks?: unknown; project?: Project } | null;
  if (r && typeof r === "object") {
    // a project has its tracks; a project file's answer only counts them
    if (Array.isArray(r.tracks)) app.project = r as unknown as Project;
    else if (r.project) app.project = r.project;
    else return;
    unsaved = true;
    follow();
    const p = app.project!;
    if (app.track >= p.tracks.length) app.track = Math.max(0, p.tracks.length - 1);
    if (app.section >= p.scenes.length) app.section = Math.max(0, p.scenes.length - 1);
    if (app.row >= p.scenes.length) app.row = Math.max(0, p.scenes.length - 1);
  }
}

// Every call to the engine, counted: an answer that comes back after a later
// call was sent (a knob's live change right after its checkpoint) is older
// than what is on screen, so the screen asks for the project as it is now.
let sent = 0;

/** Run an action; the project on screen follows the engine's answer. */
export async function act<T = unknown>(action: Action): Promise<T | undefined> {
  engine.wake();
  try {
    const mine = ++sent;
    const reply = await engine.call<T>(action);
    if (sent === mine) adopt(reply);
    else if (reply && typeof reply === "object" && ("tracks" in reply || "project" in reply)) {
      const now = ++sent;
      const fresh = await engine.call<Project>({ type: "get_project" });
      if (sent === now) adopt(fresh);
    }
    app.note = "";
    return reply;
  } catch (e) {
    app.note = String(e);
    return undefined;
  }
}

let saidTimer: ReturnType<typeof setTimeout> | undefined;
/** Say something on the status line for a moment. */
export function say(words: string): void {
  app.said = words;
  clearTimeout(saidTimer);
  saidTimer = setTimeout(() => (app.said = ""), 2600);
}

/** Undo (redo) one step and say what it took back (brought back): "undid · move note". */
export async function undo(redo = false): Promise<void> {
  const h = app.project?.history;
  const name = redo ? h?.redo_name : h?.undo_name;
  compare(false);
  await act({ type: redo ? "redo" : "undo" });
  if (name && !app.note) say(`${tx(redo ? "redid" : "undid")} · ${tx(name.replace(/_/g, " "))}`);
}

/**
 * *mix it*: the song as it is now, bounced and mixed in a worker for
 * `genre` (kept in the project), then written as one step of undo named
 * after the genre. The song keeps playing; `app.mixing` says how far it is.
 */
export async function mixSong(genre: string): Promise<boolean> {
  if (app.mixing !== null) return false;
  // a new mix is heard as it is, not compared
  compare(false);
  app.mixing = 0;
  try {
    const file = await snapshot({ genre });
    const plan = await engine.mixPlan(library.toBytes(file.lf), (done) => (app.mixing = done));
    const done = await act({ type: "apply_mix", plan });
    if (!done) return false;
    app.roles = Object.fromEntries(plan.tracks.map((t) => [t.id, t.role]));
    const g = app.info?.catalog.genres?.find((x) => x.id === genre);
    say(`${tx("mixed")} · ${tx(g?.name ?? genre)} · ${plan.lufs.toFixed(1)} LUFS`);
    return true;
  } catch (e) {
    app.note = tx(String(e));
    return false;
  } finally {
    app.mixing = null;
  }
}

/** Bounce the song and each track off the audio path and say what to fix. */
export async function measureSong(): Promise<Measure | null> {
  const file = await snapshot();
  const [out] = await engine.render(library.toBytes(file.lf), [-2]);
  return out ? (JSON.parse(new TextDecoder().decode(out)) as Measure) : null;
}

/**
 * An action by its name, as a script or a test sends it: the same door the
 * screen uses, followed by the screen. Unlike `act`, a refusal is thrown.
 */
export async function run<T = unknown>(name: Action["type"], args: Record<string, unknown> = {}): Promise<T> {
  engine.wake();
  const reply = await engine.call<T>({ ...args, type: name } as Action);
  adopt(reply);
  if (name !== "get_project") await refreshPads();
  return reply;
}

// tap tempo: the pace of the last few taps
let taps: number[] = [];
export function tapTempo(): void {
  const now = performance.now();
  if (taps.length && now - taps[taps.length - 1] > 2000) taps = [];
  taps.push(now);
  if (taps.length > 5) taps.shift();
  if (taps.length < 2) return;
  const beat = (taps[taps.length - 1] - taps[0]) / (taps.length - 1);
  void act({ type: "set_bpm", bpm: Math.round(Math.min(200, Math.max(40, 60000 / beat))) });
}

/** A gesture that needs no answer: a pad, a knob while it turns. */
export function live(action: Action): void {
  sent++;
  engine.wake();
  engine.call(action).catch((e) => (app.note = String(e)));
}

export async function start(): Promise<void> {
  try {
    await engine.boot();
    app.info = await engine.call<Info>({ type: "info" });
    let project: Project | undefined;
    if (desktop) project = await startOnDesktop();
    else project = await startInBrowser();
    safe(() => localStorage.setItem(CURRENT, app.set));
    app.project = project ?? null;
    if (desktop) {
      follow();
      void refreshSets();
      desktop.updates.on((u) => (app.update = u));
      void desktop.updates.latest().then((u) => u && (app.update = u));
    }
    // a set seen for the first time goes straight into the library
    else if (unsaved) void keepNow();
    else void refreshSets();
    void listenMidi();
    await refreshPads();
    engine.onStatus((s, scope) => {
      statusAt = performance.now();
      streaming(() => {
        app.status = s;
        app.awake = true;
      });
      signal.scope = scope;
      signal.level = s.master_level;
      pushLevels(s.tracks.map((t) => t.level), s.master_level, s.lufs, s.lufs_short, s.true_peak);
      if (s.revision !== revision) {
        revision = s.revision;
        void engine.call<Project>({ type: "get_project" }).then(adopt);
      }
    });
    setInterval(keep, 4000);
    addEventListener("pagehide", keep);
    app.ready = true;
  } catch (e) {
    app.failed = String(e);
  }
}

/** The project that was open last time, in this browser's library; older versions kept a single copy elsewhere. */
async function startInBrowser(): Promise<Project | undefined> {
    let project: Project | undefined;
    // the library's sets from before 0.5.0 become projects, once (the old rows stay)
    await library.carryOver((json) => engine.call<library.FileInfo>({ type: "convert_set", json, written: now() })).catch(() => 0);
    app.set = safe(() => localStorage.getItem(CURRENT)) ?? "";
    let saved = app.set ? await library.loadSet(app.set) : null;
    const old = safe(() => localStorage.getItem(RECOVERY));
    if (!saved && old) {
      const file = await engine.call<library.FileInfo>({ type: "convert_set", json: old, written: now() }).catch(() => null);
      if (file) {
        app.set = library.newId();
        await library.saveSet(app.set, file).catch(() => {});
        saved = library.toBytes(file.lf);
        safe(() => localStorage.removeItem(RECOVERY));
      }
    }
    if (saved) project = await engine.call<Project>({ type: "open_project", lf: library.toBase64(saved), minutes: minutes() }).catch(() => undefined);
    if (!project) {
      app.set = library.newId();
      // the very first time, the first thing heard is a finished piece
      const first = !safe(() => localStorage.getItem(CURRENT));
      const demo = first
        ? await fetch(new URL("demos/shadow-walk.lf", document.baseURI).href)
            .then((r) => (r.ok ? r.arrayBuffer() : null))
            .catch(() => null)
        : null;
      if (demo) project = await engine.call<Project>({ type: "open_project", lf: library.toBase64(new Uint8Array(demo)), minutes: minutes() }).catch(() => undefined);
      app.welcome = first && !safe(() => localStorage.getItem("mjolnir.welcomed"));
      project ??= await engine.call<Project>({ type: "get_project" });
      unsaved = true;
    }
    return project;
}

/** The very first time, the first thing heard is a finished piece; afterwards an empty project. */
async function firstProject(): Promise<Project> {
  const first = !safe(() => localStorage.getItem(CURRENT));
  const demo = first
    ? await fetch(new URL("demos/shadow-walk.lf", document.baseURI).href)
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .catch(() => null)
    : null;
  app.welcome = first && !safe(() => localStorage.getItem("mjolnir.welcomed"));
  const project = demo ? await engine.call<Project>({ type: "open_project", lf: library.toBase64(new Uint8Array(demo)), minutes: minutes() }).catch(() => undefined) : undefined;
  return project ?? (await engine.call<Project>({ type: "new_project" }));
}

/**
 * On a desktop (ADR 0002): what a crash left, else the file open last time,
 * else a first project bound to no file. The browser's storage of an earlier
 * version is carried into the library folder as files, once.
 */
async function startOnDesktop(): Promise<Project | undefined> {
  const d = desktop!;
  if (!safe(() => localStorage.getItem(CARRIED))) {
    await library.carryOver((json) => engine.call<library.FileInfo>({ type: "convert_set", json, written: now() })).catch(() => 0);
    for (const s of await library.listSets()) {
      const lf = await library.loadSet(s.id);
      if (lf) await d.projects.add(s.name, lf).catch(() => null);
    }
    safe(() => localStorage.setItem(CARRIED, "1"));
  }
  const open = (bytes: Uint8Array) => engine.call<Project>({ type: "open_project", lf: library.toBase64(bytes), minutes: minutes() }).catch(() => undefined);
  const back = await d.projects.recovered().catch(() => null);
  if (back) {
    const project = await open(back.bytes);
    if (project) {
      app.set = back.file ?? library.newId();
      app.file = back.file;
      held = true;
      app.note = "the changes not saved last time are back → save them, or close without saving";
      return project;
    }
  }
  const last = safe(() => localStorage.getItem(CURRENT));
  if (last && /\.lf$/i.test(last)) {
    const bytes = await d.projects.read(last).catch(() => null);
    const project = bytes && (await open(bytes));
    if (project) {
      app.set = app.file = last;
      return project;
    }
  }
  app.set = library.newId();
  return firstProject();
}

function safe<T>(f: () => T): T | null {
  try {
    return f();
  } catch {
    return null;
  }
}

/** Keep the set in this browser's library, so a closed tab loses nothing. */
async function keep(): Promise<void> {
  if (!unsaved || app.status?.playing) return;
  unsaved = false;
  if (desktop) return recoverNow();
  const r = await snapshot().catch(() => null);
  if (!r) return;
  await library.saveSet(app.set, r).catch(() => (app.note = "this browser would not keep the project → save it to a file"));
  void refreshSets();
}

export async function refreshSets(): Promise<void> {
  app.sets = desktop ? await desktop.projects.list().catch(() => []) : await library.listSets();
}

/** On a desktop, between saves: the recovery copy beside the file holds the changes; with none, it goes. */
async function recoverNow(): Promise<void> {
  const d = desktop!;
  if (!app.dirty) return void (await d.projects.discard().catch(() => {}));
  const r = await snapshot().catch(() => null);
  if (r) await d.projects.recover(app.file, library.toBytes(r.lf)).catch(() => {});
}

/** What the engine is given to open: a project file's bytes, or an older set's text. */
type Opening = Uint8Array | string;
const opening = (file: Opening): Action =>
  typeof file === "string" ? { type: "open_project", json: file } : { type: "open_project", lf: library.toBase64(file), minutes: minutes() };

/** How many minutes of recordings this device plays: ten on a phone, thirty elsewhere. */
const minutes = () => (safe(() => matchMedia("(pointer: coarse)").matches) ? 10 : 30);

/** The clock, as a project file says when it was written. */
const now = () => new Date().toISOString();

/** The project as a project file, without marking it clean. */
const snapshot = (also: { genre?: string; row?: number } = {}) =>
  engine.call<library.FileInfo & { dirty: boolean }>({ type: "snapshot", written: now(), ...also });

async function show(file: Opening | null, id: string, bound: string | null = null): Promise<boolean> {
  // on a desktop, unsaved changes are saved or let go of first; elsewhere what is on screen goes to the library
  if (!(await mayLeave())) return false;
  unsaved = true;
  const wasPlaying = app.status?.playing;
  if (wasPlaying) await act({ type: "stop" });
  if (!desktop) await keepNow();
  if (file) {
    const opened = await act<Project>(opening(file));
    if (!opened) return false;
    app.notice = opened.notice && (opened.notice.newer || opened.notice.things.length) ? opened.notice : null;
  } else await act({ type: "new_project" });
  app.set = id;
  safe(() => localStorage.setItem(CURRENT, id));
  app.track = 0;
  app.section = 0;
  app.row = 0;
  app.open = false;
  // a set just opened is looked at from its loops
  app.face = "loops";
  unsaved = true;
  await refreshPads();
  if (desktop) {
    bind(bound);
    await desktop.projects.discard().catch(() => {});
    await refreshSets();
  } else await keepNow();
  return true;
}

async function keepNow(): Promise<void> {
  if (desktop) {
    unsaved = false;
    await recoverNow();
    return refreshSets();
  }
  const r = await snapshot().catch(() => null);
  if (r) await library.saveSet(app.set, r).catch(() => {});
  unsaved = false;
  await refreshSets();
}

/** Open another set from the library. */
export async function openSet(id: string): Promise<void> {
  if (id === app.set) return;
  if (desktop) {
    const bytes = await desktop.projects.read(id).catch(() => null);
    if (bytes) await show(bytes, id, /\.lf$/i.test(id) ? id : null);
    else {
      app.note = "that file is not there any more";
      await refreshSets();
    }
    return;
  }
  const file = await library.loadSet(id);
  if (file) await show(file, id);
}

export const newSet = () => show(null, library.newId());

/**
 * A new set in a style: its tempo and key, its kit playing its genre's main
 * beat in the first loop, and the other tracks left for the person to add
 * (the add menu then offers a bass and keys with the style's sounds).
 */
export async function startStyle(style: Style): Promise<void> {
  if (!(await newSet())) return;
  const p = app.project!;
  for (let t = p.tracks.length - 1; t > 0; t--) await act({ type: "remove_track", track: t });
  await act({ type: "swap", track: 0, instrument: { type: "drums", kit: style.kit } as InstrumentSpec });
  await act({ type: "set_bpm", bpm: style.bpm });
  await act({ type: "set_scale", root: style.root, kind: style.scale, track: null });
  const loop = loopNamed(style.loop)!;
  const placed = place(loop, { beats: app.project?.meter?.beats ?? 4, unit: app.project?.meter?.unit ?? 4, root: style.root, scale: style.scale, bpm: style.bpm });
  await act({ type: "write_loop", track: 0, slot: 0, bars: placed.bars, notes: placed.notes });
  await act({ type: "rename_track", track: 0, name: style.en });
  app.style = style;
  await refreshPads();
  await act({ type: "launch_scene", scene: 0 });
  await act({ type: "play" });
}

/** Open a project file's bytes, or an older set's text (a file, a demo), as a new project in the library. */
export const openText = (file: Opening) => show(file, library.newId());

/** Whether bytes are a project file (a zip) rather than an older set's text. */
export const isProjectFile = (b: Uint8Array) => b.length >= 2 && b[0] === 0x50 && b[1] === 0x4b;

/** A file handed over (picked, dropped, opened with): a project file, or an older set as text. */
export async function openBytes(bytes: Uint8Array): Promise<void> {
  await openText(isProjectFile(bytes) ? bytes : new TextDecoder().decode(bytes));
}

export async function duplicateSet(id: string): Promise<void> {
  if (desktop) {
    const name = app.sets.find((s) => s.id === id)?.name ?? "Untitled";
    const bytes = await desktop.projects.read(id).catch(() => null);
    const copy = bytes && (await engine.call<library.FileInfo>({ type: "rename_file", lf: library.toBase64(bytes), name: `${name} copy`, written: now() }).catch(() => null));
    const done = copy ? await desktop.projects.add(copy.name, library.toBytes(copy.lf)) : null;
    if (!done?.file) app.note = done?.error ?? "that project could not be copied";
    return refreshSets();
  }
  if (id === app.set) await keepNow();
  const file = await library.loadSet(id);
  if (!file) return;
  const name = app.sets.find((s) => s.id === id)?.name ?? "Untitled";
  try {
    const copy = await engine.call<library.FileInfo>({ type: "rename_file", lf: library.toBase64(file), name: `${name} copy`, written: now() });
    await library.saveSet(library.newId(), copy);
  } catch {
    app.note = "that project could not be copied";
  }
  await refreshSets();
}

export async function removeSet(id: string): Promise<void> {
  if (desktop) {
    // to the system's bin; the project on screen stays, now bound to no file
    await desktop.projects.trash(id).catch(() => (app.note = "that file could not be moved to the bin"));
    if (id === app.file) {
      bind(null, true);
      app.set = library.newId();
    }
    return refreshSets();
  }
  await library.deleteSet(id);
  await refreshSets();
  if (id !== app.set) return;
  // the open set was removed: open the next one, or a fresh one
  const next = app.sets[0];
  const file = next ? await library.loadSet(next.id) : null;
  app.set = next?.id ?? library.newId();
  safe(() => localStorage.setItem(CURRENT, app.set));
  if (file) await act(opening(file));
  else await act({ type: "new_project" });
  app.track = 0;
  app.section = 0;
  app.row = 0;
  app.open = false;
  await refreshPads();
  await keepNow();
}

/** MIDI controllers play the selected track. */
async function listenMidi(): Promise<void> {
  loadLayouts();
  const nav = navigator as Navigator & { requestMIDIAccess?: () => Promise<MIDIAccess> };
  if (!nav.requestMIDIAccess) return;
  try {
    const access = await nav.requestMIDIAccess();
    const wire = () => {
      const names: string[] = [];
      access.inputs.forEach((input) => {
        const name = input.name ?? "controller";
        names.push(name);
        input.onmidimessage = (e) => {
          if (!e.data || e.data.length < 2) return;
          // learned here, or bound to a part: else the engine's default layout plays it
          if (!heardMidi(name, e.data)) live({ type: "midi", bytes: Array.from(e.data) });
        };
      });
      app.midi = names;
      connectedMidi(names);
    };
    wire();
    access.onstatechange = wire;
  } catch {
    /* MIDI is not allowed here */
  }
}

/** Hold or let go a punch effect. */
export function punch(effect: string, on: boolean): void {
  live({ type: "punch", effect, on });
}

/**
 * *compare*: the song as it was, without every mix chain (the tracks' and
 * the master's) and as loud as the mix, or the mix again. Nothing in the
 * project changes and nothing goes to undo.
 */
export function compare(on: boolean): void {
  if (app.comparing === on) return;
  app.comparing = on;
  live({ type: "compare", on });
}

/** Keep what was just played on the track as its loop for this section. */
export async function capture(): Promise<void> {
  const free = !pattern();
  const r = await act<{ slot: number }>({ type: "capture", track: app.track, slot: free ? app.section : undefined });
  if (r && typeof r.slot === "number") app.section = Math.min(r.slot, (app.project?.scenes.length ?? 1) - 1);
}

/** 16-bit mono WAV, as base64, from samples at `rate`. */
function wavBase64(samples: Float32Array, rate: number): string {
  const bytes = new Uint8Array(44 + samples.length * 2);
  const v = new DataView(bytes.buffer);
  const text = (at: number, s: string) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF");
  v.setUint32(4, 36 + samples.length * 2, true);
  text(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  text(36, "data");
  v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i])) * 32767, true);
  let out = "";
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(out);
}

/** Longest recording a sound keeps (the microphone stops itself there), and the rate it is kept at. */
export const SAMPLE_SECONDS = 60;
const SAMPLE_RATE = 32000;

/** Turn decoded audio into a sound on a new track (or on `onTrack`). */
export async function addSample(
  audio: AudioBuffer,
  mode: SampleMode,
  name: string,
  onTrack?: number,
): Promise<void> {
  // to mono, at the rate sounds are kept at
  const length = Math.min(audio.length, Math.round(SAMPLE_SECONDS * audio.sampleRate));
  const mono = new Float32Array(length);
  for (let c = 0; c < audio.numberOfChannels; c++) {
    const d = audio.getChannelData(c);
    for (let i = 0; i < length; i++) mono[i] += d[i] / audio.numberOfChannels;
  }
  const ratio = audio.sampleRate / SAMPLE_RATE;
  const out = new Float32Array(Math.floor(length / ratio));
  for (let i = 0; i < out.length; i++) {
    const x = i * ratio;
    const k = Math.floor(x);
    out[i] = mono[k] + ((mono[Math.min(length - 1, k + 1)] ?? 0) - mono[k]) * (x - k);
  }
  const before = app.project?.tracks.length ?? 0;
  await act({ type: "add_sample", wav: wavBase64(out, SAMPLE_RATE), mode, track: onTrack, name });
  if (onTrack === undefined && (app.project?.tracks.length ?? 0) > before) await openCell(before, slotAt(before, rowNow()));
  else await refreshPads();
}

/** Ask for an audio file and make a sound of it. */
export async function sampleFromFile(mode: SampleMode, onTrack?: number): Promise<void> {
  const file = await engine.pickFile("audio/*,.wav,.mp3,.m4a,.ogg,.flac,.aif,.aiff");
  if (!file) return;
  try {
    const audio = await engine.decode(await file.arrayBuffer());
    await addSample(audio, mode, file.name.replace(/\.[^.]+$/, "").slice(0, 24), onTrack);
  } catch {
    app.note = "that file could not be read as sound → try a WAV or an MP3";
  }
}

const unbase64 = (b: string) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
const soundName = (track: number) => (app.project?.tracks[track]?.name ?? "sound").replace(/[^\w\- ]+/g, "").trim().toLowerCase() || "sound";

/** The part of a sampler sound that plays, kept as a WAV file. */
export async function keepPart(track: number): Promise<void> {
  try {
    const { wav } = await engine.call<{ wav: string }>({ type: "sampler_part", track });
    const name = soundName(track);
    app.note = (await engine.deliver([{ name: `${name}.wav`, data: unbase64(wav), type: "audio/wav" }], name)) || "";
  } catch (e) {
    app.note = String(e);
  }
}

/** Every hit of a sampler sound, a WAV file each; several travel as one zip. */
export async function keepHits(track: number): Promise<void> {
  try {
    const { wavs } = await engine.call<{ wavs: string[] }>({ type: "sampler_hits", track });
    if (!wavs.length) throw "this sound has no hits";
    const name = soundName(track);
    const files: engine.OutFile[] = wavs.map((w, i) => ({ name: `${name} ${String(i + 1).padStart(2, "0")}.wav`, data: unbase64(w), type: "audio/wav" }));
    const bundle: engine.OutFile[] =
      files.length > 1 ? [{ name: `${name} hits.zip`, data: new Uint8Array(await engine.zip(files).arrayBuffer()), type: "application/zip" }] : files;
    app.note = (await engine.deliver(bundle, `${name} hits`)) || "";
  } catch (e) {
    app.note = String(e);
  }
}

export async function refreshPads(): Promise<void> {
  const pads = await engine.call<PadInfo[]>({ type: "pads", track: app.track }).catch(() => []);
  app.pads = pads;
  if (app.pad >= pads.length) app.pad = 0;
}

export const track = () => app.project?.tracks[app.track] ?? null;
export const pattern = (t = app.track, s = app.section): Pattern | null =>
  app.project?.tracks[t]?.slots[s] ?? null;

/**
 * The slot of track `t` that row `s` of the loops face holds: the row's own
 * (a grid built from a file's markers gives two rows one loop when it runs
 * through both sections), else slot `s`, Bifrost Pocket's rule.
 */
export const slotAt = (t: number, s: number): number => app.project?.scenes[s]?.slots[t] ?? s;

/** The first row of the loops face that holds slot `slot` of track `t` (slot `slot` when none does). */
export function rowOf(t: number, slot: number): number {
  const rows = app.project?.scenes.length ?? 0;
  for (let s = 0; s < rows; s++) if (slotAt(t, s) === slot) return s;
  return slot;
}

/** The row the open loop is in: the row last touched while it still holds that loop, else the first that does. */
export function rowNow(): number {
  const rows = app.project?.scenes.length ?? 1;
  if (app.row < rows && slotAt(app.track, app.row) === app.section) return app.row;
  const s = rowOf(app.track, app.section);
  return Math.max(0, Math.min(s, rows - 1));
}

// When the last status arrived: its tick is that old.
let statusAt = 0;

/** Milliseconds to the song's next bar while it plays; 0 when it is stopped. */
export function nextBarIn(): number {
  const st = app.status;
  const p = app.project;
  if (!st?.playing || !p) return 0;
  return untilBar(st.tick, barTicks(p.meter), p.bpm, performance.now() - statusAt);
}
export const padPitch = () => app.pads[app.pad]?.pitches[0] ?? 36;
export const playing = () => app.status?.playing ?? false;

/** Another track, in the row on screen (or at `slot`). */
export async function selectTrack(i: number, slot?: number): Promise<void> {
  const row = rowNow();
  app.track = i;
  app.section = slot ?? slotAt(i, row);
  if (slot === undefined) app.row = row;
  app.pick = null;
  app.pad = 0;
  app.page = 0;
  live({ type: "select_track", track: i, slot: app.section });
  await refreshPads();
}

/** Step into a loop: its track, its slot (and the row it was touched in), ready to play and write. */
export async function openCell(t: number, s: number, row?: number): Promise<void> {
  if (row !== undefined) app.row = row;
  app.section = s;
  app.page = 0;
  if (app.track !== t) await selectTrack(t, s);
  app.face = "loops";
  app.pane = "notes";
  app.open = true;
}

/** The style that draws an element and what is in it in a track's colour (`--tone`, `--tone-ink`, `--tone-fill`). */
export const trackStyle = (t: Track | null | undefined): string => (t ? bandCss(trackHue(t)) : "");

/** Another section (row) for the open track: its loop there, and the row launched while the song plays. */
export async function selectSection(s: number): Promise<void> {
  app.row = s;
  app.section = slotAt(app.track, s);
  app.pick = null;
  app.page = 0;
  if (playing() && !app.status?.song_mode) await act({ type: "launch_scene", scene: s });
}

/** Turn a step of the selected pad on or off; the loop is made when missing. */
export async function toggleStep(step: number, pitch = padPitch()): Promise<void> {
  const t = app.track;
  const s = app.section;
  if (!pattern(t, s)) await act({ type: "create_pattern", track: t, slot: s, bars: 1 });
  const start = step * TICKS_PER_STEP;
  await act({ type: "toggle_step", track: t, slot: s, step, pitch, velocity: 0.8 });
  // writing is not asking: a step's detail shows when it is held, not every time one is written
  if (app.pick?.start === start && app.pick?.pitch === pitch) app.pick = null;
  await hear(t, s);
}

/** While the transport runs, a loop being written is a loop being heard. */
async function hear(t: number, s: number): Promise<void> {
  if (playing() && app.status?.tracks[t]?.active !== s && !app.status?.song_mode)
    await act({ type: "launch", track: t, slot: s });
}

/** Write a note (or, with chords on, the chord built on it) into the loop. */
export async function writeNote(pitches: number[], step: number, steps: number): Promise<void> {
  const t = app.track;
  const s = app.section;
  // a melody wants more room than a beat: its loop starts two bars long
  if (!pattern(t, s)) await act({ type: "create_pattern", track: t, slot: s, bars: 2 });
  for (const pitch of pitches)
    await act({
      type: "add_note",
      track: t,
      slot: s,
      note: { start: step * TICKS_PER_STEP, length: steps * TICKS_PER_STEP, pitch, velocity: 0.8 },
    });
  await hear(t, s);
}

/** The loop's length in bars. Growing it repeats what is there, so it keeps playing. */
export async function setBars(bars: number): Promise<void> {
  const t = app.track;
  const s = app.section;
  const p = pattern(t, s);
  if (!p) {
    await act({ type: "create_pattern", track: t, slot: s, bars });
    return;
  }
  const old = p.bars;
  const notes = p.notes.map((n) => ({ ...n }));
  await act({ type: "set_bars", track: t, slot: s, bars });
  const bar = barTicks(app.project?.meter);
  for (let k = 1; k < bars / old; k++)
    for (const n of notes)
      await act({ type: "add_note", track: t, slot: s, note: { ...n, start: n.start + k * old * bar } });
  if (app.page >= bars) app.page = bars - 1;
}

// What was last asked of each track. The engine's status arrives a moment
// later, so for that moment the answer to "is it on?" is what was asked.
const asked = new Map<number, { slot: number | null; at: number }>();

/** The loop a track is playing or about to play, or null. */
export function sounding(t: number): number | null {
  const a = asked.get(t);
  if (a && performance.now() - a.at < 400) return a.slot;
  const st = app.status?.tracks[t];
  if (!st || !playing() || app.status?.song_mode || st.queued_stop) return null;
  return st.queued ?? st.active;
}

// The loop each track was last told to stop, for the moment before the status says so.
const stopping = new Map<number, { slot: number; at: number }>();

/** The loop a track still plays but will stop at the bar, or null. */
export function leaving(t: number): number | null {
  const st = app.status?.tracks[t];
  if (!st || !playing() || app.status?.song_mode) return null;
  if (st.queued_stop) return st.active;
  const a = stopping.get(t);
  return a && performance.now() - a.at < 400 && st.active === a.slot ? a.slot : null;
}

/** Start a loop from the grid; the transport starts with the first. */
export async function startCell(t: number, s: number): Promise<void> {
  stopping.delete(t);
  asked.set(t, { slot: s, at: performance.now() });
  if (app.status?.song_mode) await act({ type: "set_song_mode", on: false });
  await act({ type: "launch", track: t, slot: s });
  if (!playing()) await act({ type: "play" });
}

/** Start or stop one loop (slot `s`, touched in `row`) from the grid. Answers whether it is now on. */
export async function toggleCell(t: number, s: number, row?: number): Promise<boolean> {
  if (row !== undefined) app.row = row;
  app.section = s;
  if (app.track !== t) await selectTrack(t, s);
  // a loop already told to stop is waiting for the bar: a second touch stops it now
  if (leaving(t) === s) {
    asked.set(t, { slot: null, at: performance.now() });
    await act({ type: "launch", track: t, slot: null, now: true });
    return false;
  }
  if (sounding(t) === s) {
    asked.set(t, { slot: null, at: performance.now() });
    stopping.set(t, { slot: s, at: performance.now() });
    await act({ type: "launch", track: t, slot: null });
    return false;
  }
  await startCell(t, s);
  return true;
}

/** Play a whole row. */
export async function playRow(s: number): Promise<void> {
  app.row = s;
  app.section = slotAt(app.track, s);
  app.page = 0;
  if (app.status?.song_mode) await act({ type: "set_song_mode", on: false });
  await act({ type: "launch_scene", scene: s });
  if (!playing()) await act({ type: "play" });
}

/** Steps of the selected pad that are on, in the bar on screen. */
export function stepsOn(): boolean[] {
  const p = pattern();
  const out = new Array<boolean>(16).fill(false);
  if (!p) return out;
  const pitch = padPitch();
  const base = app.page * 16;
  for (const n of p.notes) {
    if (n.pitch !== pitch) continue;
    const i = Math.round(n.start / TICKS_PER_STEP) - base;
    if (i >= 0 && i < 16) out[i] = true;
  }
  return out;
}

/** The step being played in the selected loop, or -1. */
export function playhead(): number {
  const st = app.status?.tracks[app.track];
  const p = pattern();
  if (!st || !p || !playing() || app.status?.song_mode || st.active !== app.section) return -1;
  return Math.floor(st.progress * p.bars * 16) % (p.bars * 16);
}

export async function togglePlay(): Promise<void> {
  if (playing()) {
    await act({ type: "stop" });
    return;
  }
  const song = app.face === "song" && !app.open && hasSong(app.project);
  await act({ type: "set_song_mode", on: song });
  if (!song) await act({ type: "launch_scene", scene: rowNow() });
  await act({ type: "play" });
}

export async function toggleRecord(): Promise<void> {
  const r = app.project?.record;
  if (!r) return;
  const on = !r.notes;
  await act({ type: "set_record", notes: on, automation: on, quantize: true, song: false });
  if (on && !pattern()) await act({ type: "create_pattern", track: app.track, slot: app.section, bars: 1 });
  if (on && !playing()) await togglePlay();
}

/** Give the track another sound, in the octave where that sound sits best. */
export async function setInstrument(spec: import("./api").InstrumentSpec, octave?: number): Promise<void> {
  await act({ type: "swap", track: app.track, instrument: spec });
  if (octave !== undefined && track()?.kind === "melodic")
    await act({ type: "set_octave", track: app.track, octave });
  await refreshPads();
}

/**
 * Save: on a desktop, to the file the project is bound to (or, with none, to
 * one chosen); `as` chooses another and binds to it, `copy` writes one without.
 * Elsewhere the project file is handed over. Answers whether it was written.
 */
export async function saveFile(how?: "as" | "copy"): Promise<boolean> {
  if (desktop) {
    const name = label();
    // the bytes first, the file next, and only once it is written is the project clean
    const r = await snapshot().catch(() => null);
    if (!r) return false;
    const done = await desktop.projects.save(app.file, library.toBytes(r.lf), name, how);
    if (!done) return false;
    if (!done.file) {
      app.note = done.error ?? "it could not be written";
      return false;
    }
    if (how === "copy") say(`${tx("a copy is saved")}: ${done.file}`);
    else {
      await engine.call({ type: "save_project", written: now() }).catch(() => null);
      adopt(await engine.call<Project>({ type: "get_project" }).catch(() => null));
      bind(done.file);
      safe(() => localStorage.setItem(CURRENT, done.file));
      say(tx("saved"));
    }
    await refreshSets();
    return true;
  }
  const r = await act<library.FileInfo>({ type: "save_project", written: now() });
  if (!r) return false;
  const name = fileName();
  await engine
    .deliver([{ name: `${name}.lf`, data: library.toBytes(r.lf), type: "application/zip" }], name)
    .then((where) => {
      if (where) app.note = where;
      // on Android the copy in Downloads/Bifrost Pocket is offered to another app too
      (window as { PocketHost?: { share?: () => boolean } }).PocketHost?.share?.();
    })
    .catch((e) => (app.note = String(e)));
  return true;
}

/**
 * The sketch handed to Bifrost, the workstation it feeds (plans/adr/0009).
 * On a desktop it goes into Bifrost's projects folder and opens there; on a
 * phone or in a browser it is saved as a `.lf` (offered to another app on
 * Android), to be opened in Bifrost. The project stays as it is here.
 */
export async function sendToBifrost(): Promise<boolean> {
  if (!desktop) {
    const done = await saveFile();
    if (done && !app.note) say(tx("saved as a .lf: open it in bifrost to go on"));
    return done;
  }
  const r = await snapshot().catch(() => null);
  if (!r) return false;
  const done = await desktop.bifrost.send(library.toBytes(r.lf), label());
  if (!done.file) {
    app.note = done.error ?? "it could not be written";
    return false;
  }
  say(done.opened ? `${tx("sent to bifrost")}: ${done.file}` : `${tx("in bifrost's projects folder")}: ${done.file}`);
  return true;
}

export async function openFile(): Promise<void> {
  if (desktop) {
    if (!(await mayLeave())) return;
    const picked = await desktop.projects.open();
    if (picked) await openPicked(picked);
    return;
  }
  const file = await engine.pickFile(".lf,.mjolnir,.yggdrasil,.tinydaw,.json,application/zip,application/json");
  if (file) await openBytes(new Uint8Array(await file.arrayBuffer()));
}

/** On a desktop: a file picked, chosen from the menu or handed over by the system; a `.lf` is bound, an older set is not. */
export async function openPicked({ file, bytes }: { file: string; bytes: Uint8Array }): Promise<void> {
  const lf = /\.lf$/i.test(file) && isProjectFile(bytes);
  await show(isProjectFile(bytes) ? bytes : new TextDecoder().decode(bytes), lf ? file : library.newId(), lf ? file : null);
  if (lf && app.file === file) safe(() => localStorage.setItem(CURRENT, file));
}

/** On a desktop, when closing asked to save first: saved, then the window goes; cancelled, it stays. */
export async function saveAndLeave(): Promise<void> {
  if (await saveFile()) await desktop?.leave();
}

/** Open one of the sets that ship with the app. */
export async function openDemo(file: string): Promise<void> {
  try {
    const bytes = new Uint8Array(await (await fetch(new URL(`demos/${file}`, document.baseURI).href)).arrayBuffer());
    await openBytes(bytes);
  } catch {
    app.note = "the demo could not be loaded";
  }
}

const fileName = () => (app.project?.name || "beat").replace(/[^\w\- ]+/g, "").trim() || "beat";

/** What the export sheet gives, and how: the song, the section on screen as a loop, one file per track, MIDI or the project file; WAVs of 16 or 24 bits. */
export type ExportWhat = "song" | "row" | "stems" | "midi" | "project";
export interface ExportChoice {
  what: ExportWhat;
  bits: 16 | 24;
}
const EXPORT_KEY = "mjolnir.export";
const WHATS: ExportWhat[] = ["song", "row", "stems", "midi", "project"];

/** The choices made last time, which the sheet opens on. */
export function lastExport(): ExportChoice {
  try {
    const kept = JSON.parse(localStorage.getItem(EXPORT_KEY) ?? "{}") as Partial<ExportChoice>;
    return { what: WHATS.includes(kept.what as ExportWhat) ? (kept.what as ExportWhat) : "song", bits: kept.bits === 16 ? 16 : 24 };
  } catch {
    return { what: "song", bits: 24 };
  }
}

let stopExport: (() => void) | null = null;

/** Stop the export in progress: nothing is given. */
export function cancelExport(): void {
  stopExport?.();
}

/** Bounce what the sheet says into files and hand them over; several go as one zip. */
export async function exportAudio(choice: ExportChoice): Promise<void> {
  const p = app.project;
  if (!p || app.busy) return;
  try {
    localStorage.setItem(EXPORT_KEY, JSON.stringify(choice));
  } catch {
    // Not kept: the sheet opens on the song next time.
  }
  const song = choice.what === "song" || choice.what === "stems" || choice.what === "midi";
  if (song && !hasSong(p)) {
    app.note = "the timeline is empty → place loops on it first, or export the row";
    return;
  }
  app.busy = "rendering";
  app.exportProgress = 0;
  app.note = "";
  try {
    let name = fileName();
    const row = choice.what === "row" ? rowNow() : undefined;
    if (row !== undefined) {
      // a song made of just this row, as long as its longest loop
      if (!p.tracks.some((t, i) => t.slots[slotAt(i, row)])) throw "this row has no loops";
      name = `${name} ${(p.scenes[row]?.name ?? String(row + 1)).toLowerCase()}`;
    }
    const info = await snapshot(row === undefined ? {} : { row });
    if (choice.what === "project") {
      const where = await engine.deliver([{ name: `${name}.lf`, data: library.toBytes(info.lf), type: "application/octet-stream" }], name);
      app.note = where || "";
      app.exporting = false;
      return;
    }
    const what = choice.what === "midi" ? [-1] : choice.what === "stems" ? p.tracks.map((_, i) => i + 1) : [0];
    const job = engine.exportFiles(library.toBytes(info.lf), what, choice.bits, (done) => (app.exportProgress = done));
    stopExport = job.cancel;
    const { out, lowered, preview } = await job.done;
    const files: engine.OutFile[] = [];
    what.forEach((w, i) => {
      const data = out[i];
      if (!data) return;
      if (w === 0) files.push({ name: `${name}.wav`, data, type: "audio/wav" });
      else if (w === -1) files.push({ name: `${name}.mid`, data, type: "audio/midi" });
      else files.push({ name: `${name} ${String(w).padStart(2, "0")} ${p.tracks[w - 1].name.toLowerCase()}.wav`, data, type: "audio/wav" });
    });
    if (!files.length) throw "there was nothing to render";
    // The song's first thirty seconds: the project's preview, in its file from the next save.
    if (choice.what === "song" && preview) {
      await act({ type: "set_preview", wav: library.toBase64(preview) });
      // kept in this browser's library at once, so the list can play it
      if (app.set) await keepNow();
    }
    const bundle: engine.OutFile[] =
      files.length > 1 ? [{ name: `${name}.zip`, data: new Uint8Array(await engine.zip(files).arrayBuffer()), type: "application/zip" }] : files;
    const where = await engine.deliver(bundle, name);
    const most = Math.max(0, ...lowered);
    app.note = [where || "", most > 0.05 ? `${tx("lowered so as not to clip by")} ${most.toFixed(1)} dB` : ""].filter(Boolean).join(" · ");
    if (most <= 0.05) app.exporting = false;
  } catch (e) {
    app.note = e === "cancelled" ? "export cancelled" : String(e);
  } finally {
    stopExport = null;
    app.busy = "";
    app.exportProgress = null;
  }
}

/** Put the copied loop into the cell on screen. */
export async function pasteLoop(): Promise<void> {
  const c = app.clip;
  const from = c ? pattern(c.track, c.slot) : null;
  if (!c || !from) {
    app.note = "copy a loop first";
    return;
  }
  const t = app.track;
  const s = app.section;
  if (c.track === t) {
    if (c.slot !== s) await act({ type: "duplicate_pattern", track: t, from: c.slot, to: s });
    return;
  }
  // from another track: the notes come over one by one
  const notes = from.notes.map((n) => ({ ...n }));
  await act({ type: "create_pattern", track: t, slot: s, bars: from.bars });
  for (const note of notes) await act({ type: "add_note", track: t, slot: s, note });
}

export { engine };

/** The timeline has something on it: loops, or recordings from Bifrost. */
export const hasSong = (p: Project | null | undefined): boolean => !!p && (p.song.clips.length > 0 || (p.song.audio?.length ?? 0) > 0);
