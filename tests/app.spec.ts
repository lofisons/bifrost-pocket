// End to end: the built app, the real engine, a real browser. Each test
// starts with an empty browser, so the first thing on screen is the first
// demo, as it is for a person who opens Bifrost Pocket for the first time.
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

const tab = (page: Page, name: string) => page.locator('[data-pocket="face"]', { hasText: new RegExp(`^${name}$`) }).click();
const sentence = (page: Page) => page.locator('[data-pocket="status-sentence"]');
const hit = async (page: Page, pad: number) => {
  const p = page.locator('[data-pocket="pad"]').nth(pad);
  await p.dispatchEvent("pointerdown", { pointerId: 1 });
  await p.dispatchEvent("pointerup", { pointerId: 1 });
};

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  // the welcome is asked once; these tests start after it (one of them looks at it)
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("keep-welcome")) localStorage.setItem("mjolnir.welcomed", "1");
  });
  await page.goto("/");
  await expect(page.locator('[data-pocket="shell"]')).toBeVisible();
  await expect(page.locator('[data-pocket="loops-track-name"]').first()).toBeVisible();
  (page as Page & { errors: string[] }).errors = errors;
});

test.afterEach(async ({ page }) => {
  expect((page as Page & { errors: string[] }).errors, "errors in the page").toEqual([]);
  // nothing ever scrolls the window sideways
  const [wide, inner] = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  expect(wide).toBeLessThanOrEqual(inner);
});

test("the first visit opens a finished piece", async ({ page }) => {
  await expect(page.locator('[data-pocket="loops-track-name"]')).toHaveText(["drums", "shadow sub", "shadow air", "soft piano", "dark bell"]);
  // the rows in use, and one more to grow into
  await expect(page.locator('[data-pocket="loops-row"]')).toHaveCount(5);
  expect(await page.locator('[data-pocket="loops-cell"][data-filled]').count()).toBeGreaterThan(8);
  await tab(page, "set");
  await expect(page.locator('[data-pocket="set-row"][data-open] [data-pocket="set-name"]')).toHaveText("shadow walk");
});

test("a click plays a loop, another stops it, a double click steps inside", async ({ page }) => {
  const cell = page.locator('[data-pocket="loops-cell"][data-filled]').first();
  await cell.click();
  await expect(sentence(page)).toContainText("playing");
  await expect(page.locator('[data-pocket="loops-cell"][data-live]')).toHaveCount(1);
  // a second click sooner than this would be a double click
  await page.waitForTimeout(450);
  await cell.click();
  await expect(page.locator('[data-pocket="loops-cell"][data-live]')).toHaveCount(0, { timeout: 8000 });
  await expect(page.locator('[data-pocket="loops"]')).toBeVisible();
  await page.waitForTimeout(450);
  await cell.dblclick();
  await expect(page.locator('[data-pocket="track"]')).toBeVisible();
  await page.locator('[data-pocket="track-back"]').click();
  await expect(page.locator('[data-pocket="loops"]')).toBeVisible();
});

test("a letter plays its row and the meters move", async ({ page }) => {
  await page.locator('[data-pocket="loops-row"]').nth(2).click();
  await expect(page.locator('[data-pocket="loops-cell"][data-live]')).toHaveCount(5);
  await expect
    .poll(() => page.locator('[data-pocket="loops-track-meter"]').first().evaluate((e) => getComputedStyle(e).transform), { timeout: 8000 })
    .not.toBe("matrix(0, 0, 0, 1, 0, 0)");
  await page.locator('[data-pocket="transport-play"]').click();
  await expect(sentence(page)).not.toContainText("playing");
});

