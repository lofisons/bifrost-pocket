// Ticket 15 in the interface: *mix it* at the top of the mix face. It asks
// the genre the first time, listens to the song in a worker while it plays
// on, and writes the mix as one step of undo named after the genre. A locked
// strip is left as it is; a kit is mixed as drums and a bass-shelf sound as
// bass, whatever their names say; the mix chain's page opens like any
// effect's. On a phone, the whole of it with a thumb.
import { expect, test, type Page } from "@playwright/test";

type Fx = { kind: string; on: boolean; values: number[] };
type T = { id: number; name: string; macros: number[]; pan: number; mix_lock?: boolean; effects?: Fx[] };
type P = { tracks: T[]; master_effects?: Fx[]; mix_genre?: string | null; master: Record<string, unknown> };
const project = (page: Page) => page.evaluate(() => (window as unknown as { mjolnir: { project: () => P } }).mjolnir.project());
const run = (page: Page, name: string, args: Record<string, unknown>) =>
  page.evaluate(([n, a]) => (window as unknown as { mjolnir: { run: (n: string, a: object) => Promise<unknown> } }).mjolnir.run(n as string, a as object), [name, args] as const);
const mixed = (page: Page) => expect.poll(async () => (await project(page)).master_effects?.[0]?.kind, { timeout: 240_000, intervals: [1000] }).toBe("mix_chain");

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.addInitScript(() => localStorage.setItem("mjolnir.welcomed", "1"));
  await page.goto("/");
  await expect(page.locator('[data-mjolnir="loops-track-name"]').first()).toBeVisible();
  (page as Page & { errors: string[] }).errors = errors;
});

test.afterEach(async ({ page }) => {
  expect((page as Page & { errors: string[] }).errors, "errors in the page").toEqual([]);
  const [wide, inner] = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  expect(wide).toBeLessThanOrEqual(inner);
});

const face = (page: Page, name: string) => page.locator('[data-mjolnir="face"]', { hasText: new RegExp(`^${name}$`) }).click();

test("a locked strip is left as it is, and one undo takes the whole mix back, saying its genre", async ({ page }, info) => {
  test.skip(info.project.name !== "desk", "one browser is enough: the mix is the engine's");
  test.slow();
  // the song plays while it mixes
  await page.locator('[data-mjolnir="loops-row"]').nth(2).click();
  await face(page, "mix");
  const lock = page.locator('[data-mjolnir="mix-lock"]').nth(1);
  await lock.click();
  await expect(lock).toHaveAttribute("aria-pressed", "true");
  const before = await project(page);
  expect(before.mix_genre ?? null).toBeNull();

  // the first time it asks the genre, lo-fi chosen
  await page.locator('[data-mjolnir="mix-it"]').click();
  await expect(page.locator('[data-mjolnir="mix-genres"]')).toBeVisible();
  await expect(page.locator('[data-mjolnir="mix-genre-list-item"][data-value="lofi"]')).toHaveAttribute("aria-pressed", "true");
  await page.locator('[data-mjolnir="mix-genre-list-item"][data-value="trap"]').click();
  const started = Date.now();
  await page.locator('[data-mjolnir="mix-genres-go"]').click();
  // it says how far it is, and the song plays on
  await expect(page.locator('[data-mjolnir="mix-it"]')).toHaveAttribute("aria-busy", "true");
  await expect(page.locator('[data-mjolnir="mix-it"]')).toContainText("%");
  await expect(page.locator('[data-mjolnir="transport-play"]')).toHaveAttribute("aria-pressed", "true");
  await mixed(page);
  console.log(`mix it (trap) on the first demo: ${((Date.now() - started) / 1000).toFixed(1)} s`);
  await expect(page.locator('[data-mjolnir="mix-it"]')).not.toHaveAttribute("aria-busy", "true");
  await expect(page.locator('[data-mjolnir="mix-genre"]')).toHaveText("trap");

  const after = await project(page);
  expect(after.mix_genre).toBe("trap");
  expect(after.tracks[1], "the locked strip is untouched").toEqual(before.tracks[1]);
  expect(after.tracks[0]).not.toEqual(before.tracks[0]);
  expect(after.tracks[0].effects?.[0]?.kind).toBe("mix_chain");

  await page.locator('[data-mjolnir="app-undo"]').click();
  await expect(page.locator('[data-mjolnir="status-sentence"]')).toContainText("undid · mix (trap)");
  const back = await project(page);
  expect(back.tracks).toEqual(before.tracks);
  expect(back.master).toEqual(before.master);
  expect(back.master_effects ?? []).toEqual(before.master_effects ?? []);
  expect(back.mix_genre ?? null).toBeNull();
  await expect(page.locator('[data-mjolnir="transport-play"]')).toHaveAttribute("aria-pressed", "true");
});

