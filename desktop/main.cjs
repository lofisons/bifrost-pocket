// Bifrost Pocket on a desktop: a window around the same app that runs in a browser.
// The engine is the same WebAssembly module, in the same Chromium, so what is
// heard here is what is heard everywhere else. What the shell adds is a file
// (ADR 0002): the project is bound to the `.lf` it was opened from or saved
// to, Save writes it, the title marks unsaved changes, closing asks, and a
// recovery copy beside the file covers a crash.
const { app, BrowserWindow, Menu, protocol, net, shell, session, dialog, ipcMain } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const { pathToFileURL } = require("node:url");
const projects = require("./projects.cjs");
const updates = require("./updates.cjs");
const bifrost = require("./bifrost.cjs");

const ROOT = path.join(__dirname, "app");
const ORIGIN = "app://mjolnir/";
// its own scheme, treated like https: storage, workers and audio worklets all work
protocol.registerSchemesAsPrivileged([
  { scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true } },
]);
// sound may start without waiting for a click
app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");
// a test (or a second copy) keeps its data and its library apart
// Bifrost Pocket was Mjolnir until 1.0.0: where Mjolnir kept its settings and
// its projects is used as it is, so a person who had it loses nothing.
if (process.env.POCKET_USER_DATA) app.setPath("userData", process.env.POCKET_USER_DATA);
else {
  const before = path.join(app.getPath("appData"), "Mjolnir");
  if (!fs.existsSync(app.getPath("userData")) && fs.existsSync(before)) app.setPath("userData", before);
}
// The projects folder: Documents/Bifrost Pocket, or Mjolnir's if that is the one there is.
const projectsFolder = () => {
  const now = path.join(app.getPath("documents"), "Bifrost Pocket");
  const before = path.join(app.getPath("documents"), "Mjolnir");
  return !fs.existsSync(now) && fs.existsSync(before) ? before : now;
};

let win = null;
/** Files handed over by the system (double click, "open with", the command line), waiting for the page. */
const waiting = [];
let ready = false;
/** The window's project: its name, its file and whether it has unsaved changes. */
const state = { name: "", file: null, dirty: false, leaving: false, update: null };
let store = null;

const isProjectFile = (p) => /\.(lf|mjolnir|yggdrasil)$/i.test(p || "");

function hand(file) {
  if (!file) return;
  const full = path.resolve(file);
  if (!win || !ready) return void waiting.push(full);
  let bytes;
  try {
    bytes = fs.readFileSync(full);
  } catch {
    return;
  }
  if (/\.lf$/i.test(full)) store.remember(full);
  win.webContents.send("pocket:open", { file: full, bytes });
  Menu.setApplicationMenu(menu());
}

const tell = (what) => win && win.webContents.send("pocket:menu", what);

function title() {
  if (!win) return;
  const name = state.name || "Untitled";
  win.setTitle(`${name}${state.dirty ? " •" : ""} — Bifrost Pocket`);
  if (process.platform === "darwin") {
    win.setDocumentEdited(state.dirty);
    win.setRepresentedFilename(state.file || "");
  }
}

/** Save, don't save or cancel: asked before unsaved changes would be lost. */
async function ask(name) {
  const { response } = await dialog.showMessageBox(win, {
    type: "question",
    buttons: ["Save", "Don't save", "Cancel"],
    defaultId: 0,
    cancelId: 2,
    noLink: true,
    message: `Save the changes to “${name || "Untitled"}”?`,
    detail: "What is not saved is lost.",
  });
  return ["save", "discard", "cancel"][response] ?? "cancel";
}

async function lookForUpdates(said) {
  const found = await updates.latest(app.getVersion());
  if (found?.newer) {
    state.update = { version: found.version, url: found.url };
    win?.webContents.send("pocket:update", state.update);
  } else if (said) {
    await dialog.showMessageBox(win, { type: "info", message: found ? `Bifrost Pocket ${app.getVersion()} is the latest.` : "Could not reach the releases page.", buttons: ["OK"] });
  }
}