test("steps write a drum loop; a step shows its level, chance and repeats", async ({ page }) => {
  // row e of the drums is empty: one click steps in
  await page.locator('[data-pocket="loops-cell"]').nth(4 * 5).click();
  await expect(page.locator('[data-pocket="track"]')).toBeVisible();
  await hit(page, 0);
  for (const s of [0, 4, 8, 12]) await page.locator('[data-slot="step"]').nth(s).click();
  await expect(page.locator('[data-slot="step"][aria-pressed="true"]')).toHaveCount(4);
  // writing does not open a step's detail; holding it (or the right button) does, in the header's own line
  await expect(page.locator('[data-pocket="note-detail"]')).toHaveCount(0);
  const pads = (await page.locator('[data-pocket="pads"]').boundingBox())!;
  await page.locator('[data-slot="step"]').nth(4).click({ button: "right" });
  await expect(page.locator('[data-pocket="note-detail"] .lofi-knob-name')).toHaveText(["level", "chance", "repeat"]);
  expect((await page.locator('[data-pocket="pads"]').boundingBox())!.y).toBe(pads.y);
  await page.getByRole("button", { name: "done" }).click();
  await expect(page.locator('[data-slot="step"][aria-pressed="true"]')).toHaveCount(4);
  // undo takes the last step back
  await page.getByRole("button", { name: "undo" }).click();
  await expect(page.locator('[data-slot="step"][aria-pressed="true"]')).toHaveCount(3);
  await page.getByRole("button", { name: "redo" }).click();
  await expect(page.locator('[data-slot="step"][aria-pressed="true"]')).toHaveCount(4);
  // the whole beat is on screen: a lane for each of the kit's main pads, written without changing pad
  await page.locator('[data-pocket="step-lanes"] .lane').nth(1).locator('[data-slot="step"]').nth(4).click();
  await page.locator('[data-pocket="step-lanes"] .lane').nth(3).locator('[data-slot="step"]').nth(2).click();
  await expect(page.locator('[data-slot="step"][aria-pressed="true"]')).toHaveCount(6);
  // two bars: what was there repeats, and the bars can be paged
  await page.getByRole("button", { name: /^bars: 1/ }).click();
  await page.locator('[data-pocket="loop-sheet"] [data-pocket="loop-bars"]', { hasText: /^2$/ }).click();
  await expect(page.getByRole("group", { name: "showing bar" }).getByRole("button")).toHaveCount(2);
  // a ready-made beat is one touch away, and Escape closes the sheet without leaving the track
  await page.getByRole("button", { name: "edit", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(page.locator('[data-pocket="track"]')).toBeVisible();
  await page.getByRole("button", { name: "edit", exact: true }).click();
  await page.getByRole("button", { name: "boom bap" }).click();
  await expect.poll(() => page.locator('[data-slot="step"][aria-pressed="true"]').count()).toBeGreaterThan(6);
});

test("the roll writes notes and chords; keys and pads play", async ({ page }) => {
  // the piano's row e is empty
  await page.locator('[data-pocket="loops-cell"]').nth(4 * 5 + 3).click();
  await expect(page.locator('[data-pocket="roll"] [data-slot="piano-roll-sheet"]')).toBeVisible();
  const roll = (await page.locator('[data-pocket="roll"]').boundingBox())!;
  // the roll is what the screen is for
  expect(roll.height).toBeGreaterThan(page.viewportSize()!.height * 0.4);
  await page.mouse.click(roll.x + 80, roll.y + 30);
  await page.mouse.click(roll.x + roll.width * 0.6, roll.y + 70);
  await expect(page.locator('[data-pocket="roll"] [data-slot="piano-roll-note"]')).toHaveCount(2);
  // chords are chosen from a sheet over the roll; choosing closes it
  await page.getByRole("button", { name: /^chords: off/ }).click();
  await page.getByRole("button", { name: "triad", exact: true }).click();
  await expect(page.locator('[data-pocket="loop-sheet"]')).toHaveCount(0);
  // low enough that the chord above the note is still on the roll (2.0's rows are a finger tall)
  await page.mouse.click(roll.x + roll.width * 0.8, roll.y + 190);
  await expect(page.locator('[data-pocket="roll"] [data-slot="piano-roll-note"]')).toHaveCount(5);
  // an open sheet shields the roll: a touch behind it closes it and writes nothing
  await page.getByRole("button", { name: /^note length/ }).click();
  await page.mouse.click(roll.x + roll.width * 0.3, roll.y + roll.height - 30);
  await expect(page.locator('[data-pocket="loop-sheet"]')).toHaveCount(0);
  await expect(page.locator('[data-pocket="roll"] [data-slot="piano-roll-note"]')).toHaveCount(5);
  // what plays by hand folds in and out
  // (with chords on they are pads; on a wide screen they are already out)
  if (!(await page.locator('[data-pocket="melodic"] [data-pocket="pad"]').count())) await page.getByRole("button", { name: "pads", exact: true }).click();
  await expect(page.locator('[data-pocket="melodic"] [data-pocket="pad"]')).toHaveCount(16);
  await page.getByRole("button", { name: "keys", exact: true }).click();
  await expect(page.locator('[data-pocket="keys"] [data-slot="keys-white"]').first()).toBeVisible();
  await page.getByRole("button", { name: "keys", exact: true }).click();
  await expect(page.locator('[data-pocket="keys"]')).toHaveCount(0);
  // a note picked puts its detail in the bar, where nothing moves, and can be removed
  const before = (await page.locator('[data-pocket="roll"]').boundingBox())!;
  await page.locator('[data-pocket="roll"] [data-slot="piano-roll-note"]').first().click();
  await expect(page.locator('[data-pocket="note-detail"]')).toBeVisible();
  expect((await page.locator('[data-pocket="roll"]').boundingBox())!.height).toBe(before.height);
  await page.locator('[data-pocket="note-detail"]').getByRole("button", { name: "remove" }).click();
  await expect(page.locator('[data-pocket="roll"] [data-slot="piano-roll-note"]')).toHaveCount(4);
});

test("a held press or the right button on a loop offers to delete it", async ({ page, isMobile }) => {
  const sub = page.getByLabel(/^Shadow sub, section C/);
  await expect(sub).toHaveClass(/filled/);
  if (isMobile) {
    const b = (await sub.boundingBox())!;
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: b.x + 20, y: b.y + 20 }] });
    await page.waitForTimeout(650);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } else {
    await sub.click({ button: "right" });
  }
  await expect(page.getByRole("menu")).toBeVisible();
  // asking is not playing
  await expect(page.locator('[data-pocket="loops-cell"][data-live]')).toHaveCount(0);
  // a touch elsewhere puts the menu away and changes nothing
  await page.mouse.click(5, 300);
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(sub).toHaveClass(/filled/);
  await sub.click({ button: "right" });
  await page.getByRole("menuitem", { name: "delete loop" }).click();
  await expect(sub).not.toHaveClass(/filled/);
  // and it comes back with undo
  await page.getByRole("button", { name: "undo" }).click();
  await expect(sub).toHaveClass(/filled/);
  // copy here, paste there
  await sub.click({ button: "right" });
  await page.getByRole("menuitem", { name: "copy", exact: true }).click();
  const empty = page.getByLabel(/^Shadow sub, section E/);
  await empty.click({ button: "right" });
  await page.getByRole("menuitem", { name: "paste" }).click();
  await expect(empty).toHaveClass(/filled/);
});

test("sounds are filed by kind and a macro sound opens every knob", async ({ page, isMobile }) => {
  await page.locator('[data-pocket="loops-track"]').nth(4).click();
  if (isMobile) await page.locator('[data-pocket="pane-sound"]').click();
  await expect(page.locator('[data-pocket="sound-name"]')).toHaveText("dark bell");
  await expect(page.locator('[data-pocket="sound-shelf"]')).toHaveText(["bass", "keys", "pads", "leads", "yours"]);
  await expect(page.locator('[data-pocket="sound-group"]')).toHaveText(["tone", "envelope", "space"]);
  await page.locator('[data-pocket="sound-shelf"]', { hasText: "pads" }).click();
  await page.locator('[data-pocket="sound-choice-item"]', { hasText: "night strings" }).click();
  await expect(page.locator('[data-pocket="sound-name"]')).toHaveText("night strings");
  await page.locator('[data-pocket="sound-shelf"]', { hasText: "keys" }).click();
  await page.locator('[data-pocket="sound-choice-item"]', { hasText: "soft piano" }).click();
  await expect(page.locator('[data-pocket="sound-name"]')).toHaveText("soft piano");
});

