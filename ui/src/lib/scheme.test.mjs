import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { FIRST_PAINT, saveChoice, loadChoice } from "../components/lofisounds/core/schemes.ts";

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
