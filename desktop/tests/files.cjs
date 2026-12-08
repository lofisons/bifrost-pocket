// Saving on a desktop (ticket 25, ADR 0002), tried in the real window: the
// title's dot comes with a change and goes on save; Save with no file asks
// where, then writes that file; Save As binds to another; Save a copy writes
// one without binding; a new project with changes asks before it replaces
// them; the library lists what was saved.
const { app } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const { room, ok, finish, answers, window, driver, menu, bpmOf, wait } = require("./_drive.cjs");

const dir = room("files");
const projects = process.env.POCKET_PROJECTS;
app.setName("Bifrost Pocket");
require("../main.cjs");

app.whenReady().then(async () => {
  try {
    const win = await window();
    const { page, ready, titled, until } = driver(win);
    ok("the page starts in the window", await ready());
    const bpm = (n) => page(`await window.pocket.run("set_bpm", { bpm: ${n} }); return true`);

    ok("a project just started has no dot on its title", await titled((t) => t.endsWith("— Bifrost Pocket") && !t.includes("•")), win.getTitle());
    await bpm(133);
    ok("a change puts the dot on the title", await titled((t) => t.includes("•")), win.getTitle());

    // Save with no file yet: the system's dialog is asked where.
    const first = path.join(projects, "First.lf");
    answers.save.push(first);
    menu("Save");
    ok("Save with no file asks where, writes it and the dot goes", (await titled((t) => t.startsWith("First") && !t.includes("•"))) && fs.existsSync(first) && bpmOf(first) === 133 && answers.saveAsked === 1, `${win.getTitle()} · ${answers.saveAsked}`);
    ok("a save leaves no recovery copy", await until(`return true`) && !fs.existsSync(path.join(projects, ".First.lf.recovery")) && !fs.existsSync(path.join(dir, "data", "recovery")));

    // Save again: the same file, without asking.
    await bpm(140);
    await titled((t) => t.includes("•"));
    menu("Save");
    ok("Save writes the file the project is bound to, without asking", (await titled((t) => !t.includes("•"))) && bpmOf(first) === 140 && answers.saveAsked === 1, `${bpmOf(first)} · ${answers.saveAsked}`);

    // Save As binds to the new file.
    const second = path.join(projects, "Second.lf");
    await bpm(141);
    answers.save.push(second);
    menu("Save as…");
    ok("Save As writes another file and binds to it", (await titled((t) => t.startsWith("Second") && !t.includes("•"))) && bpmOf(second) === 141 && bpmOf(first) === 140, win.getTitle());

    // Save a copy writes one without binding, and the dot stays.
    await bpm(142);
    await titled((t) => t.includes("•"));
    const copy = path.join(projects, "Copy.lf");
    answers.save.push(copy);
    menu("Save a copy…");
    for (let i = 0; i < 50 && !fs.existsSync(copy); i++) await wait(100);
    await wait(300);
    ok("Save a copy writes one and the project stays bound, unsaved", fs.existsSync(copy) && bpmOf(copy) === 142 && bpmOf(second) === 141 && win.getTitle().startsWith("Second •"), win.getTitle());

    // A dialog cancelled changes nothing.
    menu("Save as…");
    await wait(600);
    ok("a cancelled Save As changes nothing", win.getTitle().startsWith("Second •") && bpmOf(second) === 141);

    // A new project with changes asks first; cancel stays.
    answers.ask.push(2);
    menu("New project");
    await wait(800);
    ok("a new project asks before it replaces unsaved changes; cancel stays", answers.asked === 1 && win.getTitle().startsWith("Second •") && (await page(`return window.pocket.project().bpm`)) === 142);
    // save: written, then the new project
    answers.ask.push(0);
    menu("New project");
    ok("…save writes them, then the new project comes", (await titled((t) => !t.startsWith("Second") && !t.includes("•"))) && bpmOf(second) === 142 && answers.asked === 2, win.getTitle());

    // The library lists the files saved in it.
    const listed = await page(`return (await window.pocketDesktop.projects.list()).map((p) => p.name).sort().join()`);
    ok("the library lists the projects saved in its folder", listed === "Copy,First,Second", listed);
    await page(`[...document.querySelectorAll('[data-pocket="face"]')].find((f) => f.textContent.trim() === "set").click(); return true`);
    await until(`return document.querySelectorAll('[data-pocket="set-row"]').length === 3`, 4000);
    const shown = await page(`return [...document.querySelectorAll('[data-pocket="set-name"]')].map((n) => n.textContent).sort().join()`);
    ok("the set face has a row for each", shown === "copy,first,second", shown);

    // The page may not knock with another page's name: a handler checks its sender.
    const { ipcMain } = require("electron");
    let refused = false;
    try {
      await ipcMain._invokeHandlers.get("pocket:projects-list")({ sender: {}, senderFrame: { url: "https://example.com/" } });
    } catch {
      refused = true;
    }
    ok("a door refuses a sender that is not the app's page", refused);
  } catch (error) {
    ok("the run", false, String(error?.stack ?? error));
  }
  finish(dir);
});
