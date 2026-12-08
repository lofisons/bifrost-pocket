// Writes the fixtures in this folder with Bifrost's own container code
// (lib/bifrost/lf.ts and zip.ts, from a checkout of Bifrost given as
// BIFROST=path), from projects made after the format's worked example. They
// stand in for files saved from Bifrost 0.7.0 until the owner adds some.
//
//   BIFROST=../bifrost node tests/fixtures/lf/make.mjs
//
// `plays.lf` holds the preview Bifrost's own engine renders of it: with
// BIFROST_ENGINE naming a built `bifrost-engine` (its `--render`), it is
// rendered again; without, the preview already in the file is kept. ONLY=a,b
// writes those fixtures alone.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const lib = join(process.env.BIFROST ?? "../bifrost", "lib/bifrost");
const work = mkdtempSync(join(tmpdir(), "lf-"));
for (const f of ["lf.ts", "zip.ts"]) {
  // Node runs TypeScript as it is, but wants the extension on an import
  const text = readFileSync(join(lib, f), "utf8").replace(/from "\.\/zip"/g, 'from "./zip.ts"');
  writeFileSync(join(work, f), text);
}
const { lfBytes } = await import(join(work, "lf.ts"));
const writer = { app: "Bifrost", version: "0.7.0" };
const when = new Date("2026-11-30T18:04:11.512Z");

// a WAV of a tone: 16-bit PCM, one channel
function wav(seconds, hz, rate = 24000) {
  const n = Math.round(seconds * rate);
  const b = new Uint8Array(44 + n * 2);
  const v = new DataView(b.buffer);
  const str = (at, s) => [...s].forEach((c, i) => (b[at + i] = c.charCodeAt(0)));
  str(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); str(8, "WAVE"); str(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, "data"); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.round(Math.sin((i / rate) * hz * 2 * Math.PI) * 8000 * Math.min(1, (n - i) / 2000)), true);
  return b;
}

const kitTrack = (id, name, hue) => ({
  id, name, kind: "drums", hue, mute: false, solo: false,
  mix: { level: 65, pan: 50, tone: 100, drive: 0, space: 10 },
  sound: { name: "808", wave: "sine", tune: 0, decay: 0.4 },
  patterns: [{ id: "p1", name: "A", beats: 4, lanes: [
    { key: "kick", label: "kick", drum: "kick", grid: 12, notes: [
      { id: "n1", start: 0, length: 12, level: 90, chance: 100, repeat: 1 },
      { id: "n2", start: 96, length: 12, level: 80, chance: 100, repeat: 1 } ] },
    { key: "snare", label: "snare", drum: "snare", grid: 12, notes: [
      { id: "n3", start: 48, length: 12, level: 85, chance: 100, repeat: 1 },
      { id: "n4", start: 144, length: 12, level: 85, chance: 100, repeat: 1 } ] },
    { key: "hat", label: "hat", drum: "hat", grid: 12, notes: [0, 24, 48, 72, 96, 120, 144, 168].map((s, i) => ({ id: `h${i}`, start: s, length: 12, level: 60, chance: 100, repeat: 1 })) },
  ] }],
});
const keysTrack = {
  id: "t3", name: "Keys", kind: "melodic", hue: 274, mute: false, solo: false,
  mix: { level: 60, pan: 45, tone: 80, drive: 0, space: 20 },
  sound: { name: "Soft piano", wave: "tri", tune: 0, decay: 0.8, engine: "mjolnir", id: "preset:soft_piano" },
  patterns: [{ id: "p3", name: "A", beats: 8, lanes: [57, 60, 64].map((pitch) => ({ key: `k${pitch}`, label: String(pitch), pitch, grid: 12, notes: [{ id: `c${pitch}`, start: 0, length: 192, level: 70, chance: 100, repeat: 1 }] })) }],
};
const base = (id, name) => ({ id, name, ticks: 48, bpm: 92, beats: 4, unit: 4, key: { root: 9, scale: "minor" }, swing: 0, metronome: false, master: 80, loop: null, markers: [], instructions: "", inherit: true, tracks: [], clips: [], recordings: {}, chats: [{ id: "ch1", name: "Chat 1", made: 1764460800000, messages: [] }] });

const files = {};

files["empty.lf"] = lfBytes({ project: base("e1", "Empty"), writer, audio: {}, when });

{
  const p = base("j3k9", "Night drive");
  p.markers = [{ id: "mk1", beat: 16, name: "drop" }];
  p.tracks = [kitTrack("t1", "Kit", 24), keysTrack];
  p.clips = [
    { id: "c1", trackId: "t1", start: 0, length: 32, pattern: "p1" },
    { id: "c3", trackId: "t3", start: 8, length: 24, pattern: "p3" },
  ];
  files["example.lf"] = lfBytes({ project: p, writer, audio: {}, preview: wav(2, 220), when });
}

