// Where projects live on a desktop (ADR 0002): `.lf` files, each one whole
// project. The library is the `.lf` files directly inside one folder
// (Documents/Bifrost Pocket); a file opened from anywhere else is edited where it is
// and listed as recent for as long as it is there.
//
//   <library>/Night drive.lf
//   <library>/backups/Night drive 2026-12-08 18.04.lf   dated copies, the last three of each
//   <dir>/.Night drive.lf.recovery/project.lf           what was not saved yet, beside its file
//   <data>/recovery/project.lf                           the same, for a project with no file yet
//
// Saving writes the whole file beside the old one and renames it over it, so
// what was there stays whole if anything fails. What the app writes by itself
// between saves is the recovery copy, never the file: a clean save or a clean
// close removes it, a crash leaves it to be offered back at the next start.
//
// Nothing here knows about Electron: the shell hands it the folders.
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");

const EXT = ".lf";
// A dated copy is put aside at most this often, in milliseconds, and this many are kept.
const EVERY = Number(process.env.POCKET_BACKUP_EVERY ?? 10 * 60 * 1000);
const KEEP = 3;
const RECENT = 8;

/** A name a file can have on every system. */
const safe = (name) =>
  String(name || "")
    .replace(/[<>:"/\\|?*\u0000-\u001f]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[. ]+|[. ]+$/g, "")
    .slice(0, 80) || "Untitled";

/** One entry of a zip, stored or deflated; null when it is not there. */
function zipEntry(bytes, name) {
  const b = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
  // the end of the central directory, read from the back
  let end = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 22 - 65535); i--) {
    if (b.readUInt32LE(i) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) return null;
  const count = b.readUInt16LE(end + 10);
  let at = b.readUInt32LE(end + 16);
  for (let n = 0; n < count && at + 46 <= b.length; n++) {
    if (b.readUInt32LE(at) !== 0x02014b50) return null;
    const method = b.readUInt16LE(at + 10);
    const size = b.readUInt32LE(at + 20);
    const nameLength = b.readUInt16LE(at + 28);
    const extra = b.readUInt16LE(at + 30);
    const comment = b.readUInt16LE(at + 32);
    const local = b.readUInt32LE(at + 42);
    const entry = b.toString("utf8", at + 46, at + 46 + nameLength);
    if (entry === name) {
      const start = local + 30 + b.readUInt16LE(local + 26) + b.readUInt16LE(local + 28);
      const data = b.subarray(start, start + size);
      if (method === 0) return data;
      if (method === 8) return zlib.inflateRawSync(data);
      return null;
    }
    at += 46 + nameLength + extra + comment;
  }
  return null;
}

/** What the list shows of a project file: its name, tempo, tracks, and whether it has a preview. */
function brief(file) {
  const stat = fs.statSync(file);
  const info = { id: file, file, name: path.basename(file, EXT), updated: stat.mtimeMs, bpm: 0, tracks: 0, preview: false };
  try {
    const bytes = fs.readFileSync(file);
    const json = zipEntry(bytes, "project.json");
    if (json) {
      const p = JSON.parse(json.toString("utf8"));
      info.bpm = Math.round(Number(p.bpm) || 0);
      info.tracks = Array.isArray(p.tracks) ? p.tracks.length : 0;
    }
    info.preview = !!zipEntry(bytes, "preview.wav");
  } catch {
    // listed by its name alone
  }
  return info;
}

/** Why a file could not be written, in words a person can act on. */
function whyNot(error) {
  const code = error && error.code;
  if (code === "ENOSPC") return "the disk is full → free some space, or save it on another disk with save as";
  if (code === "EACCES" || code === "EPERM" || code === "EROFS") return "that folder can't be written to → save it somewhere else with save as";
  if (code === "ENOENT") return "its folder is not there any more → save it somewhere else with save as";
  return `${(error && error.message) || "it could not be written"} → try again, or save it somewhere else with save as`;
}

/** The bytes written to `target` whole or not at all: beside it first, then renamed over it. */
function writeWhole(target, bytes) {
  const part = `${target}.saving`;
  try {
    const fd = fs.openSync(part, "w");
    try {
      fs.writeSync(fd, bytes);
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(part, target);
  } catch (error) {
    fs.rmSync(part, { force: true });
    throw error;
  }
}

const stamp = (d = new Date()) => {
  const two = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}.${two(d.getMinutes())}.${two(d.getSeconds())}`;
};

function open({ configFile, defaultFolder, dataFolder }) {
  const readConfig = () => {
    try {
      return JSON.parse(fs.readFileSync(configFile, "utf8"));
    } catch {
      return {};
    }
  };
  const writeConfig = (change) => {
    const next = { ...readConfig(), ...change };
    fs.mkdirSync(path.dirname(configFile), { recursive: true });
    fs.writeFileSync(configFile, JSON.stringify(next, null, 1));
    return next;
  };
  const folder = () => readConfig().projectsFolder || defaultFolder;
  const inLibrary = (file) => path.dirname(path.resolve(file)) === path.resolve(folder());
  const isProject = (file) => {
    try {
      return fs.statSync(file).isFile();
    } catch {
      return false;
    }
  };

  /** The recent files that are still there, the last opened first. */
  const recent = () => (readConfig().recent || []).filter(isProject);
  const remember = (file) => {
    const full = path.resolve(file);
    writeConfig({ recent: [full, ...recent().filter((f) => f !== full)].slice(0, RECENT) });
  };

  /** Every project in the library, then the recent files from elsewhere; the one touched last first. */
  function list() {
    let names = [];
    try {
      names = fs.readdirSync(folder()).filter((n) => n.toLowerCase().endsWith(EXT) && !n.startsWith("."));
    } catch {
      // no library yet
    }
    const here = names.map((n) => brief(path.join(folder(), n))).sort((a, b) => b.updated - a.updated);
    const away = recent()
      .filter((f) => !inLibrary(f))
      .map((f) => ({ ...brief(f), recent: true }));
    return [...here, ...away];
  }

  /** A project file's bytes; opening it from elsewhere lists it as recent. */
  function read(file) {
    const bytes = fs.readFileSync(file);
    remember(file);
    return bytes;
  }

  /** A dated copy of what is in `file` before it is written over: at most one in EVERY, the last three kept. */
  function backUp(file) {
    if (!isProject(file)) return;
    const dir = path.join(folder(), "backups");
    const base = path.basename(file, EXT);
    let kept = [];
    try {
      kept = fs
        .readdirSync(dir)
        .filter((n) => n.startsWith(`${base} `) && /^\d{4}-\d\d-\d\d \d\d\.\d\d\.\d\d\.lf$/.test(n.slice(base.length + 1)))
        .sort();
    } catch {
      // the first one
    }
    const last = kept[kept.length - 1];
    if (last && Date.now() - fs.statSync(path.join(dir, last)).mtimeMs < EVERY) return;
    fs.mkdirSync(dir, { recursive: true });
    fs.copyFileSync(file, path.join(dir, `${base} ${stamp()}${EXT}`));
    kept = fs
      .readdirSync(dir)
      .filter((n) => n.startsWith(`${base} `) && n.endsWith(EXT))
      .sort();
    for (const old of kept.slice(0, Math.max(0, kept.length - KEEP))) fs.rmSync(path.join(dir, old), { force: true });
  }

  /** The project written to `file`, whole; the recovery copy goes. Answers `{ file }` or `{ error }`. */
  function save(file, bytes) {
    try {
      const target = path.resolve(file.toLowerCase().endsWith(EXT) ? file : `${file}${EXT}`);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      backUp(target);
      writeWhole(target, Buffer.from(bytes));
      if (!inLibrary(target)) remember(target);
      return { file: target };
    } catch (error) {
      return { error: whyNot(error) };
    }
  }

  /** A free name in the library for a project called `name`. */
  function freeName(name) {
    fs.mkdirSync(folder(), { recursive: true });
    const base = safe(name);
    for (let n = 1; ; n++) {
      const file = path.join(folder(), `${n === 1 ? base : `${base} ${n}`}${EXT}`);
      if (!fs.existsSync(file)) return file;
    }
  }

  // The recovery copy: one project is open at a time, so there is one.
  const recoveryOf = (file) => (file ? path.join(path.dirname(file), `.${path.basename(file)}.recovery`) : path.join(dataFolder, "recovery"));

  /** What was not saved, written beside its file (or in the app's data for a project with no file yet). */
  function recover(file, bytes) {
    const was = readConfig().recovery;
    const dir = recoveryOf(file);
    fs.mkdirSync(dir, { recursive: true });
    writeWhole(path.join(dir, "project.lf"), Buffer.from(bytes));
    if (was && was.dir !== dir) fs.rmSync(was.dir, { recursive: true, force: true });
    writeConfig({ recovery: { dir, file: file || null } });
  }

  /** The recovery copy let go of: after a save, a clean close, or "don't save". */
  function discard() {
    const was = readConfig().recovery;
    if (was?.dir) fs.rmSync(was.dir, { recursive: true, force: true });
    writeConfig({ recovery: null });
  }

  /** What a crash left: the unsaved project and the file it belongs to, or null. */
  function recovered() {
    const was = readConfig().recovery;
    if (!was?.dir) return null;
    try {
      const bytes = fs.readFileSync(path.join(was.dir, "project.lf"));
      return { file: was.file && isProject(was.file) ? was.file : null, bytes };
    } catch {
      writeConfig({ recovery: null });
      return null;
    }
  }

  /** A project put in the library under a free name (a copy, or one carried over from the browser's storage). */
  function add(name, bytes) {
    return save(freeName(name), bytes);
  }

  return { folder, list, read, save, add, recover, discard, recovered, recent, remember, inLibrary, freeName };
}

module.exports = { open, zipEntry, safe, whyNot };
