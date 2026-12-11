import { test } from "node:test";
import { existsSync, readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { CUSTOM, FIRST_PAINT, PICKER_MODES, cardOn, choiceLabel, customReads, pickerCards, pickerMode, withCustom, schemesIn, withMode, SCHEME_KEY, THEME_CHOICE, choiceModes, followScheme, keepChoice, loadChoice, paint, paintOf, readChoice, saveChoice, SCHEME_MODES, schemeModes, SCHEME_ORDER, SCHEMES, applyScheme, clearScheme, contrast, interfaceTokens, paletteOf, resolveScheme, schemeTokens } from "./schemes.ts";

test("every scheme has the modes it offers; lofisons comes first, the picture's and your own last", () => {
  assert.equal(SCHEME_ORDER[0], "lofisons");
  assert.deepEqual(SCHEME_ORDER.slice(-2), ["picture", "custom"]);
  for (const [name, s] of Object.entries(SCHEMES)) {
    assert.ok(s.light || s.dark, name);
    for (const mode of ["light", "dark"].filter((m) => s[m])) {
      assert.match(s[mode].paper, /^#[0-9a-f]{6}$/, `${name} ${mode} paper`);
      assert.equal(s[mode].bands.length, 5, `${name} ${mode}: five bands`);
    }
  }
  assert.deepEqual(SCHEME_MODES, ["light", "dark", "amoled"]);
});

test("lofisons is the theme itself: paper in light, ultramarine in dark", () => {
  assert.equal(resolveScheme("lofisons", "light").paper, "#f8ebd5");
  assert.equal(resolveScheme("lofisons", "dark").paper, "#2119c4");
  assert.equal(resolveScheme("lofisons", "dark").ink, "#fbf1e2");
});

test("every scheme's ink reads on its paper (4.5 : 1 at least)", () => {
  for (const name of Object.keys(SCHEMES))
    for (const mode of SCHEME_MODES) {
      const s = resolveScheme(name, mode);
      assert.ok(contrast(s.paper, s.ink) >= 4.5, `${name} ${mode}: ${contrast(s.paper, s.ink).toFixed(2)}`);
    }
  assert.ok(contrast("#000000", "#ffffff") > 20.9);
});

test("amoled is monochrome's black; a scheme without one gives its dark", () => {
  assert.equal(resolveScheme("monochrome", "amoled").paper, "#000000");
  assert.deepEqual(resolveScheme("nord", "amoled"), { ...resolveScheme("nord", "dark"), name: "nord:amoled" });
  assert.equal(resolveScheme("nope", "light").paper, resolveScheme("lofisons", "light").paper, "an unknown name is lofisons");
});

test("your own scheme is made from three colours; the accent is its first band and its red", () => {
  const s = resolveScheme("custom", "light", { custom: { paper: "#ffffff", ink: "#000000", accent: "#ff0000" } });
  assert.equal(s.paper, "#ffffff");
  assert.equal(s.ink, "#000000");
  assert.equal(s.bands[0], "#ff0000");
  assert.equal(s.bands[4], "#ff0000");
  assert.equal(resolveScheme("custom", "dark").paper, CUSTOM.paper, "your own is the same in either mode");
});

test("a picture's palette: its lightest colour the paper, its darkest the ink, its reddest the red", () => {
  const px = [];
  const put = (rgb, n) => { for (let i = 0; i < n; i++) px.push(...rgb, 255); };
  put([250, 248, 240], 400);
  put([20, 20, 30], 300);
  put([220, 30, 30], 120);
  put([30, 120, 220], 120);
  put([40, 180, 70], 120);
  const p = paletteOf(Uint8ClampedArray.from(px));
  assert.equal(p.light.paper, "#faf8f0");
  assert.equal(p.light.ink, "#14141e");
  assert.equal(p.dark.paper, "#14141e");
  assert.equal(p.light.bands[4], "#dc1e1e");
  assert.equal(resolveScheme("picture", "dark", { picture: p }).paper, "#14141e");
  assert.equal(paletteOf(new Uint8ClampedArray(8)).light.paper, SCHEMES.lofisons.light.paper, "a clear picture: lofisons");
});

test("a scheme as the theme's tokens, for a canvas or a sheet", () => {
  const t = schemeTokens(resolveScheme("dracula", "dark"));
  assert.equal(t.background, "#282a36");
  assert.equal(t.foreground, "#f8f8f2");
  assert.equal(t["ink-rgb"], "248 248 242");
  assert.equal(t.peach, "#ff79c6");
  assert.equal(t["band-red"], "#ff5555");
  assert.equal(t["color-scheme"], "dark");
});

test("soft paper is Chordination's light print, soft carbon its dark twin: grained, coloured, never monochrome", () => {
  const paper = resolveScheme("softpaper", "light");
  const carbon = resolveScheme("softcarbon", "dark");
  assert.equal(paper.paper, "#f8ebd5", "lofisounds' sand paper, as Chordination prints it");
  assert.equal(paper.ink, "#2e2e2e", "Chordination's dark grey ink");
  for (const s of [paper, carbon]) {
    assert.ok(s.grain, `${s.name}: the paper's grain`);
    // the bands are ultramarine's, softened: coloured, but quieter than lofisons' own
    const chroma = (h) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); return Math.max(...c) - Math.min(...c); };
    const own = SCHEMES.lofisons.light.bands;
    s.bands.forEach((b, i) => {
      assert.ok(chroma(b) > 30, `${s.name} band ${i} is a colour`);
      assert.ok(chroma(b) < chroma(own[i]), `${s.name} band ${i} is softer than lofisons'`);
    });
  }
  // dark but not black: a rest for the eyes, and its ink not glaring white
  assert.ok(contrast(carbon.paper, "#000000") > 1.3);
  assert.ok(contrast(carbon.paper, carbon.ink) < 13);
  assert.ok(schemeTokens(carbon).paper.startsWith("url("), "the grain as the theme's --paper");
  // each made for one light alone: soft paper only light, soft carbon only dark
  assert.deepEqual(schemeModes("softpaper"), ["light"]);
  assert.deepEqual(schemeModes("softcarbon"), ["dark", "amoled"]);
  assert.deepEqual(schemeModes("nord"), SCHEME_MODES);
  assert.equal(resolveScheme("softpaper", "dark").paper, paper.paper, "asked for a dark, soft paper stays itself");
  assert.equal(resolveScheme("softcarbon", "light").paper, carbon.paper, "and soft carbon too");
});