{
  const p = base("r7", "With recordings");
  p.tracks = [kitTrack("t1", "Kit", 24), { id: "t2", name: "Vox", kind: "audio", hue: 200, mute: false, solo: false, mix: { level: 65, pan: 50, tone: 100, drive: 0, space: 0 }, sound: { name: "audio", wave: "sine", tune: 0, decay: 0.5 }, patterns: [{ id: "p2", name: "A", beats: 4, lanes: [] }] }];
  p.clips = [
    { id: "c1", trackId: "t1", start: 0, length: 32, pattern: "p1" },
    { id: "c2", trackId: "t2", start: 16, length: 16, audio: "r12ab", fadeOut: 1, offset: 0.5, gain: 90 },
    { id: "c4", trackId: "t2", start: 4, length: 4, audio: "vox 2/ü" },
  ];
  p.recordings = { r12ab: { name: "Vox 18.02", seconds: 10.4, peaks: [0.1, 0.4, 0.38] }, "vox 2/ü": { name: "Vox 2", seconds: 2, peaks: [0.2] } };
  files["recordings.lf"] = lfBytes({ project: p, writer, audio: { r12ab: wav(10.4, 330), "vox 2/ü": wav(2, 440) }, when });
}

{
  const p = base("x9", "Plugins, buses and automation");
  p.loop = { start: 0, end: 4 };
  p.buses = [{ id: "b1", name: "Drums bus", hue: 30, mute: false, mix: { level: 70, pan: 50, tone: 100, drive: 0, space: 0 }, effects: [{ id: "fx3", plugin: { format: "BIFROST", class: "glue", name: "Glue" }, params: { amount: 40 } }] }];
  const kit = kitTrack("t1", "Kit", 24);
  kit.out = "b1";
  kit.effects = [{ id: "fx1", plugin: { format: "BIFROST", class: "draupnir", name: "Tape echo" }, params: { time: 380, feedback: 0.45 } }];
  const lead = { ...keysTrack, id: "t4", name: "Lead", sound: { name: "Serum", wave: "saw", tune: 0, decay: 0.5, engine: "vst3", plugin: { format: "VST3", path: "/Library/Audio/Plug-Ins/VST3/Serum.vst3", class: "abc", name: "Serum" }, state: "AAEC" }, sends: { b1: 20 } };
  lead.effects = [{ id: "fx2", plugin: { format: "CLAP", path: "/usr/lib/clap/x.clap", class: "x", name: "X" }, sidechain: "t1" }];
  p.tracks = [kit, lead];
  p.clips = [{ id: "c1", trackId: "t1", start: 0, length: 16, pattern: "p1" }, { id: "c5", trackId: "t4", start: 0, length: 16, pattern: "p3" }];
  p.automation = [{ id: "a1", trackId: "t4", param: "level", points: [{ beat: 0, value: 20 }, { beat: 16, value: 80 }] }];
  files["plugins-buses-automation.lf"] = lfBytes({ project: p, writer, audio: {}, when });
}

{
  // what a later version or another app may put in: a manifest field and an entry this reader does not know
  const p = base("u1", "Unknown things");
  p.tracks = [kitTrack("t1", "Kit", 24)];
  files["unknown.lf"] = lfBytes({ project: p, writer, audio: {}, when, manifest: { mood: "late", made: { by: "hand" } }, others: [{ name: "extra/thing.json", data: new TextEncoder().encode('{"kept": true}') }] });
}