test("an audio file becomes a sound of your own", async ({ page, isMobile }) => {
  await page.locator('[data-pocket="loops-track"]').nth(4).click();
  if (isMobile) await page.locator('[data-pocket="pane-sound"]').click();
  await page.locator('[data-pocket="sound-shelf"]', { hasText: "yours" }).click();
  // a second of a decaying 220 Hz tone, as a WAV
  const rate = 22050;
  const wav = Buffer.alloc(44 + rate * 2);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + rate * 2, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(rate * 2, 40);
  for (let i = 0; i < rate; i++) wav.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 220 * i) / rate) * Math.exp(-i / rate) * 20000), 44 + i * 2);
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: "from a file" }).click()]);
  await chooser.setFiles({ name: "tone.wav", mimeType: "audio/wav", buffer: wav });
  await expect(page.locator('[data-pocket="sound-name"]')).toHaveText("tone");
});

test("the mix has a strip per track and a master", async ({ page }) => {
  await tab(page, "mix");
  await expect(page.locator('[data-pocket="mix-strip"]')).toHaveCount(5);
  await expect(page.locator('[data-pocket="mix-master"]')).toHaveCount(1);
  await page.locator('[data-pocket="mix-strip"]').first().getByRole("button", { name: "mute" }).click();
  await expect(page.locator('[data-pocket="mix-strip"]').first().getByRole("button", { name: "mute" })).toHaveAttribute("aria-pressed", "true");
});

test("the punch strip holds effects while a key is down", async ({ page }) => {
  await page.locator('[data-pocket="loops-row"]').nth(2).click();
  await page.getByRole("button", { name: "fx", exact: true }).click();
  await expect(page.locator('[data-pocket="punch-key"]')).toHaveCount(8);
  const key = page.locator('[data-pocket="punch-key"]').nth(1);
  await key.dispatchEvent("pointerdown", { pointerId: 3 });
  await expect(key).toHaveClass(/held/);
  await key.dispatchEvent("pointerup", { pointerId: 3 });
  await expect(key).not.toHaveClass(/held/);
  await page.locator('[data-pocket="transport-play"]').click();
});

test("the song places, moves and exports", async ({ page }) => {
  // it bounces the song, a row and every track for real: a minute is not always enough on a busy machine
  test.setTimeout(150_000);
  await tab(page, "timeline");
  const before = await page.locator('[data-slot="timeline-clip"]').count();
  expect(before).toBeGreaterThan(10);
  // the empty bars after the end of the song
  await page.locator('[data-pocket="song-timeline"] [data-slot="timeline-scroll"]').evaluate((e) => e.scrollTo({ left: e.scrollWidth, behavior: "instant" }));
  const view = (await page.locator('[data-pocket="song-timeline"] [data-slot="timeline-scroll"]').boundingBox())!;
  const lane = (await page.locator('[data-slot="timeline-lane"]').first().boundingBox())!;
  // well inside the last bar, not on the edge of the lane
  const at = Math.min(view.x + view.width, lane.x + lane.width) - 24;
  // the drums have no loop in section a, the one in hand: nothing is placed, and the line says why
  await page.mouse.click(at, lane.y + 20);
  await expect(page.locator('[data-slot="timeline-clip"]')).toHaveCount(before);
  await expect(sentence(page)).toContainText("no loop in section a");
  await page.getByRole("button", { name: "section C", exact: true }).click();
  await page.mouse.click(at, lane.y + 20);
  await page.waitForTimeout(800);
  await expect(page.locator('[data-slot="timeline-clip"]')).toHaveCount(before + 1);
  await expect(page.locator('[data-slot="timeline-clip"][data-selected]')).toHaveCount(1);
  await page.getByRole("button", { name: "remove clip" }).click();
  await expect(page.locator('[data-slot="timeline-clip"]')).toHaveCount(before);
  // a whole section goes to the end in one touch
  await page.getByRole("button", { name: "add to the end" }).click();
  await expect(page.locator('[data-slot="timeline-clip"]')).toHaveCount(before + 5);
  await page.getByRole("button", { name: "undo" }).click();
  // Escape lets a dragged clip go back where it was
  await page.locator('[data-pocket="song-timeline"] [data-slot="timeline-scroll"]').evaluate((e) => e.scrollTo({ left: 0, behavior: "instant" }));
  const clip = page.locator('[data-slot="timeline-clip"]').first();
  const from = (await clip.boundingBox())!;
  await page.mouse.move(from.x + 6, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + 6 + 120, from.y + from.height / 2, { steps: 4 });
  await expect(page.locator('[data-pocket="song-timeline"] .readout')).toBeVisible();
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(page.locator('[data-pocket="song-timeline"] .readout')).toHaveCount(0);
  expect((await clip.boundingBox())!.x).toBe(from.x);
  // the export sheet: each of its five choices gives its file
  const sheet = page.locator('[data-pocket="export"]');
  const exported = async (what: string, bits?: string) => {
    if (!(await sheet.isVisible())) await page.getByRole("button", { name: "export", exact: true }).click();
    await page.locator(`[data-pocket="export-${what}"]`).click();
    if (bits) await page.locator(`[data-pocket="export-${bits}"]`).click();
    const [download] = await Promise.all([page.waitForEvent("download", { timeout: 60_000 }), sheet.getByRole("button", { name: "export", exact: true }).click()]);
    return download;
  };
  const song = await exported("song", "16");
  expect(song.suggestedFilename()).toBe("Shadow walk.wav");
  const wav = readFileSync((await song.path())!);
  expect(wav.readUInt16LE(34)).toBe(16);
  expect((await exported("stems")).suggestedFilename()).toBe("Shadow walk.zip");
  expect((await exported("midi")).suggestedFilename()).toBe("Shadow walk.mid");
  expect((await exported("project")).suggestedFilename()).toBe("Shadow walk.lf");
  expect((await exported("row", "24")).suggestedFilename()).toMatch(/^Shadow walk .+\.wav$/);
  // it opens on the choices made last time
  if (await sheet.isVisible()) await page.locator('[data-pocket="export-close"]').click();
  await page.getByRole("button", { name: "export", exact: true }).click();
  await expect(page.locator('[data-pocket="export-row"]')).toHaveAttribute("aria-checked", "true");
  await expect(page.locator('[data-pocket="export-24"]')).toHaveAttribute("aria-checked", "true");
  // cancelled, the bounce stops and nothing is given
  await page.locator('[data-pocket="export-stems"]').click();
  let given = false;
  page.once("download", () => (given = true));
  await sheet.getByRole("button", { name: "export", exact: true }).click();
  await page.locator('[data-pocket="export-cancel"]').click();
  await expect(page.locator('[data-pocket="export-note"]')).toHaveText("export cancelled");
  await page.waitForTimeout(500);
  expect(given).toBe(false);
  await page.locator('[data-pocket="export-close"]').click();
  // after the song is exported the project carries its preview, which the list plays
  await tab(page, "set");
  await expect(page.locator('[data-pocket="set-row"][data-open] [data-pocket="set-hear"]')).toBeVisible();
});

