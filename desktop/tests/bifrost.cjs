// Send to Bifrost (plans/adr/0009), tried in the real window: the sketch is
// written into Bifrost's projects folder as a .lf Bifrost reads, under a name
// of its own, Bifrost is started with it, and the project here stays as it was
// (bound to its own file, its unsaved mark kept).
const { app } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const { room, ok, finish, answers, window, driver, menu, bpmOf, wait } = require("./_drive.cjs");

const dir = room("bifrost");
// a stand-in for Bifrost that writes down what it was started with
const heard = path.join(dir, "bifrost-heard.txt");
const fake = path.join(dir, "fake-bifrost.sh");
fs.writeFileSync(fake, `#!/bin/sh\necho "$1" >> "${heard}"\n`, { mode: 0o755 });
process.env.POCKET_BIFROST_APP = fake;
const into = process.env.POCKET_BIFROST_PROJECTS;
app.setName("Bifrost Pocket");
require("../main.cjs");

app.whenReady().then(async () => {
  try {
    const win = await window();
    const { page, ready, titled } = driver(win);
    ok("the page starts in the window", await ready());
    await page(`await window.pocket.run("set_bpm", { bpm: 97 }); return true`);
    const mine = path.join(process.env.POCKET_PROJECTS, "Sketch.lf");
    answers.save.push(mine);
    menu("Save");
    await titled((t) => t.startsWith("Sketch") && !t.includes("•"));
    await page(`await window.pocket.run("set_bpm", { bpm: 98 }); return true`);
    await titled((t) => t.includes("•"));

    menu("Send to Bifrost");
    const sent = path.join(into, "Sketch.lf");
    for (let i = 0; i < 50 && !fs.existsSync(heard); i++) await wait(100);
    ok("the sketch is written into Bifrost's projects folder, as it is now", fs.existsSync(sent) && bpmOf(sent) === 98, fs.existsSync(into) ? fs.readdirSync(into).join() : "no folder");
    ok("Bifrost is started with it", fs.existsSync(heard) && fs.readFileSync(heard, "utf8").trim() === sent);
    ok("the project here stays bound to its own file, unsaved", win.getTitle().startsWith("Sketch •") && bpmOf(mine) === 97, win.getTitle());
    const said = await page(`return document.body.textContent.includes("sent to bifrost")`);
    ok("the page says where it went", said);

    menu("Send to Bifrost");
    for (let i = 0; i < 50 && !fs.existsSync(path.join(into, "Sketch 2.lf")); i++) await wait(100);
    ok("sent again, it goes in beside the first, never over it", fs.existsSync(path.join(into, "Sketch 2.lf")) && bpmOf(sent) === 98);
  } catch (error) {
    ok("the run", false, String(error?.stack ?? error));
  }
  finish(dir);
});
