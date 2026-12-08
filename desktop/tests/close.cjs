// Closing with unsaved changes (ticket 25): the window asks, and each of the
// three answers does what it says. Cancel: the window stays, unsaved. Save:
// the file holds the changes, then the window goes. Don't save: the file is as
// it was, the window goes. Either way no recovery copy is left behind.
const { app } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const { room, ok, finish, answers, window, driver, menu, bpmOf, wait } = require("./_drive.cjs");

const dir = room("close");
const projects = process.env.POCKET_PROJECTS;
app.setName("Bifrost Pocket");
const shell = require("../main.cjs");
// the last window closing would end the app: here the test decides when
let quitting = false;
app.on("before-quit", (e) => !quitting && e.preventDefault());
const closed = async (win) => {
  for (let i = 0; i < 80 && !win.isDestroyed(); i++) await wait(100);
  return win.isDestroyed();
};
const noRecovery = () => !fs.existsSync(path.join(projects, ".Song.lf.recovery")) && !fs.existsSync(path.join(dir, "data", "recovery"));

app.whenReady().then(async () => {
  try {
    let win = await window();
    let d = driver(win);
    await d.ready();
    const file = path.join(projects, "Song.lf");
    answers.save.push(file);
    menu("Save");
    await d.titled((t) => t.startsWith("Song") && !t.includes("•"));
    const bpm = async (n) => {
      await d.page(`await window.pocket.run("set_bpm", { bpm: ${n} }); return true`);
      await d.titled((t) => t.includes("•"));
      // the recovery copy is written a moment after a change
      for (let i = 0; i < 80 && !fs.existsSync(path.join(projects, ".Song.lf.recovery")); i++) await wait(100);
    };

    await bpm(120);
    ok("a change is kept in a recovery copy beside the file", fs.existsSync(path.join(projects, ".Song.lf.recovery", "project.lf")));
    answers.ask.push(2);
    win.close();
    await wait(800);
    ok("cancel: the window stays, still unsaved", !win.isDestroyed() && win.getTitle().startsWith("Song •") && answers.asked === 1, win.isDestroyed() ? "closed" : win.getTitle());

    answers.ask.push(0);
    win.close();
    ok("save: the file holds the change and the window goes", (await closed(win)) && bpmOf(file) === 120 && noRecovery(), String(bpmOf(file)));

    // The window again: the file open last time, clean.
    shell.open();
    win = await window();
    d = driver(win);
    await d.ready();
    ok("the next window opens the file open last time", await d.titled((t) => t.startsWith("Song — ")), win.getTitle());
    await bpm(99);
    answers.ask.push(1);
    win.close();
    ok("don't save: the file is as it was, the window goes, no recovery copy", (await closed(win)) && bpmOf(file) === 120 && noRecovery(), String(bpmOf(file)));

    // A window with nothing changed closes without asking.
    shell.open();
    win = await window();
    d = driver(win);
    await d.ready();
    const before = answers.asked;
    win.close();
    ok("a window with nothing unsaved closes without asking", (await closed(win)) && answers.asked === before && noRecovery());
  } catch (error) {
    ok("the run", false, String(error?.stack ?? error));
  }
  quitting = true;
  finish(dir);
});
