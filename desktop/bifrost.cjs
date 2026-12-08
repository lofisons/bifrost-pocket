// Bifrost Pocket feeds Bifrost (plans/adr/0009): a sketch is handed to the
// workstation as the project file both apps read and write (`.lf`), put in
// Bifrost's projects folder, where Bifrost's Home lists it, and opened in
// Bifrost when Bifrost is found on this computer.
//
// Where Bifrost keeps its projects is its own setting: `projectsFolder` in
// its `config.json` (Bifrost's desktop/projects.cjs), else Documents/Bifrost.
// Nothing here writes Bifrost's settings; it only reads them.
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { safe, whyNot } = require("./projects.cjs");

/** Bifrost's projects folder on this computer. */
function folder({ appData, documents, env = process.env }) {
  if (env.POCKET_BIFROST_PROJECTS) return env.POCKET_BIFROST_PROJECTS;
  try {
    const data = env.POCKET_BIFROST_DATA || path.join(appData, "Bifrost");
    const config = JSON.parse(fs.readFileSync(path.join(data, "config.json"), "utf8"));
    if (typeof config.projectsFolder === "string" && config.projectsFolder) return config.projectsFolder;
  } catch {
    /* Bifrost has not chosen one, or is not here: its default */
  }
  return path.join(documents, "Bifrost");
}

/** The project written into `into` under a name of its own (never over another): { file } or { error }. */
function put(into, name, bytes) {
  try {
    fs.mkdirSync(into, { recursive: true });
    const base = safe(name);
    let file;
    for (let n = 1; ; n++) {
      file = path.join(into, `${n === 1 ? base : `${base} ${n}`}.lf`);
      if (!fs.existsSync(file)) break;
    }
    const part = `${file}.saving`;
    fs.writeFileSync(part, Buffer.from(bytes));
    fs.renameSync(part, file);
    return { file };
  } catch (error) {
    return { error: whyNot(error) };
  }
}

/** Where Bifrost is installed, or null: what its installers leave, the first one there. */
function find({ env = process.env, platform = process.platform, home = require("node:os").homedir() } = {}) {
  if (env.POCKET_BIFROST_APP !== undefined) return env.POCKET_BIFROST_APP && fs.existsSync(env.POCKET_BIFROST_APP) ? env.POCKET_BIFROST_APP : null;
  const appImages = (dir) => {
    try {
      return fs
        .readdirSync(dir)
        .filter((f) => /^Bifrost-[\d.]+-.*\.AppImage$/.test(f))
        .sort()
        .reverse()
        .map((f) => path.join(dir, f));
    } catch {
      return [];
    }
  };
  const places =
    platform === "darwin"
      ? ["/Applications/Bifrost.app", path.join(home, "Applications", "Bifrost.app")]
      : platform === "win32"
        ? [path.join(env.LOCALAPPDATA || "", "Programs", "Bifrost", "Bifrost.exe"), path.join(env.PROGRAMFILES || "C:\\Program Files", "Bifrost", "Bifrost.exe")]
        : [...appImages(path.join(home, "Applications")), ...appImages(path.join(home, "Downloads")), ...appImages(path.join(home, ".local", "bin")), "/opt/Bifrost/bifrost"];
  return places.find((p) => p && fs.existsSync(p)) || null;
}

/** Bifrost started with the file (or, already running, handed it: it keeps one window). */
function launch(app, file, platform = process.platform) {
  const [cmd, args] = platform === "darwin" && app.endsWith(".app") ? ["open", ["-a", app, file]] : [app, [file]];
  const child = spawn(cmd, args, { detached: true, stdio: "ignore" });
  child.on("error", () => {});
  child.unref();
}

module.exports = { folder, put, find, launch };
