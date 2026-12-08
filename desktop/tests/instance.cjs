// Files from the system (ticket 25): `pocket some.lf` opens it in the window,
// and a second start with another file hands that file to the first window
// and ends, so there is one window.
const { app } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const { room, ok, finish } = require("./_drive.cjs");
const { start } = require("./_spawn.cjs");

const dir = room("instance");
const demo = path.join(__dirname, "..", "app", "demos", "shadow-walk.lf");
const alpha = path.join(dir, "a", "Alpha.lf");
const beta = path.join(dir, "b", "Beta.lf");
for (const file of [alpha, beta]) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.copyFileSync(demo, file);
}

app.whenReady().then(async () => {
  let first = null;
  try {
    first = start({}, [alpha]);
    ok("a file on the command line opens in the window", !!(await first.heard((l) => l === "TITLE Alpha — Bifrost Pocket")), first.title());
    const second = start({}, [beta]);
    const code = await Promise.race([second.exited, new Promise((done) => setTimeout(() => done("still running"), 20000))]);
    ok("a second start ends at once", code === 0, String(code));
    ok("…and its file opens in the first window", !!(await first.heard((l) => l === "TITLE Beta — Bifrost Pocket")), first.title());
    const recent = JSON.parse(fs.readFileSync(path.join(process.env.POCKET_USER_DATA, "projects.json"), "utf8")).recent ?? [];
    ok("both are recent files, the last opened first", recent[0] === beta && recent[1] === alpha, recent.join());
  } catch (error) {
    ok("the run", false, String(error?.stack ?? error));
  }
  await first?.kill();
  finish(dir);
});
