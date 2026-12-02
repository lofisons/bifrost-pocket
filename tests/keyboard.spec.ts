// Every part a hand can reach, a keyboard reaches too: on each face, every
// element that takes the focus has a name (`data-mjolnir`, on it or on the
// part it belongs to) and a label, and the ring around it shows for the
// keyboard only.
import { expect, test, type Page } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("mjolnir.welcomed", "1"));
  await page.goto("/");
  await expect(page.locator('[data-mjolnir="loops-track-name"]').first()).toBeVisible();
});

/** What takes the focus on screen, and what is missing a name or a label. */
const audit = (page: Page) =>
  page.evaluate(() => {
    const focusable = [...document.querySelectorAll<HTMLElement>("button, input, select, textarea, [tabindex]")].filter((e) => {
      if (e.tabIndex < 0 || (e as HTMLButtonElement).disabled) return false;
      const r = e.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== "hidden";
    });
    const what = (e: HTMLElement) => `${e.tagName.toLowerCase()}${e.className ? "." + String(e.className).split(" ")[0] : ""} "${(e.getAttribute("aria-label") ?? e.textContent ?? "").trim().slice(0, 24)}"`;
    // a part drawn by a library (a knob's range input) is named on its root
    const named = (e: HTMLElement) => e.hasAttribute("data-mjolnir") || !!e.closest("[data-slot]")?.closest("[data-mjolnir]");
    const labelled = (e: HTMLElement) => {
      const id = e.getAttribute("aria-labelledby");
      return !!(e.getAttribute("aria-label")?.trim() || (id && document.getElementById(id)?.textContent?.trim()) || e.textContent?.trim() || e.getAttribute("title"));
    };
    return {
      count: focusable.length,
      unnamed: focusable.filter((e) => !named(e)).map(what),
      unlabelled: focusable.filter((e) => !labelled(e)).map(what),
    };
  });

const ring = (page: Page) => page.evaluate(() => getComputedStyle(document.activeElement!).outlineStyle);

for (const face of ["loops", "timeline", "mix", "set", "track"]) {
  test(`the ${face} face: every part is named, labelled and reached by keyboard`, async ({ page }) => {
    if (face === "track") await page.locator('[data-mjolnir="loops-cell"][data-filled]').first().dblclick();
    else await page.locator('[data-mjolnir="face"]', { hasText: new RegExp(`^${face}$`) }).click();
    await page.waitForTimeout(300);
    const a = await audit(page);
    expect(a.count).toBeGreaterThan(3);
    expect(a.unnamed, "focusable and unnamed").toEqual([]);
    expect(a.unlabelled, "focusable and unlabelled").toEqual([]);
    // the keyboard walks somewhere new at each Tab, and the ring shows
    await page.locator("body").click({ position: { x: 1, y: 1 } });
    const seen = new Set<string>();
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press("Tab");
      const at = await page.evaluate(() => {
        const e = document.activeElement as HTMLElement;
        return e === document.body ? "" : `${e.getAttribute("data-mjolnir") ?? e.closest("[data-mjolnir]")?.getAttribute("data-mjolnir")}:${e.getBoundingClientRect().x}:${e.getBoundingClientRect().y}`;
      });
      expect(at).not.toBe("");
      seen.add(at);
      expect(await ring(page)).not.toBe("none");
    }
    expect(seen.size).toBeGreaterThan(3);
  });
}

test("a press by the pointer leaves no ring", async ({ page }) => {
  await page.locator('[data-mjolnir="face"]', { hasText: /^mix$/ }).click();
  const mute = page.locator('[data-mjolnir="mix-mute"]').first();
  await mute.click();
  await expect(mute).toBeFocused();
  expect(await ring(page)).toBe("none");
});
