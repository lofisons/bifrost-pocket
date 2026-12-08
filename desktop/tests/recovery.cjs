// A crash with unsaved changes (ticket 25): the app killed outright, and
// started again, offers them back, unsaved, on the file they belong to; let go
// of, they are gone, and a clean close leaves no recovery folder.
const { app } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const { room, ok, finish, wait } = require("./_drive.cjs");
const { start } = require("./_spawn.cjs");

const dir = room("recovery");
const projects = process.env.MJOLNIR_PROJECTS;
const data = process.env.MJOLNIR_USER_DATA;
const appeared = async (file, ms = 15000) => {
  for (let waited = 0; waited < ms; waited += 100) {
    if (fs.existsSync(file)) return true;
    await wait(100);
  }
  return false;
};

app.whenReady().then(async () => {
  try {
    // A project with no file yet: changed, then killed.
    const first = start({ CHILD_DO: `await window.mjolnir.run("set_bpm", { bpm: 151 }); return true` });
    await first.result();
    const loose = path.join(data, "recovery", "project.lf");
    ok("a change to a project with no file is kept in the app's data", await appeared(loose));
    await first.kill();

    const second = start({
      CHILD_DO: `return { bpm: window.mjolnir.project().bpm, said: document.querySelector('[data-mjolnir="status-sentence"]').textContent }`,
      CHILD_ANSWER: "1",
      CHILD_CLOSE: "1",
    });
    const back = await second.result();
    const marked = await second.heard((l) => l.startsWith("TITLE ") && l.includes("•"), 5000);
    ok("started again, the changes are back, unsaved, and the status line says so", back?.bpm === 151 && !!marked && /not saved last time/.test(back?.said ?? ""), `${JSON.stringify(back)} · ${marked}`);
    await second.exited;
    ok("don't save on closing: the recovery copy goes", !fs.existsSync(path.join(data, "recovery")));

    // A project bound to a file: the recovery copy is beside it.
    const song = path.join(projects, "Song.lf");
    fs.mkdirSync(projects, { recursive: true });
    fs.copyFileSync(path.join(__dirname, "..", "app", "demos", "shadow-walk.lf"), song);
    const third = start({ CHILD_WAIT: "Song — ", CHILD_DO: `await window.mjolnir.run("set_bpm", { bpm: 97 }); return true` }, [song]);
    await third.result();
    const beside = path.join(projects, ".Song.lf.recovery", "project.lf");
    ok("a change to a project with a file is kept beside the file", await appeared(beside), third.title());
    await third.kill();

    const fourth = start({ CHILD_DO: `return window.mjolnir.project().bpm`, CHILD_ANSWER: "1", CHILD_CLOSE: "1" });
    const bpm = await fourth.result();
    const titled = await fourth.heard((l) => l.startsWith("TITLE Song •"), 5000);
    await fourth.exited;
    ok("started again, it is that file's project with the changes, unsaved", bpm === 97 && !!titled, `${bpm} · ${fourth.title()}`);
    ok("don't save: the recovery copy beside the file goes", !fs.existsSync(path.join(projects, ".Song.lf.recovery")) && !fs.existsSync(path.join(data, "recovery")));

    const fifth = start({ CHILD_DO: `return window.mjolnir.project().bpm`, CHILD_CLOSE: "1" });
    const clean = await fifth.result();
    const plain = await fifth.heard((l) => l === "TITLE Song — Mjolnir", 5000);
    await fifth.exited;
    ok("then the file as it was saved opens, and a clean close leaves no recovery folder", clean === 84 && !!plain && !fs.existsSync(path.join(projects, ".Song.lf.recovery")) && !fs.existsSync(path.join(data, "recovery")), `${clean} · ${fifth.title()}`);
  } catch (error) {
    ok("the run", false, String(error?.stack ?? error));
  }
  finish(dir);
});
