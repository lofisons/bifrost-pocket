// Ticket 16 in the interface: *compare*, beside *mix it*, plays the song
// as it was (without every mix chain, as loud as the mix) while it is held.
// The key is lit and the status line says "as it was"; letting go brings
// the mix back. Under a finger a long press latches it and a touch lets it
// go. Nothing in the project changes, and nothing is added to undo.
import { expect, test, type Page } from "@playwright/test";

type P = { master_effects?: { kind: string }[]; mix_compare_db?: number | null; history: { undo_name: string | null } };
const project = (page: Page) => page.evaluate(() => (window as unknown as { mjolnir: { project: () => P } }).mjolnir.project());
const run = (page: Page, name: string, args: Record<string, unknown>) =>
  page.evaluate(([n, a]) => (window as unknown as { mjolnir: { run: (n: string, a: object) => Promise<unknown> } }).mjolnir.run(n as string, a as object), [name, args] as const);
const key = (page: Page) => page.locator('[data-mjolnir="mix-compare"]');
const status = (page: Page) => page.locator('[data-mjolnir="status-sentence"]');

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

test("held after a mix, the song is as it was: the key lit, the status says so, nothing changes, nothing to undo", async ({ page }, info) => {
  test.skip(info.project.name !== "desk", "one browser is enough for the mix");
  test.slow();
  await page.locator('[data-mjolnir="loops-row"]').nth(1).click();
  await face(page, "mix");
  // nothing to compare with before a mix
  await expect(key(page)).toBeDisabled();
  await page.locator('[data-mjolnir="mix-it"]').click();
  await page.locator('[data-mjolnir="mix-genres-go"]').click();
  await expect.poll(async () => (await project(page)).master_effects?.[0]?.kind, { timeout: 120_000, intervals: [500] }).toBe("mix_chain");
  const mixed = await project(page);
  expect(typeof mixed.mix_compare_db, "the mix keeps compare's gain in the project").toBe("number");
  await expect(key(page)).toBeEnabled();
  await expect(key(page)).toHaveAttribute("aria-pressed", "false");

  const box = (await key(page).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await expect(key(page)).toHaveAttribute("aria-pressed", "true");
  await expect(status(page)).toHaveText("as it was");
  // held a while with the mouse, it stays only as long as it is held
  await page.waitForTimeout(700);
  expect(await project(page)).toEqual(mixed);
  await page.mouse.up();
  await expect(key(page)).toHaveAttribute("aria-pressed", "false");
  await expect(status(page)).not.toHaveText("as it was");
  await expect(page.locator('[data-mjolnir="transport-play"]')).toHaveAttribute("aria-pressed", "true");

  const after = await project(page);
  expect(after).toEqual(mixed);
  expect(after.history.undo_name, "the last step of undo is still the mix").toBe("mix (lo-fi)");
});

test("the keys hold it too: on while Space is down", async ({ page }, info) => {
  test.skip(info.project.name !== "desk", "keys at a desk");
  await run(page, "add_effect", { track: null, kind: "mix_chain" });
  await face(page, "mix");
  const before = await project(page);
  await key(page).focus();
  await page.keyboard.down("Space");
  await expect(key(page)).toHaveAttribute("aria-pressed", "true");
  await expect(status(page)).toHaveText("as it was");
  await page.keyboard.up("Space");
  await expect(key(page)).toHaveAttribute("aria-pressed", "false");
  expect(await project(page)).toEqual(before);
});

test("under a finger: a tap is heard while it lasts, a long press latches it, a touch lets it go", async ({ page }, info) => {
  test.skip(info.project.name !== "small", "the thumb's test is at 360 wide");
  await run(page, "add_effect", { track: null, kind: "mix_chain" });
  await page.locator('[data-mjolnir="face"]', { hasText: /^mix$/ }).tap();
  const before = await project(page);
  const box = (await key(page).boundingBox())!;
  expect(box.x + box.width, "the key is on the phone's screen").toBeLessThanOrEqual(360);
  expect(box.height).toBeGreaterThanOrEqual(32);
  const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: string) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [at] });

  // a tap: on while the finger is down, off when it lifts
  await touch("touchStart");
  await expect(key(page)).toHaveAttribute("aria-pressed", "true");
  await touch("touchEnd");
  await expect(key(page)).toHaveAttribute("aria-pressed", "false");

  // a long press: it stays on after the finger lifts
  await touch("touchStart");
  await page.waitForTimeout(700);
  await touch("touchEnd");
  await page.waitForTimeout(200);
  await expect(key(page)).toHaveAttribute("aria-pressed", "true");
  await expect(status(page)).toHaveText("as it was");

  // the next touch lets it go
  await touch("touchStart");
  await expect(key(page)).toHaveAttribute("aria-pressed", "false");
  await touch("touchEnd");
  await page.waitForTimeout(200);
  await expect(key(page)).toHaveAttribute("aria-pressed", "false");
  await expect(status(page)).not.toHaveText("as it was");
  expect(await project(page)).toEqual(before);
});