// the theme sheet is lofisounds' own: in an app's copy of core/ it is not beside it, and this test is lofisounds'
const themeSheet = new URL("../../templates/shared/theme-plain.css", import.meta.url);
test("a scheme paints the interface: every colour token the theme sheet defines, and keys that read", { skip: !existsSync(themeSheet) && "the theme sheet is lofisounds' own" }, () => {
  const sheet = readFileSync(themeSheet, "utf8");
  const light = sheet.slice(sheet.indexOf("/* tokens:light */"), sheet.indexOf("/* /tokens:light */"));
  const colours = [...light.matchAll(/--([\w-]+):\s*(oklch|\d)/g)].map((m) => m[1])
    .filter((n) => !["info", "info-foreground", "success", "success-foreground", "warning", "warning-foreground", "led-lit", "radius"].includes(n));
  for (const name of SCHEME_ORDER)
    for (const mode of SCHEME_MODES) {
      const t = interfaceTokens(resolveScheme(name, mode));
      for (const c of colours) assert.ok(t[c], `${name} ${mode}: --${c}`);
      // a pressed key is the ink negative: the paper on the ink must read
      if (name !== "picture" && name !== "custom") assert.ok(contrast(t.primary, t["primary-foreground"]) >= 4.5, `${name} ${mode} key`);
    }
});

test("applyScheme sets the tokens and the theme's class; clearScheme takes them off", () => {
  const props = new Map();
  const classes = new Set();
  const el = {
    style: { setProperty: (k, v) => props.set(k, v), removeProperty: (k) => props.delete(k) },
    classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)) },
  };
  applyScheme(el, resolveScheme("gruvbox", "dark"));
  assert.equal(props.get("--background"), "#282828");
  assert.equal(props.get("color-scheme"), "dark");
  assert.ok(classes.has("dark") && !classes.has("light"));
  applyScheme(el, resolveScheme("softpaper", "light"));
  assert.ok(classes.has("light") && !classes.has("dark"));
  assert.ok(props.get("--paper").startsWith("url("));
  clearScheme(el);
  assert.equal(props.size, 0);
});