test("sets are kept, copied, removed and survive a reload", async ({ page }) => {
  await tab(page, "set");
  await page.getByRole("button", { name: "new project" }).click();
  await page.locator('[data-pocket="style-card"][data-style="empty"]').click();
  // a new set is looked at from its loops: one quiet row to begin in
  await expect(page.locator('[data-pocket="loops-row"]')).toHaveCount(1);
  await tab(page, "set");
  await expect(page.locator('[data-pocket="set-row"]')).toHaveCount(2);
  await expect(page.locator('[data-pocket="set-row"][data-open] [data-pocket="set-name"]')).toHaveText("untitled");
  await page.locator('[data-pocket="rename-input"]').fill("Night one");
  await page.locator('[data-pocket="rename-input"]').blur();
  await page.getByRole("button", { name: "fog" }).click();
  await tab(page, "set");
  await expect(page.locator('[data-pocket="set-row"]')).toHaveCount(3);
  await expect(page.locator('[data-pocket="set-row"][data-open] [data-pocket="set-name"]')).toHaveText("fog");
  await expect(page.locator('[data-pocket="set-name"]', { hasText: "night one" })).toHaveCount(1);
  await page.reload();
  await expect(page.locator('[data-pocket="loops-track-name"]').first()).toBeVisible();
  await tab(page, "set");
  await expect(page.locator('[data-pocket="set-row"][data-open] [data-pocket="set-name"]')).toHaveText("fog");
  await expect(page.locator('[data-pocket="set-row"]')).toHaveCount(3);
  // remove asks once more
  await page.locator('[data-pocket="set-row"]').last().getByRole("button", { name: /^remove/ }).click();
  await page.getByRole("button", { name: "remove for good" }).click();
  await expect(page.locator('[data-pocket="set-row"]')).toHaveCount(2);
});

test("the colours are chosen on the set face, painted at once and kept for the next visit", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  const ground = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const paper = await ground();
  await tab(page, "set");
  const picker = page.locator('[data-pocket="scheme"]');
  await expect(picker.locator('[data-slot="scheme"][aria-checked="true"]')).toHaveAttribute("data-scheme", "lofisons");
  await picker.locator('[data-scheme="gruvbox"]').click();
  await picker.getByRole("button", { name: "dark", exact: true }).click();
  await expect.poll(ground).toBe("rgb(40, 40, 40)");
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);
  await expect(page.locator('meta[name="theme-color"]').first()).toHaveAttribute("content", "#282828");
  // the next visit's first frame is painted before the app loads (theme.js)
  await page.reload({ waitUntil: "commit" });
  await page.waitForFunction(() => document.documentElement.classList.contains("dark"));
  expect(await page.evaluate(() => document.documentElement.style.getPropertyValue("--background"))).toBe("#282828");
  await expect(page.locator('[data-pocket="loops-track-name"]').first()).toBeVisible();
  await tab(page, "set");
  await expect(picker.locator('[data-slot="scheme"][aria-checked="true"]')).toHaveAttribute("data-scheme", "gruvbox");
  // back to lofisons, as the system says
  await picker.locator('[data-scheme="lofisons"]').click();
  await picker.getByRole("button", { name: "as the system" }).click();
  await expect.poll(ground).toBe(paper);
  await expect(page.locator("html")).toHaveClass(/\blight\b/);
});

test("each light lists its own schemes, and a picture's or your own colours paint the app", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  const ground = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await tab(page, "set");
  const picker = page.locator('[data-pocket="scheme"]');
  // soft paper only under the light, soft carbon only under the dark
  await picker.getByRole("button", { name: "light", exact: true }).click();
  await expect(picker.locator('[data-scheme="softpaper"]')).toHaveCount(1);
  await expect(picker.locator('[data-scheme="softcarbon"]')).toHaveCount(0);
  await picker.locator('[data-scheme="softpaper"]').click();
  await picker.getByRole("button", { name: "dark", exact: true }).click();
  await expect(picker.locator('[data-slot="scheme"][aria-checked="true"]')).toHaveAttribute("data-scheme", "softcarbon");
  await expect(picker.locator('[data-scheme="softpaper"]')).toHaveCount(0);
  // your own (printed in the light its paper is): three swatches, the paper given by its hex
  await picker.getByRole("button", { name: "light", exact: true }).click();
  await picker.locator('[data-scheme="custom"]').click();
  await expect(page.locator('[data-pocket="scheme-own"] [data-swatch]')).toHaveCount(3);
  const before = await ground();
  await page.locator('[data-pocket="scheme-own"] [data-slot="popover-trigger"]').first().click();
  const hex = page.getByRole("textbox", { name: "paper · hex" });
  await hex.fill("#204060");
  await hex.press("Enter");
  await expect.poll(ground).toBe("rgb(32, 64, 96)");
  expect(before).not.toBe("rgb(32, 64, 96)");
  await page.keyboard.press("Escape");
  // a picture: asked for, read small, painted
  const chooser = page.waitForEvent("filechooser");
  await picker.locator('[data-scheme="picture"]').click();
  await (await chooser).setFiles("ui/public/icon-512.png");
  await expect(picker.locator('[data-slot="scheme"][aria-checked="true"]')).toHaveAttribute("data-scheme", "picture");
  await expect.poll(ground).not.toBe("rgb(32, 64, 96)");
  await expect(page.locator('[data-pocket="scheme-picture"]')).toBeVisible();
  // both are kept for the next visit
  await page.reload();
  await expect(page.locator('[data-pocket="loops-track-name"]').first()).toBeVisible();
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem("lofisons-scheme") ?? "{}"));
  expect(kept.scheme).toBe("picture");
  expect(kept.custom.paper).toBe("#204060");
  expect(kept.picture.light.paper).toMatch(/^#/);
});

