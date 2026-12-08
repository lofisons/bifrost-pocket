// Handing a sketch to Bifrost (plans/adr/0009): where Bifrost keeps its
// projects, a name of its own there, and Bifrost found where its installers
// leave it. Run with `pnpm test:unit`.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const bifrost = require("./bifrost.cjs");

const room = () => fs.mkdtempSync(path.join(os.tmpdir(), "pocket-bifrost-"));

test("Bifrost's projects folder is its own setting, else Documents/Bifrost", () => {
  const dir = room();
  const where = { appData: path.join(dir, "appdata"), documents: path.join(dir, "docs"), env: {} };
  assert.equal(bifrost.folder(where), path.join(dir, "docs", "Bifrost"));
  fs.mkdirSync(path.join(dir, "appdata", "Bifrost"), { recursive: true });
  fs.writeFileSync(path.join(dir, "appdata", "Bifrost", "config.json"), JSON.stringify({ projectsFolder: path.join(dir, "music") }));
  assert.equal(bifrost.folder(where), path.join(dir, "music"));
  fs.writeFileSync(path.join(dir, "appdata", "Bifrost", "config.json"), "not json");
  assert.equal(bifrost.folder(where), path.join(dir, "docs", "Bifrost"), "a config it cannot read is as none");
  assert.equal(bifrost.folder({ ...where, env: { POCKET_BIFROST_PROJECTS: "/x" } }), "/x");
});

test("a sketch goes in under a name of its own, never over another", () => {
  const dir = room();
  const a = bifrost.put(dir, "Night: drive", new Uint8Array([1, 2]));
  const b = bifrost.put(dir, "Night: drive", new Uint8Array([3]));
  assert.equal(path.basename(a.file), "Night drive.lf");
  assert.equal(path.basename(b.file), "Night drive 2.lf");
  assert.deepEqual([...fs.readFileSync(a.file)], [1, 2]);
  assert.deepEqual(fs.readdirSync(dir).sort(), ["Night drive 2.lf", "Night drive.lf"], "nothing half written is left");
  fs.writeFileSync(path.join(dir, "file"), "");
  assert.ok(bifrost.put(path.join(dir, "file", "inside"), "x", new Uint8Array()).error, "a folder that cannot be says why");
});

test("Bifrost is found where its installers leave it, the newest AppImage first", () => {
  const home = room();
  assert.equal(bifrost.find({ env: {}, platform: "linux", home }), null);
  fs.mkdirSync(path.join(home, "Applications"));
  for (const v of ["0.9.0", "1.0.0"]) fs.writeFileSync(path.join(home, "Applications", `Bifrost-${v}-x86_64.AppImage`), "");
  fs.writeFileSync(path.join(home, "Applications", "Bifrost-Pocket-1.0.0-x86_64.AppImage"), "");
  assert.equal(bifrost.find({ env: {}, platform: "linux", home }), path.join(home, "Applications", "Bifrost-1.0.0-x86_64.AppImage"));
  assert.equal(bifrost.find({ env: { POCKET_BIFROST_APP: "" }, platform: "linux", home }), null, "an empty setting says it is not here");
  const win = path.join(home, "local", "Programs", "Bifrost");
  fs.mkdirSync(win, { recursive: true });
  fs.writeFileSync(path.join(win, "Bifrost.exe"), "");
  assert.equal(bifrost.find({ env: { LOCALAPPDATA: path.join(home, "local") }, platform: "win32", home }), path.join(win, "Bifrost.exe"));
});