// ---- 2.0.5: the user's choice

const fakeEl = () => {
  const props = new Map();
  const classes = new Set();
  return { props, classes, style: { setProperty: (k, v) => props.set(k, v), removeProperty: (k) => props.delete(k) }, classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)) } };
};
const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };

test("a picker offers the system first where a scheme has both lights, amoled only where it has its own", () => {
  assert.deepEqual(choiceModes("lofisons"), ["system", "light", "dark"]);
  assert.deepEqual(choiceModes("monochrome"), ["system", "light", "dark", "amoled"]);
  assert.deepEqual(choiceModes("softpaper"), ["light"]);
  assert.deepEqual(choiceModes("softcarbon"), ["dark"]);
});

test("a kept choice is made sound: lofisons following the system by default; the picture's and your own only with their colours", () => {
  assert.deepEqual(readChoice(null), THEME_CHOICE);
  assert.deepEqual(readChoice({ scheme: "custom", mode: "dark" }), { scheme: "lofisons", mode: "dark" }, "your own without its colours");
  assert.deepEqual(readChoice({ scheme: "picture" }), THEME_CHOICE, "the picture's without a picture");
  assert.deepEqual(readChoice({ scheme: "softpaper", mode: "system" }), { scheme: "softpaper", mode: "light" });
  assert.deepEqual(readChoice({ scheme: "nord", mode: "amoled" }), { scheme: "nord", mode: "system" });
});

const PIC = paletteOf(new Uint8ClampedArray([250, 245, 230, 255, 20, 20, 30, 255, 200, 40, 40, 255, 40, 120, 200, 255]));
const MINE = { paper: "#1d2021", ink: "#ebdbb2", accent: "#fb4934" };

test("the picture's and your own paint the interface too, kept with their colours", () => {
  assert.deepEqual(choiceModes("picture"), ["system", "light", "dark"]);
  assert.deepEqual(choiceModes("custom", { custom: MINE }), ["dark"], "your own is in the light its paper is");
  assert.deepEqual(choiceModes("custom", { custom: { ...MINE, paper: "#fbf1c7", ink: "#3c3836" } }), ["light"]);
  const mine = readChoice({ scheme: "custom", mode: "system", custom: MINE });
  assert.deepEqual(mine, { scheme: "custom", mode: "dark", custom: MINE });
  assert.equal(paintOf(mine, false).tokens.background, "#1d2021");
  assert.equal(paintOf(mine, false).dark, true);
  assert.deepEqual(readChoice({ scheme: "custom", custom: { paper: "red" } }).scheme, "lofisons", "colours that are not #rrggbb");
  const pic = readChoice({ scheme: "picture", mode: "system", picture: PIC });
  assert.equal(pic.scheme, "picture");
  assert.equal(paintOf(pic, true).tokens.background, PIC.dark.paper);
  assert.equal(paintOf(pic, false).tokens.background, PIC.light.paper);
  // another scheme chosen, the picture and your colours are kept for coming back
  assert.deepEqual(readChoice({ scheme: "nord", mode: "dark", custom: MINE }).custom, MINE);
  const store = memory();
  saveChoice(pic, store);
  assert.deepEqual(loadChoice(store), pic);
});

test("lofisons paints with the theme's own sheet; another scheme with its tokens, in the system's light or a held one", () => {
  assert.deepEqual(paintOf(THEME_CHOICE, true), { dark: true, tokens: null });
  assert.deepEqual(paintOf({ scheme: "lofisons", mode: "light" }, true), { dark: false, tokens: null });
  const nord = paintOf({ scheme: "nord", mode: "system" }, false);
  assert.equal(nord.dark, false);
  assert.equal(nord.tokens.background, "#eceff4");
  assert.equal(paintOf({ scheme: "nord", mode: "system" }, true).tokens.background, "#2e3440");
  assert.equal(paintOf({ scheme: "monochrome", mode: "amoled" }, false).tokens.background, "#000000");
  assert.equal(paintOf({ scheme: "softcarbon", mode: "dark" }, false).dark, true, "a held dark holds whatever the system");
});

