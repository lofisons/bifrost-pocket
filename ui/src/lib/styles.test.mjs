import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { STYLES } from "./styles.ts";
import { loopNamed } from "./loops/index.ts";
import { place } from "./loops/place.ts";

const model = readFileSync(new URL("../../../crates/sounds/src/model.rs", import.meta.url), "utf8");
const variants = (name) => {
  const body = model.slice(model.indexOf(`pub enum ${name}`));
  return body.slice(body.indexOf("{") + 1, body.indexOf("}")).split("\n").map((l) => l.trim()).filter((l) => /^[A-Z]\w*,?$/.test(l)).map((l) => l.replace(",", "").replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase());
};

test("eleven styles, after empty, each with what it names", () => {
  assert.equal(STYLES.length, 11);
  const kits = variants("DrumKitId");
  const presets = variants("SynthPreset");
  for (const s of STYLES) {
    assert.ok(kits.includes(s.kit), `${s.id}: kit ${s.kit} (${kits})`);
    const loop = loopNamed(s.loop);
    assert.ok(loop && loop.tags.role === "drums", `${s.id}: loop ${s.loop}`);
    const p = place(loop, { beats: 4, unit: 4, root: s.root, scale: s.scale, bpm: s.bpm });
    assert.ok(p.fits && p.notes.length > 0, `${s.id}: its beat places`);
    assert.ok(s.bpm >= loop.tags.bpm[0] && s.bpm <= loop.tags.bpm[1], `${s.id}: ${s.bpm} BPM is in its loop's range ${loop.tags.bpm}`);
    for (const sound of [s.bass, s.keys]) assert.ok(presets.includes(sound.preset), `${s.id}: ${sound.preset}`);
    assert.ok(s.en && s.es);
  }
});
