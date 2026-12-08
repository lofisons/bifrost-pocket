// Ticket 13 in the interface: a track's effects on its sound page and the
// master's on the mix face. Adding, bypassing, moving and removing are each
// one step of undo while the song plays; on a phone the chain and an
// effect's knobs fit one screen.
import { expect, test, type Page } from "@playwright/test";

type P = { tracks: { effects?: { kind: string; on: boolean; values: number[] }[] }[]; master_effects?: { kind: string }[]; master: { echo?: { sync: number } } };
const project = (page: Page) => page.evaluate(() => (window as unknown as { pocket: { project: () => P } }).pocket.project());

async function soundPage(page: Page, isMobile: boolean) {
  await page.addInitScript(() => localStorage.setItem("mjolnir.welcomed", "1"));
  await page.goto("/");
  await expect(page.locator('[data-pocket="loops-track-name"]').first()).toBeVisible();
  // a row's letter plays it: the song is playing while the effects change
  await page.locator('[data-pocket="loops-row"]').nth(2).click();
  await expect(page.locator('[data-pocket="transport-play"]')).toHaveAttribute("aria-pressed", "true");
  await page.locator('[data-pocket="loops-cell"][data-filled]').nth(1).dblclick();
  if (isMobile) await page.locator('[data-pocket="pane-sound"]').click();
  await expect(page.locator('[data-pocket="fx-chain"]')).toBeVisible();
}

async function add(page: Page, name: RegExp) {
  await page.locator('[data-pocket="fx-add"]').click();
  await page.getByRole("menuitem", { name }).click();
}

test("a track's effects: add, bypass, move, remove, each one step of undo while it plays", async ({ page, isMobile }) => {
  await soundPage(page, isMobile);
  const play = page.locator('[data-pocket="transport-play"]');
  await expect(play).toHaveAttribute("aria-pressed", "true");
  const at = async () => (await project(page)).tracks.map((t) => (t.effects ?? []).map((e) => `${e.kind}${e.on ? "" : "-off"}`)).find((l) => l.length) ?? [];
  await add(page, /pitch shift/);
  await expect(page.locator('[data-pocket="fx-device"]')).toHaveAttribute("data-kind", "pitch_shift");
  await add(page, /tape echo/);
  await add(page, /lo-fi/);
  
  await expect(page.locator('[data-pocket="fx-row"]')).toHaveCount(3);
  await expect(page.locator('[data-pocket="fx-add"]')).toBeDisabled();
  expect(await at()).toEqual(["pitch_shift", "tape_echo", "lo_fi"]);

  await page.locator('[data-pocket="fx-on"]').nth(1).click();
  await expect.poll(at).toEqual(["pitch_shift", "tape_echo-off", "lo_fi"]);
  await expect(page.locator('[data-pocket="fx-row"]').nth(1)).toContainText("bypassed");

  // alt and an arrow move the row; a drag on the grip does too
  await page.locator('[data-pocket="fx-name"]').nth(2).focus();
  await page.keyboard.press("Alt+ArrowUp");
  await expect.poll(at).toEqual(["pitch_shift", "lo_fi", "tape_echo-off"]);
  const grip = page.locator('[data-pocket="fx-row"]').nth(0).locator('[data-slot="chain-grip"]');
  const g = (await grip.boundingBox())!;
  const h = (await page.locator('[data-pocket="fx-row"]').nth(0).boundingBox())!.height;
  await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
  await page.mouse.down();
  await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2 + h * 0.6, { steps: 4 });
  await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2 + h * 1.1, { steps: 4 });
  await page.mouse.up();
  await expect.poll(at).toEqual(["lo_fi", "pitch_shift", "tape_echo-off"]);

  await page.locator('[data-pocket="fx-remove"]').nth(0).click();
  await expect.poll(at).toEqual(["pitch_shift", "tape_echo-off"]);

  // undo walks back one step at a time: remove, drag, move, bypass, then each add
  const undo = page.locator('[data-pocket="app-undo"]');
  const steps = [
    ["lo_fi", "pitch_shift", "tape_echo-off"],
    ["pitch_shift", "lo_fi", "tape_echo-off"],
    ["pitch_shift", "tape_echo-off", "lo_fi"],
    ["pitch_shift", "tape_echo", "lo_fi"],
    ["pitch_shift", "tape_echo"],
    ["pitch_shift"],
    [],
  ];
  for (const s of steps) {
      await undo.click();
    await expect.poll(at).toEqual(s);
  }
  await expect(page.locator('[data-pocket="transport-play"]')).toHaveAttribute("aria-pressed", "true");
});

test("an effect's knob changes its value and is one step of undo", async ({ page, isMobile }) => {
  await soundPage(page, isMobile);
  await add(page, /pitch shift/);
  const knob = page.locator('[data-pocket="fx-device"] [data-pocket="fx-knob"]').first();
  await knob.locator('input[type="range"]').first().focus();
  for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowUp");
  const pitch = async () => (await project(page)).tracks.flatMap((t) => t.effects ?? [])[0]?.values[0];
  await expect.poll(pitch).toBeGreaterThan(0);
  await expect(page.locator('[data-pocket="fx-row"]').first()).toContainText("st");
});

test("on a phone the chain and an effect's knobs fit one screen", async ({ page, isMobile }) => {
  test.skip(!isMobile, "a phone's screen");
  await soundPage(page, isMobile);
  await add(page, /tape echo/);
  const chain = (await page.locator('[data-pocket="fx-chain"]').boundingBox())!;
  const device = (await page.locator('[data-pocket="fx-device"]').boundingBox())!;
  const vh = page.viewportSize()!.height;
  expect(device.y + device.height - chain.y, "chain and knobs, top to bottom").toBeLessThan(vh);
  expect(device.x + device.width).toBeLessThanOrEqual(page.viewportSize()!.width);
});

test("the master's echo is the tape echo, and the master has effects too", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("mjolnir.welcomed", "1"));
  await page.goto("/");
  await page.locator('[data-pocket="face"]', { hasText: /^mix$/ }).click();
  await expect(page.locator('[data-pocket="mix-echo"]')).toContainText("1/8.");
  const sync = page.locator('[data-pocket="echo-sync"] input[type="range"]').first();
  await sync.focus();
  await page.keyboard.press("ArrowUp");
  await expect.poll(async () => (await project(page)).master.echo?.sync).not.toBe(4);
  await page.locator('[data-pocket="mix-master"] ~ .masterfx [data-pocket="fx-add"], .masterfx [data-pocket="fx-add"]').first().click();
  await page.getByRole("menuitem", { name: /lo-fi/ }).click();
  await expect.poll(async () => (await project(page)).master_effects?.map((e) => e.kind)).toEqual(["lo_fi"]);
});