function menu() {
  const mac = process.platform === "darwin";
  const recent = store ? store.recent() : [];
  return Menu.buildFromTemplate([
    ...(mac ? [{ role: "appMenu" }] : []),
    {
      label: "File",
      submenu: [
        { label: "New project", accelerator: "CmdOrCtrl+N", click: () => tell("new") },
        { label: "Open…", accelerator: "CmdOrCtrl+O", click: () => tell("open") },
        {
          label: "Open recent",
          enabled: recent.length > 0,
          submenu: recent.length ? recent.map((file) => ({ label: path.basename(file), click: () => hand(file) })) : [{ label: "Nothing yet", enabled: false }],
        },
        { type: "separator" },
        { label: "Save", accelerator: "CmdOrCtrl+S", click: () => tell("save") },
        { label: "Save as…", accelerator: "CmdOrCtrl+Shift+S", click: () => tell("save-as") },
        { label: "Save a copy…", click: () => tell("save-copy") },
        { type: "separator" },
        { label: "Export…", accelerator: "CmdOrCtrl+E", click: () => tell("export") },
        { label: "Send to Bifrost", accelerator: "CmdOrCtrl+Shift+B", click: () => tell("send-to-bifrost") },
        { label: "Show the projects folder", click: () => shell.openPath(store.folder()) },
        { type: "separator" },
        mac ? { role: "close" } : { role: "quit" },
      ],
    },
    {
      label: "Edit",
      submenu: [
        { label: "Undo", accelerator: "CmdOrCtrl+Z", click: () => tell("undo") },
        { label: "Redo", accelerator: "CmdOrCtrl+Shift+Z", click: () => tell("redo") },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
      ],
    },
    { label: "View", submenu: [{ role: "togglefullscreen" }, { role: "resetZoom" }, { role: "zoomIn" }, { role: "zoomOut" }] },
    { role: "windowMenu" },
    {
      label: "Help",
      submenu: [
        { label: "How to play", accelerator: "F1", click: () => tell("help") },
        { label: "Look for a newer version", click: () => lookForUpdates(true) },
        { label: "Bifrost Pocket on GitHub", click: () => shell.openExternal("https://github.com/lofisons/bifrost-pocket") },
      ],
    },
  ]);
}

/** Only this app's own page may knock: every handler checks who asks. */
const fromPage = (event) => !!win && event.sender === win.webContents && String(event.senderFrame?.url || "").startsWith(ORIGIN);
function handle(channel, work) {
  ipcMain.handle(channel, (event, ...args) => {
    if (!fromPage(event)) throw new Error("not this app's page");
    return work(...args);
  });
}

function doors() {
  handle("pocket:projects-list", () => store.list());
  handle("pocket:projects-read", (file) => {
    const bytes = store.read(String(file));
    Menu.setApplicationMenu(menu());
    return bytes;
  });
  handle("pocket:projects-open", async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog(win, {
      title: "Open a project",
      defaultPath: store.folder(),
      properties: ["openFile"],
      filters: [{ name: "Projects", extensions: ["lf", "mjolnir"] }],
    });
    if (canceled || !filePaths[0]) return null;
    const file = filePaths[0];
    const bytes = fs.readFileSync(file);
    if (/\.lf$/i.test(file)) store.remember(file);
    Menu.setApplicationMenu(menu());
    return { file, bytes };
  });
  handle("pocket:projects-save", async (file, bytes, name, how) => {
    let target = typeof file === "string" && file && !how ? file : null;
    if (!target) {
      const { canceled, filePath } = await dialog.showSaveDialog(win, {
        title: how === "copy" ? "Save a copy" : "Save the project",
        defaultPath: how === "copy" || !file ? store.freeName(how === "copy" ? `${name} copy` : name) : file,
        filters: [{ name: "Project", extensions: ["lf"] }],
      });
      if (canceled || !filePath) return null;
      target = filePath;
    }
    const done = store.save(target, bytes);
    if (done.file && how !== "copy") store.discard();
    Menu.setApplicationMenu(menu());
    return done;
  });
  handle("pocket:projects-add", (name, bytes) => store.add(String(name), bytes));
  handle("pocket:projects-trash", async (file) => {
    await shell.trashItem(String(file));
    return true;
  });
  handle("pocket:projects-reveal", (file) => (file ? shell.showItemInFolder(String(file)) : shell.openPath(store.folder())));
  handle("pocket:projects-recover", (file, bytes) => store.recover(file || null, bytes));
  handle("pocket:projects-discard", () => store.discard());
  handle("pocket:projects-recovered", () => store.recovered());
  // The sketch handed to Bifrost: into its projects folder, then opened in it if it is here.
  handle("pocket:bifrost-send", (bytes, name) => {
    const into = bifrost.folder({ appData: app.getPath("appData"), documents: app.getPath("documents") });
    const done = bifrost.put(into, String(name || "Sketch"), bytes);
    if (!done.file) return done;
    const found = bifrost.find();
    if (found) bifrost.launch(found, done.file);
    else shell.showItemInFolder(done.file);
    return { file: done.file, opened: Boolean(found) };
  });
  handle("pocket:ask", (name) => ask(name));
  handle("pocket:leave", () => {
    state.leaving = true;
    store.discard();
    win?.close();
  });
  handle("pocket:update-latest", () => state.update);
  ipcMain.on("pocket:dirty", (event, on, name, file) => {
    if (!fromPage(event)) return;
    Object.assign(state, { dirty: Boolean(on), name: String(name || ""), file: file || null });
    title();
  });
  // the window's own ground follows the page's colour scheme (seen while it resizes)
  ipcMain.on("pocket:paint", (event, colour) => {
    if (!fromPage(event) || !/^#[0-9a-f]{6}$/i.test(String(colour))) return;
    win.setBackgroundColor(String(colour));
  });
  ipcMain.on("pocket:ready", (event) => {
    if (!fromPage(event)) return;
    ready = true;
    for (const file of waiting.splice(0)) hand(file);
  });
}

