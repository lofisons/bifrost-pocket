// Pictures of every face, light and dark, at each size, for a person to look
// at: `SHOTS=1 pnpm test:ui -g look` writes them to tests/shots/. The desk
// project takes them at 1280, 1440 and 1920 wide; the two sheets (help and
// export) are pictured after the faces.
import { expect, test } from "@playwright/test";

const FACES = ["loops", "track", "sound", "timeline", "mix", "set"] as const;

for (const scheme of ["light", "dark"] as const) {
  test(`look: every face in ${scheme}`, async ({ page, isMobile }, info) => {
    test.skip(!process.env.SHOTS, "pictures only when asked for");
    await page.emulateMedia({ colorScheme: scheme });
    await page.addInitScript(() => localStorage.setItem("mjolnir.welcomed", "1"));
    const widths = info.project.name === "desk" ? [1280, 1440, 1920] : [0];
    for (const width of widths) {
    if (width) await page.setViewportSize({ width, height: 800 });
    const at = (what: string) => `tests/shots/${info.project.name}${width && width !== 1280 ? `-${width}` : ""}-${scheme}-${what}.png`;
    await page.goto("/");
    await expect(page.locator('[data-mjolnir="loops-track-name"]').first()).toBeVisible();
    for (const face of FACES) {
      if (face === "track") await page.locator('[data-mjolnir="loops-cell"][data-filled]').nth(1).dblclick();
      else if (face === "sound") {
        if (isMobile) await page.locator('[data-mjolnir="pane-sound"]').click();
      } else {
        if (face === "timeline") await page.locator('[data-mjolnir="track-back"]').click().catch(() => {});
        await page.locator('[data-mjolnir="face"]', { hasText: new RegExp(`^${face}$`) }).click();
      }
      await page.waitForTimeout(400);
      await page.screenshot({ path: at(face) });
    }
    await page.locator('[data-mjolnir="face"]', { hasText: /^timeline$/ }).click();
    await page.locator('[data-mjolnir="song-export"]').click();
    await expect(page.locator('[data-mjolnir="export-go"]')).toBeVisible();
    await page.waitForTimeout(300);
    await page.screenshot({ path: at("export") });
    await page.locator('[data-mjolnir="export-close"]').click();
    await page.keyboard.press("?");
    await expect(page.locator('[data-mjolnir="help-words"]')).toBeVisible();
    await page.waitForTimeout(300);
    await page.screenshot({ path: at("help") });
    }
  });
}