test("a kit is mixed as drums and a bass-shelf sound as bass, without asking, whatever their names", async ({ page }, info) => {
  test.skip(info.project.name !== "desk", "one browser is enough: the mix is the engine's");
  test.slow();
  const p = await project(page);
  for (let i = 0; i < p.tracks.length; i++) await run(page, "rename_track", { track: i, name: `track ${i + 1}` });
  await face(page, "mix");
  await page.locator('[data-mjolnir="mix-it"]').click();
  // the one question is the genre
  await page.locator('[data-mjolnir="mix-genres-go"]').click();
  await mixed(page);
  const role = (i: number) => page.locator('[data-mjolnir="mix-strip"]').nth(i).locator('[data-mjolnir="mix-role"]');
  await expect(role(0)).toHaveAttribute("data-role", "drums");
  await expect(role(1)).toHaveAttribute("data-role", "bass");
  await expect(role(0)).toHaveText("drums");
  // the second time it does not ask: the genre is kept
  await page.locator('[data-mjolnir="mix-it"]').click();
  await expect(page.locator('[data-mjolnir="mix-genres"]')).toHaveCount(0);
  await expect(page.locator('[data-mjolnir="mix-it"]')).toHaveAttribute("aria-busy", "true");
});

test("on a phone, with a thumb: mix it, open the master's mix chain, move a band, undo it", async ({ page }, info) => {
  test.skip(info.project.name !== "small", "the thumb's test is at 360 wide");
  test.slow();
  await page.locator('[data-mjolnir="loops-cell"][data-filled]').first().tap();
  await page.locator('[data-mjolnir="face"]', { hasText: /^mix$/ }).tap();
  await page.locator('[data-mjolnir="mix-it"]').tap();
  await page.locator('[data-mjolnir="mix-genre-list-item"][data-value="pop"]').tap();
  await page.locator('[data-mjolnir="mix-genres-go"]').tap();
  await expect(page.locator('[data-mjolnir="mix-it"]')).toHaveAttribute("aria-busy", "true");
  await mixed(page);
  await expect(page.locator('[data-mjolnir="status-sentence"]')).toContainText("mixed");
  await expect(page.locator('[data-mjolnir="mix-role"]').first()).toBeVisible();

  // the master's mix chain opens like any effect
  const row = page.locator('[data-mjolnir="mix-master"] ~ .masterfx [data-mjolnir="fx-name"]', { hasText: "mix chain" });
  await row.scrollIntoViewIfNeeded();
  await row.tap();
  const device = page.locator('[data-mjolnir="fx-device"][data-kind="mix_chain"]');
  await expect(device).toBeVisible();
  const curve = device.locator('[data-mjolnir="mixchain-curve"]');
  await curve.scrollIntoViewIfNeeded();
  await expect(device.locator('[data-mjolnir="mixchain-curve-band"]')).toHaveCount(4);
  await expect(device.locator('[data-mjolnir="mixchain-reduction"]')).toBeVisible();
  // everything on it fits the phone's width
  const box = (await device.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(360);

  // a thumb drags the low mid band up
  const values = async () => (await project(page)).master_effects![0].values;
  const was = (await values())[6];
  const band = (await device.locator('[data-slot="plot-band"]').nth(1).boundingBox())!;
  const x = band.x + band.width / 2;
  const y = band.y + band.height / 2;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  for (let i = 1; i <= 8; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y - i * 3 }] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect.poll(async () => (await values())[6]).toBeGreaterThan(was + 1);
  await expect(device.locator('[data-slot="plot-read"]')).toContainText("low mid");

  // one undo takes the drag back, and the mix stays
  await page.locator('[data-mjolnir="app-undo"]').tap();
  await expect.poll(async () => (await values())[6]).toBeCloseTo(was, 1);
  expect((await project(page)).master_effects?.[0]?.kind).toBe("mix_chain");
});

test("a band moves with the keys, one step of undo each", async ({ page }, info) => {
  test.skip(info.project.name !== "desk", "keys at a desk");
  await run(page, "add_effect", { track: null, kind: "mix_chain" });
  await face(page, "mix");
  await page.locator('[data-mjolnir="mix-master"] ~ .masterfx [data-mjolnir="fx-name"]', { hasText: "mix chain" }).click();
  const device = page.locator('[data-mjolnir="fx-device"][data-kind="mix_chain"]');
  const band = device.locator('[data-slot="plot-band"]').nth(2);
  await band.focus();
  const values = async () => (await project(page)).master_effects![0].values;
  await page.keyboard.press("Shift+ArrowUp");
  await expect.poll(async () => (await values())[9]).toBeCloseTo(1, 1);
  await page.keyboard.press("ArrowRight");
  await expect.poll(async () => (await values())[8]).toBeGreaterThan(3000);
  await page.keyboard.press("+");
  await expect.poll(async () => (await values())[10]).toBeGreaterThan(1);
  await expect(device.locator('[data-slot="plot-read"]')).toContainText("high mid");
  await page.locator('[data-mjolnir="app-undo"]').click();
  await expect.poll(async () => (await values())[10]).toBeCloseTo(1, 2);
  await page.locator('[data-mjolnir="app-undo"]').click();
  await expect.poll(async () => (await values())[8]).toBe(3000);
});
