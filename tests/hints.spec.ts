// The hint line: every part the app draws has a hint (walked face by face,
// sheet by sheet), and in hint mode a touch only says what a part does.
import { test, expect, type Page } from "@playwright/test";
const names = new Set<string>();
const grab = async (page: Page) => {
  for (const n of await page.evaluate(() => [...document.querySelectorAll("[data-mjolnir]")].map((e) => e.getAttribute("data-mjolnir")!))) names.add(n);
};
const tryDo = async (f: () => Promise<unknown>) => { try { await f(); } catch { /* not there */ } };
test("every part on screen, face by face, has a hint in both languages", async ({ page, browser }) => {
  test.setTimeout(240_000);
  const fresh = await browser.newPage();
  await fresh.goto("/");
  await fresh.waitForTimeout(1500);
  await grab(fresh);
  await tryDo(() => fresh.locator('[data-mjolnir="welcome-start"]').click({ timeout: 2000 }));
  await grab(fresh);
  await fresh.close();
  await page.addInitScript(() => localStorage.setItem("mjolnir.welcomed", "1"));
  await page.goto("/");
  await expect(page.locator('[data-mjolnir="loops-track-name"]').first()).toBeVisible();
  page.setDefaultTimeout(3000);
  await grab(page);
  const face = (f: string) => page.locator('[data-mjolnir="face"]', { hasText: new RegExp(`^${f}$`) }).click();
  for (const b of ["screen-key", "screen-tempo"]) { await tryDo(() => page.locator(`[data-mjolnir="${b}"]`).click({ timeout: 2000 })); await grab(page); await page.keyboard.press("Escape"); }
  await tryDo(async () => { await page.locator('[data-mjolnir="loops-cell"]').first().click({ button: "right" }); await grab(page); await page.keyboard.press("Escape"); });
  await tryDo(async () => { await page.locator('[data-mjolnir="loops-row"]').first().click({ button: "right" }); await grab(page); await page.keyboard.press("Escape"); });
  await tryDo(async () => { await page.locator('[data-mjolnir="loops-add-track"]').click(); await grab(page); await page.keyboard.press("Escape"); });
  await tryDo(async () => { await page.locator('[data-mjolnir="tools-tuner"]').click(); await grab(page); await page.locator('[data-mjolnir="tuner-close"]').click(); });
  await tryDo(async () => { await page.locator('[data-mjolnir="punch"]').click(); await grab(page); await page.locator('[data-mjolnir="punch"]').click(); });
  // tracks: drums then melodic
  for (const t of [0, 3]) {
    await face("loops");
    await page.locator(`[data-mjolnir="loops-cell"][data-filled][data-track="${t}"]`).first().dblclick({ timeout: 5000 });
    await page.waitForTimeout(400); await grab(page);
    for (const b of ["loop-bars", "loop-edit", "note-length", "chords", "surface-pads", "surface-keys", "loop-tools-more"]) {
      await tryDo(async () => { await page.locator(`[data-mjolnir="${b}"]`).first().click({ timeout: 1500 }); await page.waitForTimeout(150); await grab(page); await page.keyboard.press("Escape"); });
    }
    await tryDo(async () => { await page.locator('[data-slot="step"][aria-pressed="true"]').first().click({ button: "right", timeout: 1500 }); await grab(page); });
    await tryDo(async () => { await page.locator('[data-slot="roll-note"]').first().click({ timeout: 1500 }); await grab(page); });
    await tryDo(async () => { await page.locator('[data-mjolnir="pane-sound"]').click({ timeout: 1500 }); await grab(page); });
    await tryDo(async () => { await page.locator('[data-mjolnir="sound-shelf"]').last().click({ timeout: 1500 }); await grab(page); });
    await tryDo(async () => { await page.locator('[data-mjolnir="track-section"]').click({ timeout: 1500 }); await grab(page); await page.keyboard.press("Escape"); });
    await tryDo(async () => { await page.locator('[data-mjolnir="start-from-loop"], [data-mjolnir="loop-shelf"]').first().click({ timeout: 1500 }); await grab(page); await page.keyboard.press("Escape"); });
    await tryDo(() => page.locator('[data-mjolnir="track-back"]').click({ timeout: 1500 }));
  }
  await face("timeline"); await grab(page);
  await tryDo(async () => { await page.locator('[data-mjolnir="song-more"]').click(); await grab(page); });
  await tryDo(async () => { await page.locator('[data-mjolnir="song-export"]').click(); await grab(page); await page.keyboard.press("Escape"); });
  await face("mix"); await grab(page);
  await tryDo(async () => { await page.locator('[data-mjolnir="mix-more"]').first().click(); await grab(page); });
  await tryDo(async () => { await page.locator('[data-mjolnir="mix-notes"]').click(); await page.waitForTimeout(500); await grab(page); });
  await face("set"); await grab(page);
  await tryDo(async () => { await page.locator('[data-mjolnir="setup-key"]').click(); await grab(page); });
  await tryDo(async () => { await page.locator('[data-mjolnir="set-remove"]').first().click(); await grab(page); await page.locator('[data-mjolnir="set-keep"]').click(); });
  await page.keyboard.press("?"); await grab(page);
  // every name seen has a hint, in both languages
  const missing: string[] = [];
  for (const n of [...names].sort()) {
    const h = await page.evaluate((n) => (window as unknown as { mjolnir: { hint: (n: string) => { en: string; es: string } | null } }).mjolnir.hint(n), n);
    if (!h?.en || !h?.es) missing.push(n);
  }
  expect(names.size).toBeGreaterThan(120);
  expect(missing, "parts on screen with no hint").toEqual([]);
});

test("in hint mode a touch on a pad says what it does and plays nothing", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("mjolnir.welcomed", "1"));
  await page.goto("/");
  await page.locator('[data-mjolnir="loops-cell"][data-filled][data-track="0"]').first().dblclick();
  const pad = page.locator('[data-mjolnir="pad"]').first();
  await expect(pad).toBeVisible();
  const line = page.locator('[data-mjolnir="status-sentence"]');
  await page.locator('[data-mjolnir="hint-mode"]').click();
  await expect(line).toContainText("hints:");
  await pad.dispatchEvent("pointerdown", { pointerId: 1 });
  await expect(line).toContainText("higher is harder");
  await expect(pad).not.toHaveAttribute("data-lit", /.*/);
  await pad.dispatchEvent("pointerup", { pointerId: 1 });
  // leaving the mode gives every gesture back
  await page.locator('[data-mjolnir="hint-mode"]').click();
  await pad.dispatchEvent("pointerdown", { pointerId: 1 });
  await expect(pad).toHaveAttribute("data-lit", "");
  await pad.dispatchEvent("pointerup", { pointerId: 1 });
});

test("the mouse over a part says what it does on the status line", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("mjolnir.welcomed", "1"));
  await page.goto("/");
  await page.locator('[data-mjolnir="transport-play"]').hover();
  await expect(page.locator('[data-mjolnir="status-sentence"]')).toHaveText("play or stop · space");
});

test("the help sheet keeps the keys and gains the nine words", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("mjolnir.welcomed", "1"));
  await page.goto("/");
  await expect(page.locator('[data-mjolnir="loops-track-name"]').first()).toBeVisible();
  await page.keyboard.press("?");
  await expect(page.locator('[data-mjolnir="help-word"]')).toHaveCount(9);
  await expect(page.locator('[data-mjolnir="help-word"][data-word="swing"]')).toContainText("every other step");
  await expect(page.locator('[data-mjolnir="help"]')).toContainText("ctrl z");
});