test("sets kept by 0.4.0 in this browser are listed and open after the update, and their rows stay", async ({ browser }) => {
  // a browser that has only ever run 0.4.0: its library holds two sets as
  // .mjolnir text, one of them the set that was open
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/manifest.webmanifest");
  await page.evaluate(async () => {
    const text = async (f: string) => (await fetch(`/demos/${f}`)).text();
    const [fog, signal] = [await text("fog.mjolnir"), await text("signal.mjolnir")];
    const db = await new Promise<IDBDatabase>((ok, err) => {
      const r = indexedDB.open("mjolnir", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("sets", { keyPath: "id" });
      r.onsuccess = () => ok(r.result);
      r.onerror = () => err(r.error);
    });
    await new Promise((ok, err) => {
      const t = db.transaction("sets", "readwrite");
      t.objectStore("sets").put({ id: "old-fog", name: "Fog", updated: 2000, bpm: 60, tracks: 7, json: fog });
      t.objectStore("sets").put({ id: "old-signal", name: "Signal", updated: 1000, bpm: 92, tracks: 6, json: signal });
      t.oncomplete = ok;
      t.onerror = () => err(t.error);
    });
    db.close();
    localStorage.setItem("mjolnir.set", "old-fog");
    localStorage.setItem("mjolnir.welcomed", "1");
  });
  // the update
  await page.goto("/");
  await expect(page.locator('[data-pocket="loops-track-name"]')).toHaveText(["drums", "shadow sub", "night strings", "fog choir", "singing bowl", "wind", "silent lead"]);
  await page.locator('[data-pocket="face"]', { hasText: /^set$/ }).click();
  await expect(page.locator('[data-pocket="set-row"]')).toHaveCount(2);
  await expect(page.locator('[data-pocket="set-row"][data-open] [data-pocket="set-name"]')).toHaveText("fog");
  await page.locator('[data-pocket="set-name"]', { hasText: "signal" }).click();
  await expect(page.locator('[data-pocket="loops-track-name"]').first()).toBeVisible();
  await page.locator('[data-pocket="face"]', { hasText: /^set$/ }).click();
  await expect(page.locator('[data-pocket="set-row"][data-open] [data-pocket="set-name"]')).toHaveText("signal");
  // the old rows are where they were, and the new ones are project files
  const stores = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((ok) => {
      const r = indexedDB.open("mjolnir");
      r.onsuccess = () => ok(r.result);
    });
    const all = (s: string) =>
      new Promise<{ id: string; json?: string; lf?: Uint8Array }[]>((ok) => {
        const r = db.transaction(s).objectStore(s).getAll();
        r.onsuccess = () => ok(r.result);
      });
    const [old, now] = [await all("sets"), await all("projects")];
    db.close();
    return { old: old.map((r) => [r.id, typeof r.json]), now: now.map((r) => [r.id, r.lf?.[0], r.lf?.[1]]) };
  });
  expect(stores.old).toEqual([["old-fog", "string"], ["old-signal", "string"]]);
  expect(stores.now).toEqual(expect.arrayContaining([["old-fog", 0x50, 0x4b], ["old-signal", 0x50, 0x4b]]));
  // and a reload does not bring them over again
  await page.reload();
  await page.locator('[data-pocket="face"]', { hasText: /^set$/ }).click();
  await expect(page.locator('[data-pocket="set-row"]')).toHaveCount(2);
  expect(errors).toEqual([]);
  await context.close();
});

test("a project is saved as a project file (.lf) and opens again", async ({ page }) => {
  await tab(page, "set");
  const [download] = await Promise.all([page.waitForEvent("download"), page.locator('[data-pocket="set-save-file"]').click()]);
  expect(download.suggestedFilename()).toBe("Shadow walk.lf");
  const path = await download.path();
  const bytes = (await import("node:fs")).readFileSync(path!);
  expect([bytes[0], bytes[1]]).toEqual([0x50, 0x4b]);
  // opened again from the file: a second project in the library
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.locator('[data-pocket="set-open-file"]').click()]);
  await chooser.setFiles({ name: "Shadow walk.lf", mimeType: "application/zip", buffer: bytes });
  await tab(page, "set");
  await expect(page.locator('[data-pocket="set-row"]')).toHaveCount(2);
  await expect(page.locator('[data-pocket="set-row"][data-open] [data-pocket="set-name"]')).toHaveText("shadow walk");
});

test("the help sheet opens on ? and closes on escape", async ({ page }) => {
  await page.keyboard.press("?");
  await expect(page.getByRole("dialog", { name: "how to play" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "how to play" })).toHaveCount(0);
});

test("a finger that scrolls the roll writes nothing; a tap still does", async ({ page, isMobile }) => {
  test.skip(!isMobile, "touch only");
  await page.locator('[data-pocket="loops-cell"]').nth(4 * 5 + 3).click();
  await expect(page.locator('[data-pocket="roll"] [data-slot="piano-roll-sheet"]')).toBeVisible();
  const box = page.locator('[data-pocket="roll"] [data-slot="piano-roll"]');
  const roll = (await box.boundingBox())!;
  const cdp = await page.context().newCDPSession(page);
  const x = roll.x + roll.width * 0.5;
  const drag = async (from: number, to: number) => {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: from }] });
    for (let i = 1; i <= 8; i++) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: from + ((to - from) * i) / 8 }] });
      await page.waitForTimeout(16);
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };
  const before = await box.evaluate((el) => el.scrollTop);
  await drag(roll.y + roll.height - 20, roll.y + 20);
  await drag(roll.y + 20, roll.y + roll.height - 30);
  await page.waitForTimeout(300);
  // the sheet really moved under the finger
  expect(await box.evaluate((el) => el.scrollTop)).not.toBe(before);
  await drag(roll.y + roll.height - 20, roll.y + 30);
  await page.waitForTimeout(300);
  await expect(page.locator('[data-pocket="roll"] [data-slot="piano-roll-note"]')).toHaveCount(0);
  await page.touchscreen.tap(x, roll.y + 40);
  await expect(page.locator('[data-pocket="roll"] [data-slot="piano-roll-note"]')).toHaveCount(1);
});