test("paint sets the class and the tokens, and going back to lofisons takes every token off", () => {
  const el = fakeEl();
  paint(el, paintOf({ scheme: "gruvbox", mode: "dark" }, false));
  assert.equal(el.props.get("--background"), "#282828");
  assert.ok(el.classes.has("dark"));
  paint(el, paintOf(THEME_CHOICE, false));
  assert.deepEqual([...el.props.keys()], ["color-scheme"]);
  assert.equal(el.props.get("color-scheme"), "light");
  assert.ok(el.classes.has("light") && !el.classes.has("dark"));
});

test("the first frame paints what was kept, as the module would, before any module loads", () => {
  const store = memory();
  saveChoice({ scheme: "dracula", mode: "system" }, store);
  assert.deepEqual(loadChoice(store), { scheme: "dracula", mode: "system" });
  assert.deepEqual(JSON.parse(store.getItem(SCHEME_KEY)), keepChoice({ scheme: "dracula", mode: "system" }));
  for (const dark of [false, true]) {
    const el = fakeEl();
    const run = new Function("document", "matchMedia", "localStorage", FIRST_PAINT);
    run({ documentElement: el }, () => ({ matches: dark }), store);
    const want = fakeEl();
    paint(want, paintOf({ scheme: "dracula", mode: "system" }, dark));
    assert.deepEqual([...el.props], [...want.props], `first frame, ${dark ? "dark" : "light"}`);
    assert.deepEqual([...el.classes], [...want.classes]);
  }
  const bare = fakeEl();
  new Function("document", "matchMedia", "localStorage", FIRST_PAINT)({ documentElement: bare }, () => ({ matches: true }), memory());
  assert.ok(bare.classes.has("dark") && bare.props.size === 1, "nothing kept: the system's class alone");
});

test("followScheme paints now, again when the system changes, and keeps a new choice", () => {
  const el = fakeEl();
  const store = memory();
  const listeners = new Set();
  const media = { matches: false, addEventListener: (_, f) => listeners.add(f), removeEventListener: (_, f) => listeners.delete(f) };
  globalThis.localStorage = store;
  try {
    const s = followScheme(el, { scheme: "nord", mode: "system" }, { media });
    assert.equal(el.props.get("--background"), "#eceff4");
    media.matches = true;
    listeners.forEach((f) => f());
    assert.equal(el.props.get("--background"), "#2e3440");
    s.set({ scheme: "softpaper", mode: "system" });
    assert.deepEqual(s.get(), { scheme: "softpaper", mode: "light" });
    assert.deepEqual(loadChoice(store), { scheme: "softpaper", mode: "light" });
    assert.ok(el.classes.has("light"));
    s.stop();
    assert.equal(listeners.size, 0);
  } finally {
    delete globalThis.localStorage;
  }
});

