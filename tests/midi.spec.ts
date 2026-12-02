// Controllers learned by hand, with two pretend devices in place of Web MIDI:
// `window.__midi(name, bytes)` is a message from one of them.
import { expect, test, type Page } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("mjolnir.welcomed", "1");
    const inputs = new Map<string, { name: string; onmidimessage: ((e: { data: Uint8Array }) => void) | null }>();
    for (const name of ["Knobs One", "Pads Two"]) inputs.set(name, { name, onmidimessage: null });
    const sent: number[][] = [];
    (window as unknown as Record<string, unknown>).__sent = sent;
    (window as unknown as Record<string, unknown>).__midi = (name: string, bytes: number[]) => inputs.get(name)!.onmidimessage?.({ data: new Uint8Array(bytes) });
    (navigator as unknown as Record<string, unknown>).requestMIDIAccess = async () => ({ inputs, onstatechange: null });
  });
  await page.goto("/");
  await expect(page.locator('[data-mjolnir="loops-track-name"]').first()).toBeVisible();
});

const midi = (page: Page, name: string, bytes: number[]) => page.evaluate(([n, b]) => (window as unknown as { __midi: (n: string, b: number[]) => void }).__midi(n as string, b as number[]), [name, bytes] as const);
const pan = (page: Page) => page.locator('[data-mjolnir="strip-pan"]').first();

async function learn(page: Page, part: ReturnType<Page["locator"]>) {
  await part.click({ button: "right" });
  await page.locator('[data-mjolnir="learn-menu"] [role="menuitem"]', { hasText: "learn" }).click();
}

test("a knob is learned, takes over without a jump, and is still learned after a restart", async ({ page, isMobile }) => {
  await page.locator('[data-mjolnir="face"]', { hasText: /^mix$/ }).click();
  // on a phone a strip's knobs are one touch further in
  if (isMobile) await page.getByRole("button", { name: /: pan, room, echo$/ }).first().click();
  const before = Number(await pan(page).getAttribute("data-value"));
  await learn(page, pan(page));
  await midi(page, "Knobs One", [0xb0, 21, 10]);
  await expect(page.locator('[data-mjolnir="status-sentence"]')).toContainText("strip-pan");
  // far below the value on screen: nothing moves yet
  await midi(page, "Knobs One", [0xb0, 21, 20]);
  expect(Number(await pan(page).getAttribute("data-value"))).toBeCloseTo(before, 2);
  // past it: from now on it follows
  await midi(page, "Knobs One", [0xb0, 21, 70]);
  await midi(page, "Knobs One", [0xb0, 21, 100]);
  await expect.poll(async () => Number(await pan(page).getAttribute("data-value"))).toBeGreaterThan(0.75);
  await page.reload();
  await expect(page.locator('[data-mjolnir="loops-track-name"]').first()).toBeVisible();
  await page.locator('[data-mjolnir="face"]', { hasText: /^mix$/ }).click();
  await page.locator('[data-mjolnir="face"]', { hasText: /^set$/ }).click();
  await expect(page.locator('[data-mjolnir="controller"]', { hasText: "knobs one" })).toContainText("1 learned");
  // the other controller learned nothing: its CC 21 goes on to the engine
  await expect(page.locator('[data-mjolnir="controller"]', { hasText: "pads two" })).toContainText("0 learned");
});

test("a note learned onto play starts and stops the song", async ({ page }) => {
  await learn(page, page.locator('[data-mjolnir="transport-play"]'));
  await midi(page, "Pads Two", [0x99, 40, 100]);
  await midi(page, "Pads Two", [0x89, 40, 0]);
  const playing = () => page.evaluate(() => (window as unknown as { mjolnir: { status: () => { playing: boolean } } }).mjolnir.status().playing);
  await midi(page, "Pads Two", [0x99, 40, 100]);
  await expect.poll(playing).toBe(true);
  await midi(page, "Pads Two", [0x99, 40, 100]);
  await expect.poll(playing).toBe(false);
  // the same note from the other controller is not bound there
  await page.locator('[data-mjolnir="face"]', { hasText: /^set$/ }).click();
  await expect(page.locator('[data-mjolnir="controller"]', { hasText: "knobs one" })).toContainText("0 learned");
});