function open() {
  ready = false;
  win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 380,
    minHeight: 620,
    backgroundColor: "#0b0b0a",
    title: "Bifrost Pocket",
    icon: path.join(__dirname, "build", "icon.png"),
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      preload: path.join(__dirname, "preload.cjs"),
    },
  });
  win.loadURL(`${ORIGIN}index.html`);
  // the title is the shell's: the project's name and its unsaved mark
  win.on("page-title-updated", (e) => e.preventDefault());
  title();
  // the page never leaves the app; links go to the system's browser
  win.webContents.on("will-navigate", (e, url) => {
    if (!url.startsWith(ORIGIN)) {
      e.preventDefault();
      if (/^https:/.test(url)) shell.openExternal(url);
    }
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:/.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("did-start-loading", () => (ready = false));
  // closing with unsaved changes asks; a clean close leaves no recovery copy
  win.on("close", async (e) => {
    if (state.leaving) return;
    if (!state.dirty) {
      store.discard();
      return;
    }
    e.preventDefault();
    const answer = await ask(state.name);
    if (answer === "save") tell("save-and-close");
    else if (answer === "discard") {
      state.leaving = true;
      store.discard();
      win.close();
    }
  });
  win.on("closed", () => {
    win = null;
    state.leaving = false;
    state.dirty = false;
  });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", (_e, argv) => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
    hand(argv.slice(1).find(isProjectFile));
  });
  // macOS hands files over as an event, not as arguments
  app.on("open-file", (e, file) => {
    e.preventDefault();
    hand(file);
  });
  app.whenReady().then(() => {
    store = projects.open({
      configFile: path.join(app.getPath("userData"), "projects.json"),
      defaultFolder: process.env.POCKET_PROJECTS || projectsFolder(),
      dataFolder: app.getPath("userData"),
    });
    protocol.handle("app", (request) => {
      const { pathname } = new URL(request.url);
      const file = path.normalize(path.join(ROOT, decodeURIComponent(pathname)));
      // nothing outside the app's own folder
      if (!file.startsWith(ROOT)) return new Response("no", { status: 403 });
      return net.fetch(pathToFileURL(file).toString());
    });
    // the microphone (to sample and tune) and MIDI controllers; nothing else
    const allowed = ["media", "midi", "midiSysex", "fullscreen"];
    session.defaultSession.setPermissionRequestHandler((wc, permission, allow) => allow(wc === win?.webContents && allowed.includes(permission)));
    session.defaultSession.setPermissionCheckHandler((wc, permission) => wc === win?.webContents && allowed.includes(permission));
    doors();
    Menu.setApplicationMenu(menu());
    const first = process.argv.slice(1).find(isProjectFile);
    if (first) waiting.push(path.resolve(first));
    open();
    win.webContents.once("did-finish-load", () => setTimeout(() => lookForUpdates(false), Number(process.env.POCKET_UPDATE_DELAY ?? 3000)));
    app.on("activate", () => BrowserWindow.getAllWindows().length === 0 && open());
  });
  app.on("window-all-closed", () => process.platform !== "darwin" && app.quit());
}

// for the tests that drive the real window: the state, the store, and a window opened again
module.exports = { state, store: () => store, open, window: () => win };
