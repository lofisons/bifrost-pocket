// Ticket 12 in the interface: a recording becomes a sampler sound, drawn to
// cut. Its handles move by key and by finger, each gesture one step of undo;
// a drum break plays a hit per pad and its hits are kept as files; the
// microphone keeps up to a minute, the tuner a touch away.
import { expect, test, type Page } from "@playwright/test";

type Settings = { mode: string; pitch: number; start: number; end: number; loop: boolean; loop_start: number; reverse: boolean; snap: boolean };
type P = { tracks: { name: string; instrument: { type: string; cuts?: number[]; settings?: Settings } }[] };
const project = (page: Page) => page.evaluate(() => (window as unknown as { pocket: { project: () => P } }).pocket.project());
const sampler = async (page: Page) => (await project(page)).tracks.find((t) => t.instrument.type === "sampler")?.instrument;

/** A mono 16-bit WAV of `seconds`, each sample from `at(i, rate)`. */
function wav(seconds: number, at: (i: number, rate: number) => number): Buffer {
  const rate = 22050;
  const n = Math.round(seconds * rate);
  const b = Buffer.alloc(44 + n * 2);
  b.write("RIFF", 0);
  b.writeUInt32LE(36 + n * 2, 4);
  b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write("data", 36);
  b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, at(i, rate))) * 30000), 44 + i * 2);
  return b;
}
/** A held note: a 220 Hz tone, slowly fading. */
const tone = () => wav(1.5, (i, r) => Math.sin((2 * Math.PI * 220 * i) / r) * Math.exp(-i / r) * 0.7);
/** A drum break: six hits, each a fading burst, a quarter of a second apart. */
const brk = () => {
  let seed = 7;
  const noise = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * 2 - 1;
  return wav(1.6, (i, r) => {
    const k = i % Math.round(r / 4);
    return i < Math.round(r / 4) * 6 ? noise() * Math.exp(-k / (r / 60)) * 0.9 + Math.sin(k * 0.05) * Math.exp(-k / (r / 30)) * 0.5 : 0;
  });
};

async function yours(page: Page, isMobile: boolean, track: number) {
  await page.addInitScript(() => localStorage.setItem("mjolnir.welcomed", "1"));
  await page.goto("/");
  await expect(page.locator('[data-pocket="loops-track-name"]').first()).toBeVisible();
  await page.locator('[data-pocket="loops-track"]').nth(track).click();
  if (isMobile) await page.locator('[data-pocket="pane-sound"]').click();
  await page.locator('[data-pocket="sound-shelf"][data-value="yours"]').click();
}
async function fromFile(page: Page, file: Buffer, name: string) {
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.locator('[data-pocket="sample-file"]').click()]);
  await chooser.setFiles({ name: `${name}.wav`, mimeType: "audio/wav", buffer: file });
  await expect(page.locator('[data-pocket="sampler-wave"]')).toBeVisible();
}
const handle = (page: Page, h: "start" | "loop" | "end") => page.locator(`[data-pocket="sampler-wave-handle"][data-handle="${h}"]`);

test("a recording opens in the sampler; a handle's move and the loop are each one step of undo", async ({ page, isMobile }) => {
  await yours(page, isMobile, 4);
  await fromFile(page, tone(), "tone");
  await expect(page.locator('[data-pocket="sampler"]')).toHaveAttribute("data-mode", "keys");
  await expect(page.locator('[data-pocket="sample-melodic"]')).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator('[data-pocket="sampler-wave-handle"]')).toHaveCount(2);

  // the arrows move the start; it lands on a zero crossing
  await handle(page, "start").focus();
  await page.keyboard.press("ArrowRight");
  await expect.poll(async () => (await sampler(page))?.settings?.start ?? 0).toBeGreaterThan(0);
  const start = (await sampler(page))!.settings!.start;

  await page.locator('[data-pocket="sampler-loop"]').click();
  await expect(page.locator('[data-pocket="sampler-wave-handle"][data-handle="loop"]')).toHaveCount(1);
  await expect(page.locator('[data-pocket="sampler-wave"] [data-slot="wave-loop"]')).toHaveCount(1);
  await page.locator('[data-pocket="sampler-reverse"]').click();
  await expect.poll(async () => (await sampler(page))?.settings?.reverse).toBe(true);

  const undo = page.locator('[data-pocket="app-undo"]');
  await undo.click();
  await expect.poll(async () => (await sampler(page))?.settings?.reverse).toBe(false);
  await undo.click();
  await expect(page.locator('[data-pocket="sampler-wave-handle"][data-handle="loop"]')).toHaveCount(0);
  expect((await sampler(page))?.settings?.start).toBe(start);
  await undo.click();
  await expect.poll(async () => (await sampler(page))?.settings?.start).toBe(0);
});