test("a scheme shades a drawn thing (a knob's face) in its own paper and ink, never ultramarine", () => {
  const t = interfaceTokens(resolveScheme("gruvbox", "dark"));
  assert.match(t.shade, /^#[0-9a-f]{6}$/);
  assert.ok(contrast(t.shade, "#282828") > 1.2 && contrast(t.shade, "#282828") < contrast("#ebdbb2", "#282828"), "between its paper and its ink");
});

test("a store that cannot be touched (a sandboxed frame) gives the default, and keeping does nothing", () => {
  Object.defineProperty(globalThis, "localStorage", { configurable: true, get() { throw new Error("SecurityError"); } });
  try {
    assert.deepEqual(loadChoice(), THEME_CHOICE);
    assert.doesNotThrow(() => saveChoice({ scheme: "nord", mode: "dark" }));
  } finally {
    delete globalThis.localStorage;
  }
});

test("a picker lists, under each light, only the schemes printed in it: soft paper never in the dark, soft carbon never in the light", () => {
  const light = schemesIn("light");
  const dark = schemesIn("dark");
  const system = schemesIn("system");
  assert.ok(light.includes("softpaper") && !light.includes("softcarbon"));
  assert.ok(dark.includes("softcarbon") && !dark.includes("softpaper"));
  assert.ok(!system.includes("softpaper") && !system.includes("softcarbon"), "a scheme of one light cannot follow the system");
  assert.deepEqual(schemesIn("amoled"), ["monochrome"]);
  assert.equal(light[0], "lofisons");
  assert.ok(schemesIn("light", { picture: true }).includes("picture") && !light.includes("picture"), "the picture's once there is one");
  assert.ok(schemesIn("dark", { custom: { paper: "#1d2021", ink: "#ebdbb2", accent: "#fb4934" } }).includes("custom"));
  assert.ok(!schemesIn("light", { custom: { paper: "#1d2021", ink: "#ebdbb2", accent: "#fb4934" } }).includes("custom"));
});

test("a light picked that the scheme lacks moves to its pair, or to lofisons", () => {
  assert.deepEqual(withMode({ scheme: "softpaper", mode: "light" }, "dark"), { scheme: "softcarbon", mode: "dark" });
  assert.deepEqual(withMode({ scheme: "softcarbon", mode: "dark" }, "light"), { scheme: "softpaper", mode: "light" });
  assert.deepEqual(withMode({ scheme: "softpaper", mode: "light" }, "system"), { scheme: "lofisons", mode: "system" });
  assert.deepEqual(withMode({ scheme: "nord", mode: "dark" }, "light"), { scheme: "nord", mode: "light" });
  assert.deepEqual(withMode({ scheme: "nord", mode: "dark" }, "amoled"), { scheme: "monochrome", mode: "amoled" });
});

// ---- 2.0.8: the picker as every app shows it

test("the picker's lights are the system's, light and dark: AMOLED is a dark, a card after Monochrome", () => {
  assert.deepEqual(PICKER_MODES, ["system", "light", "dark"]);
  const dark = pickerCards({ scheme: "lofisons", mode: "dark" }, "dark").map((c) => c.id);
  assert.equal(dark[dark.indexOf("monochrome") + 1], "amoled");
  assert.ok(dark.includes("softcarbon") && !dark.includes("softpaper"));
  const light = pickerCards({ scheme: "lofisons", mode: "light" }, "light").map((c) => c.id);
  assert.ok(light.includes("softpaper") && !light.includes("amoled") && !light.includes("softcarbon"));
  const system = pickerCards({ scheme: "lofisons", mode: "system" }, "system").map((c) => c.id);
  assert.ok(!system.includes("softpaper") && !system.includes("softcarbon") && !system.includes("amoled"));
  const amoled = { scheme: "monochrome", mode: "amoled" };
  assert.equal(pickerMode(amoled), "dark");
  const cards = pickerCards(amoled, "dark");
  assert.deepEqual(cards.filter((c) => cardOn(c, amoled)).map((c) => c.id), ["amoled"]);
  assert.deepEqual(cards.find((c) => c.id === "amoled").choice, { scheme: "monochrome", mode: "amoled" });
  assert.equal(choiceLabel(amoled), "Monochrome AMOLED");
});

test("your own is a card once made, under any light; the picture's only where an app offers pictures", () => {
  assert.ok(!pickerCards(THEME_CHOICE, "system").some((c) => c.id === "custom"), "not made yet: no card");
  const own = withCustom(THEME_CHOICE, { paper: "#101820" , ink: "#f0e6d2", accent: "#e0a040" });
  assert.equal(own.scheme, "custom");
  assert.equal(own.mode, "dark", "painted in the light its paper is");
  for (const m of PICKER_MODES) assert.ok(pickerCards(own, m).some((c) => c.id === "custom"), m);
  assert.equal(choiceLabel(own), "Your own");
  const picture = paletteOf(Uint8ClampedArray.from([250, 248, 240, 255, 20, 20, 30, 255, 220, 30, 30, 255]));
  const withPicture = { scheme: "picture", mode: "light", picture };
  assert.ok(!pickerCards(withPicture, "light").some((c) => c.id === "picture"), "an app without pictures: no card");
  assert.ok(pickerCards(withPicture, "light", { pictures: true }).some((c) => c.id === "picture"));
  assert.equal(customReads({ paper: "#ffffff", ink: "#000000", accent: "#ff0000" }).reads, true);
  assert.equal(customReads({ paper: "#ffffff", ink: "#eeeeee", accent: "#ff0000" }).reads, false);
});
