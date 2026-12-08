// What every test of the real window shares: a room of its own (the app's
// data and the projects folder), the system's dialogs answered by the test,
// the page driven from the inside, and the ok / FAIL lines the runner reads.
// Files whose names start with "_" are not tests (scripts/desktop-tests.mjs).
const { app, BrowserWindow, Menu, dialog } = require("electron");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

function room(name) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `pocket-${name}-`));
  process.env.POCKET_USER_DATA = path.join(dir, "data");
  process.env.POCKET_PROJECTS = path.join(dir, "projects");
  process.env.POCKET_UPDATE_URL ??= "http://127.0.0.1:9/none";
  // never the real Bifrost: its projects folder in the room, and none installed unless a test says so
  process.env.POCKET_BIFROST_PROJECTS = path.join(dir, "bifrost");
  process.env.POCKET_BIFROST_APP ??= "";
  return dir;
}

const results = [];
const ok = (name, pass, extra = "") => {
  results.push(!!pass);
  console.log(`${pass ? "ok  " : "FAIL"} ${name}${extra ? ` · ${extra}` : ""}`);
};
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
function finish(dir) {
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
  const failed = results.filter((pass) => !pass).length;
  console.log(failed ? `${failed} failed` : `all ${results.length} passed`);
  app.exit(failed ? 1 : 0);
}

// The dialogs, answered from lists the test fills: save paths, and the close question's answers (0 save, 1 don't save, 2 cancel).
const answers = { save: [], ask: [], asked: 0, saveAsked: 0 };
dialog.showSaveDialog = async () => {
  answers.saveAsked++;
  const filePath = answers.save.shift();
  return filePath ? { canceled: false, filePath } : { canceled: true };
};
dialog.showMessageBox = async (_win, options) => {
  if (!options?.buttons?.includes("Don't save")) return { response: 0 };
  answers.asked++;
  return { response: answers.ask.shift() ?? 2 };
};

async function window() {
  let win;
  for (let i = 0; i < 200 && !(win = BrowserWindow.getAllWindows()[0]); i++) await wait(50);
  return win;
}
function driver(win) {
  const page = (code) => win.webContents.executeJavaScript(`(async () => { ${code} })()`);
  const until = async (code, ms = 8000) => {
    for (let waited = 0; waited < ms; waited += 100) {
      if (await page(code).catch(() => false)) return true;
      await wait(100);
    }
    return false;
  };
  const ready = () => until(`return !!window.pocket && !!document.querySelector('[data-pocket="status"]') && !!window.pocket.project()`, 20000);
  const titled = async (test, ms = 6000) => {
    for (let waited = 0; waited < ms; waited += 100) {
      if (!win.isDestroyed() && test(win.getTitle())) return true;
      await wait(100);
    }
    return false;
  };
  return { page, until, ready, titled };
}

// A File menu item, pressed as a person would.
function menu(label) {
  const file = Menu.getApplicationMenu().items.find((i) => i.label === "File");
  const item = file.submenu.items.find((i) => i.label === label);
  if (!item) throw new Error(`no ${label} in the File menu`);
  item.click();
}

// The tempo a project file holds.
function bpmOf(file) {
  const { zipEntry } = require("../projects.cjs");
  const json = zipEntry(fs.readFileSync(file), "project.json");
  return json ? JSON.parse(json.toString("utf8")).bpm : null;
}

module.exports = { room, ok, wait, finish, answers, window, driver, menu, bpmOf };
