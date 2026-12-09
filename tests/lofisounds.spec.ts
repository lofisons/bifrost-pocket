// lofisounds' checks on every face and sheet: nothing round but a knob, a LED
// or a radio (2.0: round as it is in the world), no text under 10px, a key as
// tall as a row (32, or 40 under a finger), the switch square and on the right
// when on.
import { expect, test, type Page } from "@playwright/test";

const FACES = ["loops", "track", "sound", "timeline", "mix", "set"] as const;

async function audit(page: Page, where: string) {
  // a dialog or a menu grows in from 0.96 (lofisounds' motion): measure once it has arrived
  await page.waitForFunction(() => !document.querySelector("[data-starting-style], [data-ending-style]") && document.getAnimations().every((a) => a.playState !== "running"));
  await page.waitForTimeout(250);
  const found = await page.evaluate(() => {
    const round = [...document.querySelectorAll("*")]
      .filter((e) => parseFloat(getComputedStyle(e).borderTopLeftRadius) > 0 && !e.closest(".lofi-knob,.lofi-led,[data-slot=led],[data-slot=knob-thumb],[data-slot=radio],[data-slot=radio-group-item],[data-slot=radio-input]"))
      .map((e) => e.outerHTML.slice(0, 80));
    const small = [...document.querySelectorAll("body *")]
      .filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()) && (e as HTMLElement).offsetParent !== null)
      .filter((e) => parseFloat(getComputedStyle(e).fontSize) < 10)
      .map((e) => `${getComputedStyle(e).fontSize} ${e.outerHTML.slice(0, 80)}`);
    const row = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--row")) || (matchMedia("(pointer: coarse)").matches ? 40 : 32);
    const keys = [...document.querySelectorAll('[data-slot="button"][data-size="default"], [data-slot="toggle"][data-size="default"]')]
      .filter((e) => (e as HTMLElement).offsetParent !== null)
      // a surface's cells and lane heads are as tall as their grid: not keys
      .filter((e) => !e.matches('[data-pocket="loops-cell"], [data-pocket="loops-row"], [data-pocket="punch-key"], [data-pocket="song-track"]'))
      // keys of one choice share one outline: the row is the group's, round the keys (2.0)
      .filter((e) => Math.round(e.getBoundingClientRect().height) !== row && !(e.parentElement?.matches('[data-slot="toggle-group"]') && Math.round(e.parentElement.getBoundingClientRect().height) === row))
      .map((e) => `${Math.round(e.getBoundingClientRect().height)} ${e.outerHTML.slice(0, 80)}`);
    return { round, small, keys, row };
  });
  expect(found.round, `${where}: round corners`).toEqual([]);
  expect(found.small, `${where}: text under 10px`).toEqual([]);
  expect(found.keys, `${where}: keys not ${found.row} tall`).toEqual([]);
}

