// Every part named in the source has a hint in English and Spanish, and no
// hint is longer than twelve words in English. (The live app's names, knobs
// and lists included, are walked by tests/hints.spec.ts.)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { HINTS, WORDS, hintFor } from "./hints.ts";

const src = new URL("..", import.meta.url).pathname;
const files = [];
const walk = (dir) => {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory() && e.name !== "lofisounds") walk(p);
    else if (e.name.endsWith(".tsx")) files.push(p);
  }
};
walk(src);

/** The names written in the source: on an element, on a kit part, on a surface. */
const named = () => {
  const out = new Set();
  for (const f of files) {
    const s = readFileSync(f, "utf8");
    for (const m of s.matchAll(/data-mjolnir="([a-z0-9-]+)"/g)) out.add(m[1]);
    for (const m of s.matchAll(/"data-mjolnir": "([a-z0-9-]+)"/g)) out.add(m[1]);
    for (const m of s.matchAll(/<(?:Knob|Fader|Toggle|Hold|List|Sheet|Menu)\b[^>]*?\bname="([a-z0-9-]+)"/gs)) out.add(m[1]);
    for (const m of s.matchAll(/<List\b[^>]*?\bname="([a-z0-9-]+)"/gs)) out.add(`${m[1]}-item`);
    for (const m of s.matchAll(/<Sheet\b[^>]*?\bname="([a-z0-9-]+)"/gs)) out.add(`${m[1]}-veil`);
    for (const m of s.matchAll(/<Waveform\b[^>]*?\bname="([a-z0-9-]+)"/gs)) out.add(m[1]).add(`${m[1]}-handle`);
    for (const m of s.matchAll(/<Plot\b[^>]*?\bname="([a-z0-9-]+)"/gs)) out.add(m[1]).add(`${m[1]}-band`);
    for (const m of s.matchAll(/<Reduction\b[^>]*?\bname="([a-z0-9-]+)"/gs)) out.add(m[1]);
  }
  return out;
};

test("every part named in the source has a hint in both languages", () => {
  const names = named();
  assert.ok(names.size > 150, `only ${names.size} names found`);
  const missing = [...names].filter((n) => !HINTS[n]?.en || !HINTS[n]?.es);
  assert.deepEqual(missing, []);
});

test("no hint is longer than twelve words in English", () => {
  const long = Object.entries(HINTS).filter(([, h]) => h.en.replace(/·/g, " ").split(/\s+/).filter(Boolean).length > 12);
  assert.deepEqual(long.map(([n]) => n), []);
});

test("a part's hint in the language on screen", () => {
  assert.equal(hintFor("transport-play", "en"), "play or stop · space");
  assert.equal(hintFor("transport-play", "es"), "reproduce o para · espacio");
  assert.equal(hintFor("nothing-like-this", "en"), "");
});

test("the nine music words, a sentence each in both languages", () => {
  assert.deepEqual(
    WORDS.map((w) => w.word.en).sort(),
    ["bar", "beat", "chord", "key", "loop", "scale", "section", "swing", "tempo"],
  );
  for (const w of WORDS) assert.ok(w.says.en.endsWith(".") && w.says.es.endsWith("."), w.word.en);
});
