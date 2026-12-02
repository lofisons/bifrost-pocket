// Pictures of every face, light and dark, at each size, for a person to look
// at: `SHOTS=1 pnpm test:ui -g look` writes them to tests/shots/.
import { expect, test } from "@playwright/test";

const FACES = ["loops", "track", "sound", "timeline", "mix", "set"] as const;

for (const scheme of ["light", "dark"] as const) {
  test(`look: every face in ${scheme}`, async ({ page, isMobile }, info) => {
    test.skip(!process.env.SHOTS, "pictures only when asked for");
    await page.emulateMedia({ colorScheme: scheme });
    await page.addInitScript(() => localStorage.setItem("mjolnir.welcomed", "1"));
    await page.goto("/");
    await expect(page.locator(".th .tname").first()).toBeVisible();
    for (const face of FACES) {
      if (face === "track") await page.locator(".cell.filled").nth(1).dblclick();
      else if (face === "sound") {
        if (isMobile) await page.getByRole("tab", { name: "sound" }).click();
      } else {
        if (face === "timeline") await page.locator(".back").click().catch(() => {});
        await page.locator(".bar .tab", { hasText: new RegExp(`^${face}$`) }).click();
      }
      await page.waitForTimeout(400);
      await page.screenshot({ path: `tests/shots/${info.project.name}-${scheme}-${face}.png` });
    }
  });
}