{
  // only what Bifrost Pocket plays: Bifrost Pocket's own sounds (Bifrost plays them through
  // Bifrost Pocket's plugin), a loop placed at half a bar and partway into itself, a
  // recording placed with an offset, a gain and fades, a muted one, and a
  // level that moves; nothing sent to the echo
  const p = base("pl1", "What both play");
  p.bpm = 100;
  const kit = kitTrack("t1", "Kit", 24);
  kit.mix.space = 0;
  kit.sound = { name: "808", wave: "sine", tune: 0, decay: 0.4, engine: "mjolnir", id: "kit:LoFi" };
  const keys = { ...keysTrack, id: "t2", name: "Keys", mix: { level: 60, pan: 40, tone: 90, drive: 0, space: 0 }, sound: { name: "Tine piano", wave: "tri", tune: 0, decay: 0.8, engine: "mjolnir", id: "macro:tine" } };
  const vox = { id: "t3", name: "Vox", kind: "audio", hue: 200, mute: false, solo: false, mix: { level: 70, pan: 55, tone: 100, drive: 0, space: 0 }, sound: { name: "audio", wave: "sine", tune: 0, decay: 0.5 }, patterns: [{ id: "p9", name: "A", beats: 4, lanes: [] }] };
  p.tracks = [kit, keys, vox];
  p.clips = [
    { id: "c1", trackId: "t1", start: 0, length: 32, pattern: "p1" },
    { id: "c2", trackId: "t2", start: 2, length: 22, pattern: "p3", offset: 2 },
    { id: "c3", trackId: "t3", start: 4, length: 12, audio: "tone1", offset: 0.5, gain: 80, fadeIn: 1, fadeOut: 2 },
    { id: "c4", trackId: "t3", start: 20, length: 8, audio: "tone2", muted: true },
    { id: "c5", trackId: "t3", start: 24, length: 6, audio: "tone2", fadeIn: 0.5 },
  ];
  p.automation = [{ id: "a1", trackId: "t2", param: "level", points: [{ beat: 0, value: 30 }, { beat: 24, value: 75 }] }];
  p.markers = [{ id: "mk1", beat: 0, name: "intro" }, { id: "mk2", beat: 16, name: "drop" }];
  p.recordings = { tone1: { name: "Tone 1", seconds: 8, peaks: [0.24] }, tone2: { name: "Tone 2", seconds: 4, peaks: [0.24] } };
  const audio = { tone1: wav(8, 330, 48000), tone2: wav(4, 523.25, 48000) };
  let preview = null;
  if (process.env.BIFROST_ENGINE) {
    const dir = mkdtempSync(join(tmpdir(), "lf-render-"));
    mkdirSync(join(dir, "audio"));
    writeFileSync(join(dir, "project.json"), JSON.stringify(p));
    for (const [id, data] of Object.entries(audio)) writeFileSync(join(dir, "audio", `${id}.wav`), data);
    execFileSync(process.env.BIFROST_ENGINE, ["--render", join(dir, "project.json"), join(dir, "preview.wav"), "30"], { stdio: "inherit" });
    preview = new Uint8Array(readFileSync(join(dir, "preview.wav")));
  } else {
    const { readLf } = await import(join(work, "lf.ts"));
    preview = readLf(new Uint8Array(readFileSync(join(here, "plays.lf")))).preview();
  }
  files["plays.lf"] = lfBytes({ project: p, writer: { app: "Bifrost", version: "0.8.0" }, audio, preview, when });
}

{
  // four things Bifrost Pocket keeps and does not play: a plugin, takes, a
  // stretched recording and an effect it has not got
  const p = base("np1", "Four things");
  const kit = kitTrack("t1", "Kit", 24);
  kit.effects = [{ id: "fx1", plugin: { format: "BIFROST", class: "glue", name: "Glue" }, params: { amount: 40 } }];
  const lead = { ...keysTrack, id: "t2", name: "Lead", sound: { name: "Serum", wave: "saw", tune: 0, decay: 0.5, engine: "vst3", plugin: { format: "VST3", path: "/Library/Audio/Plug-Ins/VST3/Serum.vst3", class: "abc", name: "Serum" }, state: "AAEC" } };
  const take = (id, start) => ({ id, name: `Take ${id}`, start, length: 8, audio: "r1" });
  const comped = { id: "t3", name: "Comped", kind: "audio", hue: 150, mute: false, solo: false, mix: { level: 65, pan: 50, tone: 100, drive: 0, space: 0 }, sound: { name: "audio", wave: "sine", tune: 0, decay: 0.5 }, patterns: [{ id: "p8", name: "A", beats: 4, lanes: [] }], comp: { takes: [take("k1", 0), take("k2", 0)], choices: [{ start: 0, end: 4, take: "k1" }, { start: 4, end: 8, take: "k2" }] } };
  const vox = { id: "t4", name: "Vox", kind: "audio", hue: 200, mute: false, solo: false, mix: { level: 65, pan: 50, tone: 100, drive: 0, space: 0 }, sound: { name: "audio", wave: "sine", tune: 0, decay: 0.5 }, patterns: [{ id: "p9", name: "A", beats: 4, lanes: [] }] };
  p.tracks = [kit, lead, comped, vox];
  p.clips = [
    { id: "c1", trackId: "t1", start: 0, length: 16, pattern: "p1" },
    { id: "c2", trackId: "t2", start: 0, length: 16, pattern: "p3" },
    { id: "c3", trackId: "t4", start: 0, length: 4, audio: "r1" },
    { id: "c4", trackId: "t4", start: 8, length: 6, audio: "r1", stretch: 1.5 },
  ];
  p.recordings = { r1: { name: "Voice", seconds: 3, peaks: [0.24] } };
  files["unplayed.lf"] = lfBytes({ project: p, writer, audio: { r1: wav(3, 262) }, when });
}

const only = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
for (const [name, bytes] of Object.entries(files)) {
  if (only && !only.has(name)) continue;
  writeFileSync(join(here, name), bytes);
  console.log(name, bytes.length);
}
