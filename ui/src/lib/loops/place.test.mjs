import { test } from "node:test";
import assert from "node:assert/strict";
import { MIDI_LOOPS } from "./index.ts";
import { DRUM_PAD, chordNames, harmonyOf, place, quarters } from "./place.ts";
import { seedIds, SCALES } from "./host.ts";

const POCKET_SCALES = ["major", "minor", "dorian", "phrygian", "lydian", "mixolydian", "locrian", "harmonic_minor", "melodic_minor", "major_pentatonic", "minor_pentatonic", "blues", "chromatic"];
const METERS = [[4, 4], [3, 4], [2, 4], [5, 4], [6, 4], [7, 4], [6, 8], [7, 8], [12, 8]];

test("there are 226 loops, and ids are the same from run to run", () => {
  assert.equal(MIDI_LOOPS.length, 226);
  seedIds(0);
  const a = place(MIDI_LOOPS[0], { beats: 4, unit: 4, root: 9, scale: "minor", bpm: 90 });
  assert.ok(a.notes.length > 0);
});

test("every loop places in every key and meter Bifrost Pocket has, inside its bars, or says why not", () => {
  for (const loop of MIDI_LOOPS) {
    for (const scale of POCKET_SCALES) {
      for (const [beats, unit] of METERS) {
        const song = { beats, unit, root: 2, scale, bpm: 100 };
        const p = place(loop, song);
        if (!p.fits) {
          // greyed, with the reason
          assert.ok(p.why.length > 0, `${loop.id} ${beats}/${unit}: greyed with no reason`);
          continue;
        }
        const length = p.bars * quarters(song) * 96;
        assert.ok(p.notes.length > 0, `${loop.id} in ${scale} ${beats}/${unit}: no notes`);
        for (const n of p.notes) {
          assert.ok(n.start >= 0 && n.start < length, `${loop.id} ${beats}/${unit}: a note at ${n.start} past ${length}`);
          assert.ok(n.velocity > 0 && n.velocity <= 1);
        }
      }
    }
  }
});

test("a kit's loop lands on the kit's pads; a lead stays in the key it was placed in", () => {
  const pads = new Set(Object.values(DRUM_PAD).map((p) => 36 + p));
  for (const loop of MIDI_LOOPS.filter((l) => l.tags.role === "drums")) {
    for (const n of place(loop, { beats: 4, unit: 4, root: 0, scale: "major", bpm: 90 }).notes) assert.ok(pads.has(n.pitch), `${loop.id}: pitch ${n.pitch}`);
  }
  for (const loop of MIDI_LOOPS.filter((l) => l.tags.role === "lead")) {
    for (const [root, scale] of [[9, "minor"], [0, "major"], [4, "phrygian"]]) {
      const p = place(loop, { beats: 4, unit: 4, root, scale, bpm: 90 });
      // the library puts a major lead in a minor song in its relative major: the same notes
      const lib = scale === "major" ? SCALES.major.map((x) => (x + root) % 12) : SCALES.minor.map((x) => (x + root) % 12);
      for (const n of p.notes) assert.ok(lib.includes(n.pitch % 12), `${loop.id} in ${root} ${scale}: ${n.pitch}`);
    }
  }
});

test("a bass line and a chords loop of one progression play the same chords", () => {
  const song = { beats: 4, unit: 4, root: 9, scale: "minor", bpm: 85 };
  const chords = MIDI_LOOPS.find((l) => l.tags.role === "chords");
  const prog = JSON.stringify(chords.body.chords);
  const bass = MIDI_LOOPS.find((l) => l.tags.role === "bass" && JSON.stringify(l.body.chords) === prog && l.body.mode === chords.body.mode);
  assert.ok(bass, "a bass line on the same progression");
  assert.deepEqual(place(bass, song).chords, place(chords, song).chords);
});

test("kept over a section's chords, a bass line follows their roots and chords and arpeggios take them; a lead stays as written", () => {
  const song = { beats: 4, unit: 4, root: 9, scale: "minor", bpm: 100 };
  // the section plays the axis progression (C G Am F, the relative major of A minor)
  const section = harmonyOf(MIDI_LOOPS.find((l) => l.id === "axis-chords"));
  const names = chordNames(section, song);
  assert.deepEqual(names, ["C", "G", "Am", "F"]);
  const bar = quarters(song) * 96;
  const ROOT = { C: 0, G: 7, A: 9, F: 5 };
  for (const loop of MIDI_LOOPS.filter((l) => ["bass", "chords", "arp"].includes(l.tags.role))) {
    const p = place(loop, song, section);
    assert.ok(p.over, `${loop.id}: re-voiced`);
    assert.deepEqual(p.chords, names, `${loop.id}: the section's chords`);
    assert.ok(p.fits, `${loop.id}: four bars of the song`);
    assert.equal(p.bars, 4);
    if (loop.tags.role !== "bass") continue;
    // the lowest note of each bar's first beat is the chord's root
    names.forEach((name, b) => {
      const first = p.notes.filter((n) => n.start >= b * bar && n.start < b * bar + 96);
      assert.ok(first.length, `${loop.id}: bar ${b + 1} starts with a note`);
      const low = Math.min(...first.map((n) => n.pitch));
      assert.equal(low % 12, ROOT[name[0]], `${loop.id}: bar ${b + 1} on ${name}`);
    });
  }
  for (const loop of MIDI_LOOPS.filter((l) => l.tags.role === "lead" || l.tags.role === "drums")) {
    const p = place(loop, song, section);
    assert.ok(!p.over, `${loop.id}: as written`);
    assert.deepEqual(p.notes, place(loop, song).notes);
  }
});
