// A song made in Bifrost, opened from a file: what plays, what is kept and
// not played, and the one sheet that says so.
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

const tab = (page: Page, name: string) => page.locator('[data-pocket="face"]', { hasText: new RegExp(`^${name}$`) }).click();

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("mjolnir.welcomed", "1"));
  await page.goto("/");
  await expect(page.locator('[data-pocket="loops-track-name"]').first()).toBeVisible();
});

async function open(page: Page, name: string) {
  await tab(page, "set");
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.locator('[data-pocket="set-open-file"]').click()]);
  await chooser.setFiles({ name, mimeType: "application/zip", buffer: readFileSync(`tests/fixtures/lf/${name}`) });
  // opened: its tracks are on the loops face
  await expect(page.locator('[data-pocket="loops-track-name"]', { hasText: /^vox$/ })).toBeVisible();
}

test("a song with four things bifrost pocket can't play says them once, a line each", async ({ page }) => {
  await open(page, "unplayed.lf");
  const sheet = page.getByRole("dialog", { name: "what does not play" });
  await expect(sheet).toBeVisible();
  await expect(sheet.locator('[data-pocket="notice-thing"]')).toHaveCount(4);
  await expect(sheet).toContainText("this song has 4 things bifrost pocket can't play:");
  await expect(sheet).toContainText("they are still in the file → open it in Bifrost to hear them");
  await page.locator('[data-pocket="notice-close"]').click();
  await expect(sheet).toHaveCount(0);
  // the rest is on the timeline: the stretched recording hatched, its reason its hint
  await tab(page, "timeline");
  await expect(page.locator('[data-pocket="song-audio-stretched"]')).toHaveCount(1);
  // the plugin's track: its name and its clip, greyed and hatched
  await expect(page.locator('[data-pocket="song-silent-plugin"]')).toHaveCount(2);
  // on its body: its right edge is the handle that changes its length
  await page.locator('[data-pocket="song-audio-stretched"]').hover({ position: { x: 6, y: 20 } });
  await expect(page.locator('[data-pocket="status-sentence"]')).toHaveText("sped, stretched or reversed: only Bifrost plays it");
});

test("the sheet is in Spanish too", async ({ page }) => {
  await page.evaluate(() => localStorage.setItem("mjolnir.lang.chosen", "es"));
  await page.reload();
  await expect(page.locator('[data-pocket="loops-track-name"]').first()).toBeVisible();
  await tab(page, "set");
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.locator('[data-pocket="set-open-file"]').click()]);
  await chooser.setFiles({ name: "unplayed.lf", mimeType: "application/zip", buffer: readFileSync("tests/fixtures/lf/unplayed.lf") });
  const sheet = page.getByRole("dialog", { name: "lo que no suena" });
  await expect(sheet).toContainText("esta canción tiene 4 cosas que bifrost pocket no toca:");
  await expect(sheet).toContainText("siguen en el archivo → ábrelo en Bifrost para oírlos");
});

test("a song that needs no notice opens without one, its recordings and markers on the timeline", async ({ page }) => {
  await open(page, "plays.lf");
  await tab(page, "timeline");
  await expect(page.locator('[data-pocket="song-audio-clip"]').first()).toBeVisible();
  await expect(page.locator('[data-pocket="song-clip-muted"]')).toHaveCount(1);
  await expect(page.locator(".wave").first()).toBeVisible();
  // its markers are named on the ruler
  await expect(page.locator('[data-slot="timeline-ruler"] [data-slot="timeline-section"]', { hasText: "drop" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("a project with no sections opens with its markers as the rows, a loop through two sections in both", async ({ page }) => {
  await open(page, "plays.lf");
  const rows = page.locator('[data-pocket="loops-row"]');
  await expect(rows.nth(0)).toHaveAttribute("aria-label", "section intro: play the row");
  await expect(rows.nth(1)).toHaveAttribute("aria-label", "section drop: play the row");
  // the kit and the keys play one loop each through the whole song: it is in both rows
  for (const track of [0, 1])
    for (const section of [0, 1]) {
      const cell = page.locator(`[data-pocket="loops-cell"][data-track="${track}"][data-section="${section}"]`);
      await expect(cell).toHaveAttribute("data-filled", "");
      await expect(cell).toHaveAttribute("data-loop", "0");
    }
  // the recordings' track is on the timeline, not in the grid
  await expect(page.locator('[data-pocket="loops-audio-cell"]')).toHaveCount(2);
  // the drop's row plays the kit's loop, lit in both rows; stepping in from the drop is in the drop
  const drop = page.locator('[data-pocket="loops-cell"][data-track="0"][data-section="1"]');
  await rows.nth(1).click();
  await expect(drop).toHaveAttribute("data-live", "", { timeout: 8000 });
  await expect(page.locator('[data-pocket="loops-cell"][data-track="0"][data-section="0"]')).toHaveAttribute("data-live", "");
  await expect(rows.nth(1)).toHaveAttribute("aria-pressed", "true");
  await drop.dblclick();
  await expect(page.locator('[data-pocket="track-section"]')).toHaveAttribute("aria-label", "section drop");
  await expect(page.locator('[data-pocket="track"]')).toBeVisible();
});