test("a knob's turn is one step of undo", async ({ page, isMobile }) => {
  await yours(page, isMobile, 4);
  await fromFile(page, tone(), "tone");
  const pitch = page.locator('[data-pocket="sampler-pitch"] input[type="range"]').first();
  await pitch.focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowUp");
  await expect.poll(async () => (await sampler(page))?.settings?.pitch).toBe(3);
  await page.locator('[data-pocket="app-undo"]').click();
  await expect.poll(async () => (await sampler(page))?.settings?.pitch).toBe(2);
});

test("a drum break plays a hit per pad, and its hits and its part are kept as files", async ({ page, isMobile }) => {
  await yours(page, isMobile, 0);
  await expect(page.locator('[data-pocket="sample-kit"]')).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator('[data-pocket="sample-melodic"]')).toHaveCount(0);
  await fromFile(page, brk(), "break");
  await expect(page.locator('[data-pocket="sampler"]')).toHaveAttribute("data-mode", "hits");
  await expect.poll(async () => (await sampler(page))?.cuts?.length ?? 0).toBe(6);
  await expect(page.locator('[data-pocket="sampler-wave"] [data-slot="wave-hit"]')).toHaveCount(6);

  const [zip] = await Promise.all([page.waitForEvent("download"), page.locator('[data-pocket="sampler-keep-hits"]').click()]);
  expect(zip.suggestedFilename()).toMatch(/hits\.zip$/);
  const bytes = await (await zip.createReadStream()).toArray();
  const all = Buffer.concat(bytes as Buffer[]);
  expect(all.subarray(0, 2).toString()).toBe("PK");
  expect(all.toString("latin1").match(/\.wav/g)?.length).toBe(12); // six names, each in its header and the directory

  const [part] = await Promise.all([page.waitForEvent("download"), page.locator('[data-pocket="sampler-keep"]').click()]);
  expect(part.suggestedFilename()).toMatch(/\.wav$/);

  // one shot, then back
  await page.locator('[data-pocket="sample-shot"]').click();
  await expect(page.locator('[data-pocket="sampler"]')).toHaveAttribute("data-mode", "one_shot");
  await expect(page.locator('[data-pocket="sampler-keep-hits"]')).toHaveCount(0);
  await page.locator('[data-pocket="app-undo"]').click();
  await expect(page.locator('[data-pocket="sampler"]')).toHaveAttribute("data-mode", "hits");
});

test("the microphone keeps up to a minute, with the tuner a touch away", async ({ page, isMobile }) => {
  await yours(page, isMobile, 4);
  await expect(page.locator('[data-pocket="sound"], .sound').first()).toContainText("up to a minute");
  await page.locator('[data-pocket="sample-tune"]').click();
  await expect(page.locator('[data-pocket="tuner"]')).toBeVisible();
  // on a phone the tuner takes the screen; its own key puts it away
  await page.locator('[data-pocket="tuner-close"]').click();
  await expect(page.locator('[data-pocket="tuner"]')).toHaveCount(0);
  // past a minute the microphone stops itself and the recording is kept
  await page.clock.install();
  await page.locator('[data-pocket="sample-record"]').click();
  await expect(page.locator('[data-pocket="sample-record"]')).toHaveAttribute("aria-pressed", "true");
  await page.clock.runFor(30_000);
  await expect(page.locator('[data-pocket="sample-record"]')).toContainText("0:30");
  await page.clock.runFor(31_000);
  await expect(page.locator('[data-pocket="sample-record"]')).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator('[data-pocket="sampler-wave"]')).toBeVisible({ timeout: 15_000 });
});