test("lofisounds: square, legible, a row tall, on every face", async ({ page, isMobile }) => {
  await page.goto("/");
  await expect(page.locator('[data-pocket="welcome"]')).toBeVisible();
  await audit(page, "welcome");
  await page.evaluate(() => localStorage.setItem("mjolnir.welcomed", "1"));
  await page.goto("/");
  await expect(page.locator('[data-pocket="loops-track-name"]').first()).toBeVisible();
  for (const face of FACES) {
    if (face === "track") await page.locator('[data-pocket="loops-cell"][data-filled]').nth(1).dblclick();
    else if (face === "sound") {
      if (isMobile) await page.locator('[data-pocket="pane-sound"]').click();
    } else {
      if (face === "timeline") await page.locator('[data-pocket="track-back"]').click().catch(() => {});
      await page.locator('[data-pocket="face"]', { hasText: new RegExp(`^${face}$`) }).click();
    }
    await page.waitForTimeout(250);
    await audit(page, face);
  }
  await page.locator('[data-pocket="face"]', { hasText: /^set$/ }).click();
  const sw = page.locator('[data-slot="switch"]').first();
  const box = await sw.boundingBox();
  const thumb = sw.locator('[data-slot="switch-thumb"]');
  const before = await thumb.boundingBox();
  const was = await sw.getAttribute("aria-checked");
  await sw.click();
  await expect(sw).not.toHaveAttribute("aria-checked", was!);
  await page.waitForTimeout(300);
  const after = await thumb.boundingBox();
  const on = (await sw.getAttribute("aria-checked")) === "true";
  expect(Math.abs(after!.x - before!.x)).toBeGreaterThan(4);
  const right = after!.x + after!.width / 2 > box!.x + box!.width / 2;
  expect(right, "the thumb is on the right exactly when on").toBe(on);
  await sw.click();
  await page.locator('[data-pocket="face"]', { hasText: /^timeline$/ }).click();
  await page.locator('[data-pocket="song-export"]').click();
  await expect(page.locator('[data-pocket="export-go"]')).toBeVisible();
  await audit(page, "export");
  await page.locator('[data-pocket="export-close"]').click();
  await page.keyboard.press("?");
  await expect(page.locator('[data-pocket="help-words"]')).toBeVisible();
  await audit(page, "help");
});

test("lofisounds: a knob with its value shown reads it in the same place while turned", async ({ page, isMobile }) => {
  test.skip(isMobile, "turned with a pointer here; a finger turns it the same way");
  await page.addInitScript(() => localStorage.setItem("mjolnir.welcomed", "1"));
  await page.goto("/");
  await page.locator('[data-pocket="face"]', { hasText: /^mix$/ }).click();
  const knob = page.locator('.lofi-knob:has(.lofi-knob-at-rest)', { has: page.locator('[data-pocket="strip-room"]') }).first();
  const fallback = page.locator(".lofi-knob:has(.lofi-knob-at-rest)").first();
  const k = (await knob.count()) ? knob : fallback;
  const rest = k.locator(".lofi-knob-at-rest");
  const readout = k.locator('[data-slot="knob-value"]');
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  const was = await rest.boundingBox();
  const root = await k.boundingBox();
  const thumb = await k.locator('[data-slot="knob-thumb"], [role="slider"]').first().boundingBox();
  await page.mouse.move(thumb!.x + thumb!.width / 2, thumb!.y + thumb!.height / 2);
  await page.mouse.down();
  const seen: { x: number; y: number; text: string }[] = [];
  for (let i = 1; i <= 6; i++) {
    await page.mouse.move(thumb!.x + thumb!.width / 2, thumb!.y + thumb!.height / 2 - i * 8);
    await page.waitForTimeout(50);
    await expect(readout).toHaveCSS("opacity", "1");
    const b = (await readout.boundingBox())!;
    seen.push({ x: b.x + b.width / 2, y: b.y + b.height / 2, text: (await readout.textContent()) ?? "" });
  }
  await page.mouse.up();
  const now = await rest.boundingBox();
  // the value at rest does not move, and the readout sits on it, every step
  expect(Math.abs(now!.y - was!.y)).toBeLessThan(0.5);
  const mid = root!.x + root!.width / 2;
  expect(Math.abs((await k.boundingBox())!.x - root!.x), "the knob does not move").toBeLessThan(0.5);
  for (const s of seen) {
    expect(Math.abs(s.y - (was!.y + was!.height / 2))).toBeLessThan(2);
    expect(Math.abs(s.x - mid)).toBeLessThan(1);
  }
  expect(new Set(seen.map((s) => s.text)).size, "the value changed while turned").toBeGreaterThan(1);
  console.log("knob readout while turned:", JSON.stringify(seen.map((s) => [s.text, Math.round(s.x * 10) / 10, Math.round(s.y * 10) / 10])), "at rest:", JSON.stringify([Math.round(mid * 10) / 10, Math.round((was!.y + was!.height / 2) * 10) / 10]));
});
