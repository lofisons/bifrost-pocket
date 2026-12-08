// The door to the engine: an AudioWorklet running the WebAssembly module.
// `call` sends one action and resolves with its answer.

import type { Action, MixPlan, Project, Status } from "./api";
import { zipParts } from "./zip";

const enc = new TextEncoder();
const dec = new TextDecoder();
const asset = (name: string) => new URL(name, document.baseURI).href;

let ctx: AudioContext | null = null;
let node: AudioWorkletNode | null = null;
let wasm: ArrayBuffer | null = null;
let next = 1;
const waiting = new Map<number, { ok: (v: unknown) => void; err: (e: string) => void }>();
let listener: (s: Status, scope: Float32Array) => void = () => {};

/** Load the engine. The sound itself waits for the first touch (`wake`). */
export async function boot(): Promise<void> {
  wasm = await (await fetch(asset("mjolnir.wasm"))).arrayBuffer();
  // iOS: play even with the ring switch on silent
  const session = (navigator as { audioSession?: { type: string } }).audioSession;
  if (session) session.type = "playback";
  ctx = new AudioContext({ latencyHint: "interactive" });
  await addWorklet(ctx, asset("worklet.js"));
  node = new AudioWorkletNode(ctx, "mjolnir", {
    // one input: the microphone, connected only while the tuner listens
    numberOfInputs: 1,
    numberOfOutputs: 1,
    outputChannelCount: [2],
    processorOptions: { wasm },
  });
  node.port.onmessage = (e) => {
    const m = e.data;
    if (m.status) {
      listener(JSON.parse(dec.decode(m.status)), m.scope);
      return;
    }
    const w = waiting.get(m.id);
    if (!w) return;
    waiting.delete(m.id);
    const reply = JSON.parse(dec.decode(m.bytes));
    if ("err" in reply) w.err(reply.err);
    else w.ok(reply.ok);
  };
  node.connect(ctx.destination);
}

/** Load the worklet's code; some embedding pages only accept it as a blob or as data. */
async function addWorklet(ctx: AudioContext, url: string): Promise<void> {
  try {
    await ctx.audioWorklet.addModule(url);
    return;
  } catch {
    /* try the other ways */
  }
  const code = await (await fetch(url)).text();
  const blob = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
  try {
    await ctx.audioWorklet.addModule(blob);
  } catch {
    await ctx.audioWorklet.addModule(`data:text/javascript;base64,${btoa(code)}`);
  } finally {
    URL.revokeObjectURL(blob);
  }
}

/** Browsers only let sound start from a gesture: call this on every one. */
export function wake(): void {
  if (ctx && ctx.state !== "running") void ctx.resume();
}

export const audioRunning = () => ctx?.state === "running";
export const sampleRate = () => ctx?.sampleRate ?? 48000;
/** What the browser reports between the engine and the speaker, in ms. */
export const latencyMs = () =>
  ctx ? Math.round(((ctx.baseLatency ?? 0) + (ctx.outputLatency ?? 0)) * 1000) : 0;

export function call<T = Project>(action: Action): Promise<T> {
  return new Promise<T>((ok, err) => {
    if (!node) return err("the engine is not loaded");
    const id = next++;
    waiting.set(id, { ok: ok as (v: unknown) => void, err });
    const bytes = enc.encode(JSON.stringify(action));
    node.port.postMessage({ id, bytes }, [bytes.buffer]);
  });
}

/** Transport, meters and the picture of the signal, about 30 times a second. */
export function onStatus(cb: (s: Status, scope: Float32Array) => void): void {
  listener = cb;
}

/** Bounce a project file (its bytes) offline: `what` is 0 for the mix, -1 for MIDI, n for track n's stem. */
export function render(file: Uint8Array, what: number[]): Promise<(Uint8Array | null)[]> {
  return new Promise((ok, err) => {
    if (!wasm) return err("the engine is not loaded");
    const worker = new Worker(asset("render-worker.js"));
    worker.onmessage = (e) => {
      worker.terminate();
      ok(e.data.out);
    };
    worker.onerror = (e) => {
      worker.terminate();
      err(e.message);
    };
    worker.postMessage({ wasm, file, sampleRate: 44100, what });
  });
}