test("works with a thumb at 360 wide", async ({ page, isMobile }) => {
  test.skip(!isMobile || page.viewportSize()!.width !== 360, "a phone 360 wide");
  await yours(page, isMobile, 4);
  await fromFile(page, tone(), "tone");
  const wave = page.locator('[data-pocket="sampler-wave"]');
  await wave.scrollIntoViewIfNeeded();
  const box = (await wave.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(360);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  // each handle is a finger wide, each key a finger tall
  // (2.0 draws a handle as a hairline with its square at the foot: its target is the 44 px square round it)
  for (const h of ["start", "end"] as const) expect(await handle(page, h).evaluate((e) => parseFloat(getComputedStyle(e, "::before").width))).toBeGreaterThanOrEqual(40);
  for (const k of ["sampler-keep", "sample-record", "sample-tune"]) expect((await page.locator(`[data-pocket="${k}"]`).boundingBox())!.height).toBeGreaterThanOrEqual(40);

  // the thumb drags the end in, as one step of undo
  const end = (await handle(page, "end").boundingBox())!;
  const cdp = await page.context().newCDPSession(page);
  const y = end.y + end.height / 2;
  const touch = (type: string, x: number) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  await touch("touchStart", end.x + end.width / 2);
  for (let i = 1; i <= 8; i++) await touch("touchMove", end.x + end.width / 2 - i * 15);
  await expect(page.locator('[data-pocket="sampler-wave"] [data-slot="waveform-loupe"]')).toBeVisible();
  await touch("touchEnd", 0);
  await expect(page.locator('[data-pocket="sampler-wave"] [data-slot="waveform-loupe"]')).toHaveCount(0);
  await expect.poll(async () => (await sampler(page))?.settings?.end ?? 0).toBeGreaterThan(0);
  await expect(page.locator('[data-pocket="app-undo"]')).toBeEnabled();
  // (a tap straight after a drag reads as its second touch: the browser makes no click)
  await page.waitForTimeout(500);
  await page.locator('[data-pocket="sampler-reverse"]').tap();
  await expect(page.locator('[data-pocket="sampler-reverse"]')).toHaveAttribute("aria-checked", "true");
  await expect.poll(async () => (await sampler(page))?.settings?.reverse).toBe(true);
  await page.locator('[data-pocket="app-undo"]').tap();
  await page.locator('[data-pocket="app-undo"]').tap();
  await expect.poll(async () => (await sampler(page))?.settings?.end).toBe(0);
});

test("inside the Android app the hits go to the device as one zip", async ({ page, isMobile }) => {
  test.skip(isMobile, "once is enough");
  // the app's bridge, as MainActivity's Host answers it
  await page.addInitScript(() => {
    const got: { name: string; type: string; b64: string[] }[] = [];
    (window as unknown as { saved: typeof got }).saved = got;
    (window as unknown as { PocketHost: unknown }).PocketHost = {
      begin: (name: string, type: string) => got.push({ name, type, b64: [] }),
      append: (b: string) => got[got.length - 1].b64.push(b),
      finish: () => `Downloads/Bifrost Pocket/${got[got.length - 1].name}`,
    };
  });
  await yours(page, isMobile, 0);
  await fromFile(page, brk(), "break");
  await expect.poll(async () => (await sampler(page))?.cuts?.length ?? 0).toBe(6);
  await page.locator('[data-pocket="sampler-keep-hits"]').click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { saved: unknown[] }).saved.length)).toBe(1);
  const saved = await page.evaluate(() => (window as unknown as { saved: { name: string; type: string; b64: string[] }[] }).saved[0]);
  expect(saved.name).toMatch(/hits\.zip$/);
  expect(saved.type).toBe("application/zip");
  const bytes = Buffer.concat(saved.b64.map((b) => Buffer.from(b, "base64")));
  expect(bytes.subarray(0, 2).toString()).toBe("PK");
  expect(bytes.readUInt16LE(bytes.length - 22 + 10)).toBe(6);
  await expect(page.locator("body")).toContainText("saved to Downloads/Bifrost Pocket");
});
