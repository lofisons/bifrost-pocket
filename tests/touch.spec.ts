// On a touch screen nothing a finger must hit is under 40 high, and nothing
// is written under 10 px. Every face is visited.
import { expect, test, type Page } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("mjolnir.welcomed", "1"));
  await page.goto("/");
  await expect(page.locator('[data-mjolnir="loops-track-name"]').first()).toBeVisible();
});

async function measure(page: Page) {
  return page.evaluate(() => {
    const small: string[] = [];
    const tiny: string[] = [];
    const seen = (e: Element) => {
      const r = e.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return null;
      const s = getComputedStyle(e);
      if (s.visibility === "hidden" || s.display === "none" || Number(s.opacity) === 0) return null;
      if (r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) return null;
      return r;
    };
    const name = (e: Element) => `${e.tagName.toLowerCase()}.${[...e.classList].join(".")}[${e.getAttribute("aria-label") ?? e.textContent?.trim().slice(0, 16)}]`;
    for (const e of document.querySelectorAll("button, [role=button], [role=slider], input:not([type=range]), select, a[href], [role=tab], [role=option], [role=menuitem], [data-slot=knob], [data-slot=fader]")) {
      // a note in the roll is as high as the roll's row: the roll is a surface with a scale of its own
      if (e.closest('[data-mjolnir="roll"]')) continue;
      // a box with its word beside it is hit by the whole row (lofisounds' Choice)
      const r = seen(e.closest('[data-slot="choice"]') ?? e);
      if (r && r.height < 39.5) small.push(`${name(e)} ${Math.round(r.width)}x${Math.round(r.height)}`);
    }
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent?.trim()) continue;
      const el = n.parentElement!;
      if (!seen(el)) continue;
      const px = parseFloat(getComputedStyle(el).fontSize);
      if (px < 10) tiny.push(`${name(el)} ${px}px`);
    }
    return { small: [...new Set(small)], tiny: [...new Set(tiny)] };
  });
}

const FACES = ["loops", "timeline", "mix", "set"];

for (const face of FACES) {
  test(`the ${face} face is made for a thumb`, async ({ page, hasTouch }) => {
    await page.locator('[data-mjolnir="face"]', { hasText: new RegExp(`^${face}$`) }).click();
    await page.waitForTimeout(300);
    const { small, tiny } = await measure(page);
    expect(tiny, "text under 10 px").toEqual([]);
    if (hasTouch) expect(small, "targets under 40 high").toEqual([]);
  });
}

test("inside a track is made for a thumb", async ({ page, hasTouch }) => {
  await page.locator('[data-mjolnir="loops-cell"][data-filled]').first().dblclick();
  await expect(page.locator('[data-mjolnir="track"]')).toBeVisible();
  await page.waitForTimeout(300);
  const { small, tiny } = await measure(page);
  expect(tiny, "text under 10 px").toEqual([]);
  if (hasTouch) expect(small, "targets under 40 high").toEqual([]);
});

test("a track's sound and the help are made for a thumb", async ({ page, hasTouch, isMobile }) => {
  await page.locator('[data-mjolnir="loops-cell"][data-filled]').nth(1).dblclick();
  if (isMobile) await page.locator('[data-mjolnir="pane-sound"]').click();
  await page.waitForTimeout(300);
  let { small, tiny } = await measure(page);
  expect(tiny, "text under 10 px").toEqual([]);
  if (hasTouch) expect(small, "targets under 40 high in the sound").toEqual([]);
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("mjolnir-menu", { detail: "help" })));
  await page.waitForTimeout(300);
  ({ small, tiny } = await measure(page));
  expect(tiny, "text under 10 px").toEqual([]);
  if (hasTouch) expect(small, "targets under 40 high in the help").toEqual([]);
});