/** What the export sheet's bounce gives: each file (null where there was nothing), how many dB each WAV was lowered not to clip, and the song's preview. */
export interface Exported {
  out: (Uint8Array | null)[];
  lowered: number[];
  preview: Uint8Array | null;
}

/**
 * Bounce a project file for the export sheet, off the audio path: `what` as
 * for `render`, WAVs of `bits`; `progress` hears how far it is, 0..1. The
 * answer's `cancel` ends the bounce at once: the promise then fails with
 * "cancelled" and nothing is given.
 */
export function exportFiles(file: Uint8Array, what: number[], bits: 16 | 24, progress: (done: number) => void): { done: Promise<Exported>; cancel: () => void } {
  let cancel = () => {};
  const done = new Promise<Exported>((ok, err) => {
    if (!wasm) return err("the engine is not loaded");
    const worker = new Worker(asset("render-worker.js"));
    cancel = () => {
      worker.terminate();
      err("cancelled");
    };
    worker.onmessage = (e) => {
      const d = e.data as Partial<Exported> & { progress?: number };
      if (d.progress !== undefined) return progress(d.progress);
      worker.terminate();
      ok({ out: d.out ?? [], lowered: d.lowered ?? [], preview: d.preview ?? null });
    };
    worker.onerror = (e) => {
      worker.terminate();
      err(e.message);
    };
    worker.postMessage({ wasm, file, sampleRate: 44100, exporting: { items: what, bits } });
  });
  return { done, cancel };
}

/** Play a short recording (a project's preview) through the speakers; answers a way to stop it. */
export async function hear(bytes: Uint8Array, ended: () => void): Promise<() => void> {
  if (!ctx) throw "the engine is not loaded";
  await ctx.resume();
  const buffer = await ctx.decodeAudioData(bytes.slice().buffer);
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.connect(ctx.destination);
  source.onended = ended;
  source.start();
  return () => {
    source.onended = null;
    try {
      source.stop();
    } catch {
      // Already ended.
    }
  };
}

/**
 * Mix a project file off the audio path (*mix it*): its own copy of the
 * engine bounces each track and the song, a step at a time, and answers the
 * plan. `progress` hears how far it is, 0..1. The song keeps playing.
 */
export function mixPlan(file: Uint8Array, progress: (done: number) => void): Promise<MixPlan> {
  return new Promise((ok, err) => {
    if (!wasm) return err("the engine is not loaded");
    const worker = new Worker(asset("render-worker.js"));
    worker.onmessage = (e) => {
      const d = e.data as { progress?: number; plan?: string; error?: string };
      if (d.progress !== undefined) return progress(d.progress);
      worker.terminate();
      if (d.error) err(d.error);
      else ok(JSON.parse(d.plan ?? "null") as MixPlan);
    };
    worker.onerror = (e) => {
      worker.terminate();
      err(e.message);
    };
    worker.postMessage({ wasm, file, sampleRate: 44100, mix: true });
  });
}

export interface OutFile {
  name: string;
  data: Uint8Array | string;
  type: string;
}

/** A host that saves files itself (a page embedded in another app), when there is one. */
interface HostSaver {
  save(r: { filename: string; data: Blob | string }): Promise<unknown>;
}
async function hostSaver(): Promise<HostSaver | null> {
  const host = (window as { claude?: { use?: (name: string) => Promise<unknown> } }).claude;
  if (!host?.use) return null;
  return ((await host.use("downloads").catch(() => null)) as HostSaver | null) ?? null;
}

/**
 * Hand files to the person. In a plain browser each one downloads. An
 * embedding host only takes a few formats: there a project file (itself a
 * zip) goes as `.lf.zip`, and audio travels inside one `.zip`.
 */