test("a loop is carried to another octave or note, and doubled at an interval", async ({ page }) => {
  await page.locator('[data-pocket="loops-cell"]').nth(4 * 5 + 3).click();
  await expect(page.locator('[data-pocket="roll"] [data-slot="piano-roll-sheet"]')).toBeVisible();
  const roll = (await page.locator('[data-pocket="roll"]').boundingBox())!;
  await page.mouse.click(roll.x + 80, roll.y + 30);
  await page.mouse.click(roll.x + roll.width * 0.6, roll.y + 70);
  const notes = page.locator('[data-pocket="roll"] [data-slot="piano-roll-note"]');
  const names = () => notes.evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")!.split(" ")[0]).sort());
  await expect(notes).toHaveCount(2);
  const first = await names();
  // everything that changes the whole loop is behind one button, and stays open while it is used
  await page.getByRole("button", { name: "edit", exact: true }).click();
  await page.getByRole("button", { name: "octave lower" }).click();
  await expect.poll(names).toEqual(first.map((n) => n.replace(/-?\d+$/, (o) => String(Number(o) - 1))).sort());
  await page.getByRole("button", { name: "octave higher" }).click();
  await expect.poll(names).toEqual(first);
  await page.getByRole("button", { name: "note higher" }).click();
  await expect.poll(names).not.toEqual(first);
  await page.getByRole("button", { name: "note lower" }).click();
  await expect.poll(names).toEqual(first);
  await page.getByRole("button", { name: "3rd", exact: true }).click();
  await expect(notes).toHaveCount(4);
  // a third on the thirds stacks a triad; one undo takes a whole harmony away
  await page.getByRole("button", { name: "3rd", exact: true }).click();
  await expect(notes).toHaveCount(6);
  await page.getByRole("button", { name: "below" }).click();
  await page.getByRole("button", { name: "oct", exact: true }).click();
  await expect(notes).toHaveCount(12);
  await page.getByRole("button", { name: "undo" }).click();
  await expect(notes).toHaveCount(6);
  await page.keyboard.press("Escape");
  await expect(page.locator('[data-pocket="loop-sheet"]')).toHaveCount(0);
});

test("one loop of a playing row stops at the bar; a second touch stops it at once", async ({ page }) => {
  await page.getByLabel("section C: play the row").click();
  await expect(page.locator('[data-pocket="loops-cell"][data-live]')).toHaveCount(5);
  const sub = page.getByLabel(/^Shadow sub, section C/);
  // told to stop: it says so while it plays out its bar, and the others go on
  await sub.click();
  await expect(sub).toHaveClass(/leaving/);
  await expect(sub).not.toHaveClass(/live/, { timeout: 8000 });
  await expect(page.locator('[data-pocket="loops-cell"][data-live]')).toHaveCount(4);
  // a second touch does not wait for the bar, and does not bring it back
  const bell = page.getByLabel(/^Dark bell, section C/);
  await bell.click();
  await expect(bell).toHaveClass(/leaving/);
  await page.waitForTimeout(450);
  await bell.click();
  await expect(bell).not.toHaveClass(/live/, { timeout: 600 });
  await page.waitForTimeout(3500);
  await expect(page.locator('[data-pocket="loops-cell"][data-live]')).toHaveCount(3);
});

test("a script's actions at the one door write music the screen follows", async ({ page }) => {
  const run = (name: string, args: Record<string, unknown> = {}) =>
    page.evaluate(([n, a]) => (window as unknown as { pocket: { run: (n: string, a: unknown) => Promise<unknown> } }).pocket.run(n, a), [name, args] as const);
  const project = () => page.evaluate(() => (window as unknown as { pocket: { project: () => { tracks: unknown[]; bpm: number } } }).pocket.project());
  expect(await page.evaluate(() => (window as unknown as { pocket: { actions: string[] } }).pocket.actions)).toContain("get_project");
  expect(((await run("get_project")) as { tracks: unknown[] }).tracks.length).toBe(5);
  await run("new_project");
  const fresh = (await project()).tracks.length;
  await expect(page.locator('[data-pocket="loops-cell"][data-filled]')).toHaveCount(0);
  await run("set_bpm", { bpm: 90 });
  await run("add_track", { kind: "melodic" });
  await expect(page.locator('[data-pocket="loops-track-name"]')).toHaveCount(fresh + 1);
  await run("load_groove", { track: 0, slot: 0, groove: "boom_bap" });
  await run("create_pattern", { track: fresh, slot: 0, bars: 2 });
  await run("add_note", { track: fresh, slot: 0, note: { start: 0, length: 192, pitch: 57, velocity: 0.8 } });
  await expect(page.locator('[data-pocket="loops-cell"][data-filled]')).toHaveCount(2);
  expect((await project()).bpm).toBe(90);
  await run("launch_scene", { scene: 0 });
  await run("play");
  await expect(page.locator('[data-pocket="loops-cell"][data-live]')).toHaveCount(2);
  await expect(page.locator('[data-pocket="screen-tempo"]')).toContainText("90");
  await run("stop");
  // a refusal is thrown, not swallowed
  await expect(run("remove_track", { track: 99 })).rejects.toThrow();
  // and a person takes it back with the same undo, one action a step: the note, then the loop
  await page.getByRole("button", { name: "undo" }).click();
  await expect(page.locator('[data-pocket="loops-cell"][data-filled]')).toHaveCount(2);
  await page.getByRole("button", { name: "undo" }).click();
  await expect(page.locator('[data-pocket="loops-cell"][data-filled]')).toHaveCount(1);
});

test("a track is added from where the hand is, and opens on its sounds", async ({ page, isMobile }) => {
  await page.getByLabel("add a track").click();
  await page.getByRole("menuitem", { name: "keys" }).click();
  await expect(page.locator('[data-pocket="track"]')).toBeVisible();
  // a new track plays a sound that is on the shelves
  await expect(page.locator('[data-pocket="track-tab"][aria-selected="true"]')).toContainText("soft piano");
  if (isMobile) await expect(page.locator('[data-pocket="pane-sound"]')).toHaveAttribute("aria-pressed", "true");
});

