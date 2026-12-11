import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { FIRST_PAINT, saveChoice, loadChoice, paletteOf, pickerMode, pickerCards, cardOn } from "../components/lofisounds/core/schemes.ts";

const themeJs = readFileSync(new URL("../../public/theme.js", import.meta.url), "utf8");

/** A page's head as theme.js meets it: <html>, the two theme-color metas, the store and the system's light. */
function page(systemDark, kept = {}) {
  const props = {};
  const classes = new Set();
  const metas = [{ content: "paper" }, { content: "ultramarine" }];
  const store = { ...kept };
  const localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => (store[k] = v) };
  const root = {
    style: { setProperty: (n, v) => (props[n] = v), removeProperty: (n) => delete props[n] },
    classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)), contains: (c) => classes.has(c) },
  };
  const document = { documentElement: root, querySelectorAll: () => metas };
  const matchMedia = () => ({ matches: systemDark });
  return { props, classes, metas, store, localStorage, context: { document, matchMedia, localStorage } };
}

test("theme.js paints the first frame with lofisounds' FIRST_PAINT as it is", () => {
  assert.ok(themeJs.includes(FIRST_PAINT), "copy FIRST_PAINT from components/lofisounds/core/schemes.ts into ui/public/theme.js");
});

test("with nothing kept, the first frame is lofisons' theme in the system's light or dark", () => {
  for (const dark of [false, true]) {
    const p = page(dark);
    runInNewContext(themeJs, p.context);
    assert.equal(p.classes.has("dark"), dark);
    assert.equal(p.classes.has("light"), !dark);
    assert.equal(p.props["--background"], undefined, "lofisons is the sheet's own");
    assert.equal(p.props["--shade"], undefined);
    assert.deepEqual(p.metas.map((m) => m.content), ["paper", "ultramarine"]);
  }
});

test("a scheme chosen on this device paints the first frame, and the browser's bar, in its ground", () => {
  const kept = page(false);
  saveChoice({ scheme: "gruvbox", mode: "system" }, kept.localStorage);
  assert.deepEqual(loadChoice(kept.localStorage), { scheme: "gruvbox", mode: "system" });

  const dark = page(true, kept.store);
  runInNewContext(themeJs, dark.context);
  assert.ok(dark.classes.has("dark"));
  assert.equal(dark.props["--background"], "#282828");
  assert.deepEqual(dark.metas.map((m) => m.content), ["#282828", "#282828"]);
  assert.equal(dark.props["--shade"], "#534f46", "a knob cap's shade in the scheme's ink and paper");

  const light = page(false, kept.store);
  runInNewContext(themeJs, light.context);
  assert.ok(light.classes.has("light"));
  assert.notEqual(light.props["--background"], "#282828");
  assert.equal(light.metas[0].content, light.props["--background"]);
});

test("a scheme of one light alone holds it whatever the system says", () => {
  const kept = page(true);
  saveChoice({ scheme: "softpaper", mode: "system" }, kept.localStorage);
  assert.equal(loadChoice(kept.localStorage).mode, "light");
  const p = page(true, kept.store);
  runInNewContext(themeJs, p.context);
  assert.ok(p.classes.has("light") && !p.classes.has("dark"));
});

test("your own colours are kept with the choice and paint the first frame (2.0.6)", () => {
  const kept = page(false);
  const custom = { paper: "#102030", ink: "#f0e0d0", accent: "#ff8800" };
  saveChoice({ scheme: "custom", mode: "system", custom }, kept.localStorage);
  assert.deepEqual(loadChoice(kept.localStorage).custom, custom);
  const p = page(false, kept.store);
  runInNewContext(themeJs, p.context);
  assert.equal(p.props["--background"], "#102030");
  assert.ok(p.classes.has("dark"), "a dark paper paints in the dark");
});

test("a picture's scheme kept from 2.0.6 still loads and paints the first frame in either light (no picture is asked for since 2.0.8)", () => {
  // a picture of a pale sky over a deep green field
  const rgba = [];
  for (let i = 0; i < 48 * 48; i++) rgba.push(...(i < 48 * 24 ? [200, 225, 250, 255] : [20, 70, 30, 255]));
  const picture = paletteOf(rgba);
  const kept = page(false);
  saveChoice({ scheme: "picture", mode: "system", picture }, kept.localStorage);
  assert.equal(loadChoice(kept.localStorage).scheme, "picture");
  for (const dark of [false, true]) {
    const p = page(dark, kept.store);
    runInNewContext(themeJs, p.context);
    assert.equal(p.classes.has("dark"), dark);
    assert.equal(p.props["--background"], picture[dark ? "dark" : "light"].paper);
  }
});

test("a choice kept with the amoled light loads, and shows as the AMOLED card among the darks (2.0.8)", () => {
  const kept = page(true);
  saveChoice({ scheme: "monochrome", mode: "amoled" }, kept.localStorage);
  const choice = loadChoice(kept.localStorage);
  assert.equal(choice.mode, "amoled");
  assert.equal(pickerMode(choice), "dark");
  const on = pickerCards(choice, "dark").filter((c) => cardOn(c, choice)).map((c) => c.id);
  assert.deepEqual(on, ["amoled"]);
  const p = page(false, kept.store);
  runInNewContext(themeJs, p.context);
  assert.ok(p.classes.has("dark"));
  assert.equal(p.props["--background"], "#000000");
});
