// The desktop's store of project files (projects.cjs), without Electron.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const zlib = require("node:zlib");
const projects = require("./projects.cjs");

function room() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pocket-store-"));
  const store = projects.open({ configFile: path.join(dir, "data", "projects.json"), defaultFolder: path.join(dir, "Bifrost Pocket"), dataFolder: path.join(dir, "data") });
  return { dir, store };
}

// A zip of named entries, stored or deflated, as a project file is.
function zip(entries, deflate = false) {
  const locals = [];
  const central = [];
  let at = 0;
  for (const [name, text] of Object.entries(entries)) {
    const raw = Buffer.from(text);
    const data = deflate ? zlib.deflateRawSync(raw) : raw;
    const n = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(deflate ? 8 : 0, 8);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(n.length, 26);
    const head = Buffer.alloc(46);
    head.writeUInt32LE(0x02014b50, 0);
    head.writeUInt16LE(deflate ? 8 : 0, 10);
    head.writeUInt32LE(data.length, 20);
    head.writeUInt32LE(raw.length, 24);
    head.writeUInt16LE(n.length, 28);
    head.writeUInt32LE(at, 42);
    locals.push(local, n, data);
    central.push(head, n);
    at += 30 + n.length + data.length;
  }
  const dir = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(central.length / 2, 8);
  end.writeUInt16LE(central.length / 2, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...locals, dir, end]);
}
const song = (bpm, tracks, preview) => zip({ "project.json": JSON.stringify({ bpm, tracks: Array.from({ length: tracks }, () => ({})) }), ...(preview ? { "preview.wav": "RIFF" } : {}) });

test("a zip's entries are read stored or deflated", () => {
  assert.equal(projects.zipEntry(zip({ "a.txt": "hello" }), "a.txt").toString(), "hello");
  assert.equal(projects.zipEntry(zip({ "a.txt": "hello" }, true), "a.txt").toString(), "hello");
  assert.equal(projects.zipEntry(zip({ "a.txt": "hello" }), "b.txt"), null);
  assert.equal(projects.zipEntry(Buffer.from("not a zip"), "a.txt"), null);
});

test("saving writes the file whole, and the library lists it with its tempo, tracks and preview", () => {
  const { dir, store } = room();
  const file = path.join(dir, "Bifrost Pocket", "Night.lf");
  assert.deepEqual(store.save(file, song(92, 3, true)), { file });
  assert.equal(fs.existsSync(`${file}.saving`), false);
  const [one] = store.list();
  assert.equal(one.name, "Night");
  assert.equal(one.bpm, 92);
  assert.equal(one.tracks, 3);
  assert.equal(one.preview, true);
});

test("a file saved elsewhere is recent, listed after the library, and goes from the list when it is gone", () => {
  const { dir, store } = room();
  store.save(path.join(dir, "Bifrost Pocket", "Here.lf"), song(100, 1));
  const away = path.join(dir, "elsewhere", "Away.lf");
  store.save(away, song(120, 2));
  assert.deepEqual(store.list().map((p) => [p.name, !!p.recent]), [["Here", false], ["Away", true]]);
  fs.rmSync(away);
  assert.deepEqual(store.list().map((p) => p.name), ["Here"]);
});

test("saving over a file keeps three dated copies of what was there", () => {
  const { dir, store } = room();
  const file = path.join(dir, "Bifrost Pocket", "Song.lf");
  store.save(file, song(90, 1));
  const backups = path.join(dir, "Bifrost Pocket", "backups");
  for (let i = 0; i < 5; i++) {
    store.save(file, song(91 + i, 1));
    // a backup at most once in ten minutes: make the last one look old
    for (const n of fs.existsSync(backups) ? fs.readdirSync(backups) : []) fs.utimesSync(path.join(backups, n), new Date(0), new Date(0));
    // and give the next one another second
    const later = new Date(Date.now() + (i + 1) * 1000);
    fs.utimesSync(file, later, later);
    store.save(file, song(95 + i, 1));
  }
  const kept = fs.readdirSync(backups);
  assert.ok(kept.length >= 1 && kept.length <= 3, kept.join());
  assert.ok(kept.every((n) => /^Song \d{4}-\d\d-\d\d \d\d\.\d\d\.\d\d\.lf$/.test(n)), kept.join());
});

test("the recovery copy sits beside its file, is found after a crash, and goes when let go of", () => {
  const { dir, store } = room();
  const file = path.join(dir, "Bifrost Pocket", "Song.lf");
  store.save(file, song(90, 1));
  store.recover(file, song(140, 2));
  const beside = path.join(dir, "Bifrost Pocket", ".Song.lf.recovery");
  assert.ok(fs.existsSync(path.join(beside, "project.lf")));
  // a start after a crash: another store over the same folders
  const again = projects.open({ configFile: path.join(dir, "data", "projects.json"), defaultFolder: path.join(dir, "Bifrost Pocket"), dataFolder: path.join(dir, "data") });
  const back = again.recovered();
  assert.equal(back.file, file);
  assert.equal(JSON.parse(projects.zipEntry(back.bytes, "project.json")).bpm, 140);
  again.discard();
  assert.equal(fs.existsSync(beside), false);
  assert.equal(again.recovered(), null);
  // the library does not list it
  assert.deepEqual(again.list().map((p) => p.name), ["Song"]);
});

test("a project with no file keeps its recovery copy in the app's data, and moves beside a file once it has one", () => {
  const { dir, store } = room();
  store.recover(null, song(100, 1));
  assert.ok(fs.existsSync(path.join(dir, "data", "recovery", "project.lf")));
  assert.equal(store.recovered().file, null);
  const file = path.join(dir, "Bifrost Pocket", "First.lf");
  store.save(file, song(100, 1));
  store.recover(file, song(101, 1));
  assert.equal(fs.existsSync(path.join(dir, "data", "recovery")), false);
});

test("a copy is added under a free name, and a file that cannot be written says why", () => {
  const { dir, store } = room();
  assert.equal(path.basename(store.add("Beat", song(90, 1)).file), "Beat.lf");
  assert.equal(path.basename(store.add("Beat", song(90, 1)).file), "Beat 2.lf");
  assert.equal(path.basename(store.add("a/b:c", song(90, 1)).file), "a b c.lf");
  fs.writeFileSync(path.join(dir, "blocker"), "");
  const failed = store.save(path.join(dir, "blocker", "x.lf"), song(90, 1));
  assert.match(failed.error, /save as/);
});