test("the tempo is changed on the screen; a row is copied down from its letter", async ({ page }) => {
  await page.getByLabel(/^tempo: 84 bpm/).click();
  await page.getByRole("button", { name: "faster by five" }).click();
  await page.getByRole("button", { name: "faster", exact: true }).click();
  await expect(page.getByLabel(/^tempo: 90 bpm/)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("group", { name: "tempo" })).toHaveCount(0);
  // undo takes back the last change and says which
  await page.locator('[data-pocket="app-undo"]').click();
  await expect(sentence(page)).toContainText("undid · set bpm");
  await expect(page.getByLabel(/^tempo: 89 bpm/)).toBeVisible();
  await page.locator('[data-pocket="app-redo"]').click();
  await expect(sentence(page)).toContainText("redid · set bpm");
  // row c has five loops; e is the next empty row
  await page.getByLabel("section C: play the row").click({ button: "right" });
  await expect(page.locator('[data-pocket="loops-cell"][data-live]')).toHaveCount(0);
  await page.getByRole("menuitem", { name: "copy to the next empty row" }).click();
  await expect(page.locator('[data-pocket="loops-cell"][data-filled]')).toHaveCount(13 + 5);
  await expect(page.getByLabel(/^Dark bell, section E/)).toHaveAttribute("data-filled", "");
  // one loop goes down on its own, to the next row where its track has none
  await page.getByLabel(/^Drums, section C/).click({ button: "right" });
  await page.getByRole("menuitem", { name: "copy to the next free row" }).click();
  await expect(page.getByLabel(/^Drums, section D/)).toHaveAttribute("data-filled", "");
});

test("the first time asks one thing: start a beat (empty is 0.4.0's), or listen first", async ({ page }) => {
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.setItem("keep-welcome", "1");
  });
  await page.reload();
  const welcome = page.getByRole("dialog", { name: "bifrost pocket" });
  await expect(welcome).toBeVisible();
  await welcome.getByRole("button", { name: /start a beat/ }).click();
  await welcome.locator('[data-pocket="style-card"][data-style="empty"]').click();
  await expect(welcome).toHaveCount(0);
  // an empty set: four tracks, one row, nothing else to read
  await expect(page.locator('[data-pocket="loops-track-name"]')).toHaveText(["drums", "shadow sub", "shadow air", "soft piano"]);
  await expect(page.locator('[data-pocket="loops-row"]')).toHaveCount(1);
  await expect(page.locator('[data-pocket="loops-cell"][data-filled]')).toHaveCount(0);
  // it is asked once
  await page.reload();
  await expect(page.locator('[data-pocket="loops-track-name"]').first()).toBeVisible();
  await expect(page.getByRole("dialog", { name: "bifrost pocket" })).toHaveCount(0);
});

test("the key is changed on the screen; a section is renamed from its letter", async ({ page }) => {
  await page.getByLabel(/^key: a minor/).click();
  await page.getByRole("group", { name: "root" }).getByRole("button", { name: "D", exact: true }).click();
  await page.getByRole("group", { name: "scale" }).getByRole("button", { name: "dorian" }).click();
  await expect(page.getByLabel(/^key: d dorian/)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("group", { name: "key" })).toHaveCount(0);
  await page.getByLabel("section B: play the row").click({ button: "right" });
  await page.getByRole("menuitem", { name: "rename" }).click();
  await page.getByLabel("name of the section").fill("hi");
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("section hi: play the row")).toBeVisible();
});

test("the master says how loud the song is, and notes says what to fix", async ({ page }) => {
  // notes bounces the whole song and each track: half a minute on one slow core
  test.slow();
  await page.locator('[data-pocket="loops-cell"][data-filled]').first().click();
  await tab(page, "mix");
  const line = page.locator('[data-pocket="master-loudness"]');
  await expect(line).toContainText("LUFS");
  // the integrated reading takes a few hundred milliseconds to form
  await expect(line).not.toHaveText(/^– LUFS/, { timeout: 8000 });
  await page.locator('[data-pocket="mix-notes"]').click();
  await expect(page.locator('[data-pocket="mix-notes-list"]')).toBeVisible({ timeout: 120000 });
  await expect(page.locator('[data-pocket="mix-notes-list"] header')).toContainText("LUFS");
});

test("the tuner hears an A string from the microphone, and gives it back", async ({ page, context }) => {
  await context.grantPermissions(["microphone"]);
  await page.locator('[data-pocket="loops-cell"][data-filled]').first().click();
  await page.locator('[data-pocket="tools-tuner"]').click();
  await expect(page.locator('[data-pocket="tuner"]')).toBeVisible();
  await expect(page.locator('[data-pocket="tuner-reading"] [data-slot="tuner-name"]')).toHaveText("a", { timeout: 10000 });
  // the A string of a guitar is the second from the top
  await expect(page.locator('[data-pocket="tuner-string"]').nth(1)).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator('[data-pocket="tuner-reading"]')).toHaveAttribute("data-in-tune", "");
  // the song stopped while it listens
  expect(await page.evaluate(() => (window as unknown as { pocket: { status: () => { playing: boolean } } }).pocket.status().playing)).toBe(false);
  const size = await page.locator('[data-pocket="tuner-reading"] [data-slot="tuner-name"]').evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
  expect(size).toBeGreaterThanOrEqual(64);
  await page.locator('[data-pocket="tuner-close"]').click();
  await expect(page.locator('[data-pocket="tuner"]')).toHaveCount(0);
});

test("a ready-made loop is heard without changing the song, then kept as ordinary notes in one step", async ({ page }) => {
  const project = () => page.evaluate(() => (window as unknown as { pocket: { project: () => { tracks: { slots: ({ notes: unknown[] } | null)[] }[]; history: { undo: boolean } } } }).pocket.project());
  await page.evaluate(() => (window as unknown as { pocket: { run: (n: string, a?: unknown) => Promise<unknown> } }).pocket.run("new_project"));
  // the keys track of a new set, its first loop empty
  const keys = (await project()).tracks.findIndex((t, i) => i > 0);
  const cell = page.locator('[data-pocket="loops-cell"]').nth(keys);
  await cell.click({ button: "right" });
  await page.getByRole("menuitem", { name: "start from a loop" }).click();
  const shelf = page.locator('[data-pocket="loop-shelf"]');
  await expect(shelf).toBeVisible();
  await page.locator('[data-pocket="loop-role"]', { hasText: "chords" }).click();
  await page.locator('[data-pocket="loop-search"]').fill("axis");
  const before = JSON.stringify(await project());
  await page.locator('[data-pocket="loop-item"]').first().click();
  await expect(shelf.locator('[data-pocket="loop-said"]')).toContainText("Am");
  await page.waitForTimeout(600);
  expect(JSON.stringify(await project()), "hearing changes nothing").toBe(before);
  await page.locator('[data-pocket="loop-keep"]').click();
  await expect(shelf).toHaveCount(0);
  const kept = (await project()).tracks[keys].slots[0];
  expect(kept?.notes.length).toBeGreaterThan(4);
  // one step of undo takes it all back
  await page.getByRole("button", { name: "undo" }).click();
  await expect.poll(async () => (await project()).tracks[keys].slots[0]).toBeNull();
});