export async function deliver(files: OutFile[], bundle: string): Promise<string | void> {
  // inside the Android app the device saves the file, in pieces
  const device = (window as { MjolnirHost?: { begin(n: string, t: string): void; append(b: string): void; finish(): string } })
    .MjolnirHost;
  if (device) {
    let where = "";
    for (const f of files) {
      const bytes = typeof f.data === "string" ? enc.encode(f.data) : f.data;
      device.begin(f.name, f.type);
      for (let i = 0; i < bytes.length; i += 0x60000) {
        let piece = "";
        const part = bytes.subarray(i, i + 0x60000);
        for (let k = 0; k < part.length; k += 0x8000) piece += String.fromCharCode(...part.subarray(k, k + 0x8000));
        device.append(btoa(piece));
      }
      where = device.finish();
      if (!where) throw "the file could not be saved on this device";
    }
    return `saved to ${where.replace(/\/[^/]*$/, "")}`;
  }
  const host = await hostSaver();
  if (!host) {
    for (const f of files) {
      const url = URL.createObjectURL(new Blob([f.data as BlobPart], { type: f.type }));
      const a = document.createElement("a");
      a.href = url;
      a.download = f.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    }
    return;
  }
  try {
    if (files.length === 1 && files[0].type === "application/json") {
      await host.save({ filename: `${files[0].name}.json`, data: files[0].data as string });
    } else if (files.length === 1 && files[0].type === "application/zip") {
      const f = files[0];
      await host.save({ filename: f.name.endsWith(".zip") ? f.name : `${f.name}.zip`, data: new Blob([f.data as BlobPart], { type: f.type }) });
    } else {
      await host.save({ filename: `${bundle}.zip`, data: zip(files) });
    }
  } catch (e) {
    const code = (e as { code?: string }).code;
    throw code === "declined" ? "not saved → the file was declined" : `could not save here (${code ?? "unavailable"})`;
  }
}

/** A zip archive with the files stored as they are (audio does not compress). */
export const zip = (files: OutFile[]): Blob => new Blob(zipParts(files) as BlobPart[], { type: "application/zip" });

/** Decode any audio the browser understands. */
export function decode(bytes: ArrayBuffer): Promise<AudioBuffer> {
  if (!ctx) return Promise.reject("the engine is not loaded");
  return ctx.decodeAudioData(bytes);
}

let mic: { stream: MediaStream; source: MediaStreamAudioSourceNode } | null = null;

/** Lend the microphone to the engine (the tuner). Throws when it is refused. */
export async function listen(): Promise<void> {
  if (mic || !ctx || !node) return;
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  });
  const source = ctx.createMediaStreamSource(stream);
  source.connect(node);
  mic = { stream, source };
}

/** Give the microphone back: the system's light goes out. */
export function stopListening(): void {
  if (!mic) return;
  mic.source.disconnect();
  mic.stream.getTracks().forEach((t) => t.stop());
  mic = null;
}

/** Record the microphone until `stop` is called; resolves with what it heard. */
export async function record(): Promise<{ stop: () => Promise<AudioBuffer> }> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  });
  const recorder = new MediaRecorder(stream);
  const parts: Blob[] = [];
  recorder.ondataavailable = (e) => parts.push(e.data);
  recorder.start();
  return {
    stop: () =>
      new Promise<AudioBuffer>((ok, err) => {
        recorder.onstop = async () => {
          stream.getTracks().forEach((t) => t.stop());
          try {
            ok(await decode(await new Blob(parts).arrayBuffer()));
          } catch (e) {
            err(e);
          }
        };
        recorder.stop();
      }),
  };
}

/** Ask for one file. */
export function pickFile(accept: string): Promise<File | null> {
  return new Promise((ok) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.onchange = () => ok(input.files?.[0] ?? null);
    input.oncancel = () => ok(null);
    input.click();
  });
}

/** Ask for one file and read it as text. */
export function pickText(accept: string): Promise<string | null> {
  return new Promise((ok) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.onchange = async () => ok(input.files?.[0] ? await input.files[0].text() : null);
    input.oncancel = () => ok(null);
    input.click();
  });
}