test("a section keeps the chords of a loop kept in it, and a bass line kept after is played over them", async ({ page }) => {
  type P = { tracks: { kind: string; slots: ({ notes: { start: number; pitch: number }[] } | null)[] }[]; scenes: { chords?: { mode: string; bars: string[] } | null }[] };
  const project = () => page.evaluate(() => (window as unknown as { pocket: { project: () => P } }).pocket.project());
  await page.evaluate(() => (window as unknown as { pocket: { run: (n: string, a?: unknown) => Promise<unknown> } }).pocket.run("new_project"));
  const melodic = (await project()).tracks.flatMap((t, i) => (t.kind === "melodic" ? [i] : []));
  const [keys, bass] = [melodic[melodic.length - 1], melodic[0]];
  const shelfOn = async (t: number) => {
    await page.locator(`[data-pocket="loops-cell"][data-section="0"][data-track="${t}"]`).click({ button: "right" });
    await page.getByRole("menuitem", { name: "start from a loop" }).click();
  };
  const shelf = page.locator('[data-pocket="loop-shelf"]');
  // the axis progression's chords, kept in the first section: the project says them
  await shelfOn(keys);
  await expect(shelf.locator('[data-pocket="loop-over"]')).toHaveCount(0);
  await page.locator('[data-pocket="loop-role"]', { hasText: "chords" }).click();
  await page.locator('[data-pocket="loop-search"]').fill("axis");
  await page.locator('[data-pocket="loop-item"]').first().click();
  await page.locator('[data-pocket="loop-keep"]').click();
  await expect.poll(async () => (await project()).scenes[0].chords).toEqual({ mode: "major", bars: ["I", "V", "vi", "IV"] });
  // a bass line of another progression, in the same section: played over those chords
  await shelfOn(bass);
  const over = shelf.locator('[data-pocket="loop-over"]');
  await expect(over).toHaveAttribute("aria-checked", "true");
  await expect(shelf).toContainText("C G Am F");
  await page.locator('[data-pocket="loop-role"]', { hasText: "bass" }).click();
  await page.locator('[data-pocket="loop-search"]').fill("epic minor");
  await page.locator('[data-pocket="loop-item"]').first().click();
  await expect(shelf.locator('[data-pocket="loop-said"]')).toHaveText("C G Am F");
  // as written, it plays its own
  await over.click();
  await expect(shelf.locator('[data-pocket="loop-said"]')).toHaveText("Am F C G");
  await over.click();
  await page.locator('[data-pocket="loop-keep"]').click();
  await expect(shelf).toHaveCount(0);
  // its first bar starts on the section's first chord, C
  const notes = (await project()).tracks[bass].slots[0]!.notes;
  const first = notes.filter((n) => n.start < 96);
  expect(Math.min(...first.map((n) => n.pitch)) % 12).toBe(0);
  // one undo takes the bass back; the section keeps its chords
  await page.getByRole("button", { name: "undo" }).click();
  await expect.poll(async () => (await project()).tracks[bass].slots[0]).toBeNull();
  expect((await project()).scenes[0].chords?.bars).toEqual(["I", "V", "vi", "IV"]);
});

test("from a fresh install to a playing beat is two touches", async ({ page }) => {
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.setItem("keep-welcome", "1");
  });
  await page.reload();
  const welcome = page.getByRole("dialog", { name: "bifrost pocket" });
  await welcome.getByRole("button", { name: /start a beat/ }).click();
  await welcome.locator('[data-pocket="style-card"][data-style="boom-bap"]').click();
  await expect(page.locator('[data-pocket="loops-cell"][data-live]')).toHaveCount(1, { timeout: 8000 });
  // the cards fit without sideways scrolling
  const [wide, inner] = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  expect(wide).toBeLessThanOrEqual(inner);
  await welcome.locator('[data-pocket="style-start"]').click();
  await expect(welcome).toHaveCount(0);
  await expect(page.locator('[data-pocket="loops-track-name"]')).toHaveText(["boom bap"]);
  await expect(page.locator('[data-pocket="screen"]')).toContainText("90");
  // add a track offers the style's bass first
  await page.getByLabel("add a track").click();
  await page.getByRole("menuitem", { name: /^bass/ }).click();
  const names = () => page.evaluate(() => (window as unknown as { pocket: { project: () => { tracks: { name: string; instrument: { preset?: string } }[] } } }).pocket.project().tracks.map((t) => `${t.name}:${t.instrument.preset ?? ""}`));
  await expect.poll(names).toEqual(["boom bap:", "bass:session_bass"]);
});

test("a small turn of a knob is a turn: each is one step of undo", async ({ page }) => {
  await tab(page, "mix");
  const knob = page.locator('[data-pocket="master-pump"]');
  const control = knob.locator('[data-slot="knob-control"]');
  const value = async () => Number(await knob.getAttribute("data-value"));
  const turn = async () => {
    await control.scrollIntoViewIfNeeded();
    const box = (await control.boundingBox())!;
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y - 4, { steps: 2 });
    await page.mouse.move(x, y - 8, { steps: 2 });
    await page.mouse.up();
  };
  const before = await value();
  await turn();
  await expect.poll(value).toBeGreaterThan(before);
  const once = await value();
  await turn();
  await expect.poll(value).toBeGreaterThan(once);
  await page.keyboard.press("Control+z");
  await expect.poll(value).toBeCloseTo(once, 2);
});
