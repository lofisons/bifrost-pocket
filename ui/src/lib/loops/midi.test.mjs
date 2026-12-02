// The built-in MIDI loops, checked as data and as what they become in a song.
// Run with `pnpm test:unit`.
import { test } from "node:test"
import assert from "node:assert/strict"
import { MIDI_LOOPS, loopNamed, findLoops, placeLoop, chordsOf, GENRES, ROLES } from "./index.ts"
import { BEAT, LOW, HIGH, SCALES, emptyProject } from "./host.ts"
import { parseChord } from "./theory.ts"

const song = (change = {}) => ({ ...emptyProject("Test"), ...change })
const pitchClasses = (symbol) => {
  const chord = parseChord(symbol)
  return new Set(chord.tones.map((t) => (chord.root + t) % 12).concat([chord.bass]))
}
// The notes of a pattern sounding at a tick.
const sounding = (pattern, tick) => pattern.lanes.flatMap((lane) => lane.notes.filter((n) => n.start <= tick && tick < n.start + n.length).map(() => lane.pitch))

test("there are many loops, for every role, and drums for every genre asked for", () => {
  assert.ok(MIDI_LOOPS.length >= 150, `only ${MIDI_LOOPS.length} loops`)
  for (const role of ["drums", "chords", "bass", "arp", "lead"]) assert.ok(MIDI_LOOPS.filter((l) => l.tags.role === role).length >= 8, `few ${role} loops`)
  const wanted = ["boom bap", "lo-fi", "trap", "drill", "house", "techno", "drum and bass", "reggaeton", "funk", "rock", "pop", "punk", "post-punk", "metalcore", "post-hardcore", "hard rock", "shoegaze", "jazz", "bossa nova", "afrobeat", "essentials"]
  for (const genre of wanted) {
    const drums = MIDI_LOOPS.filter((l) => l.tags.genre === genre && l.tags.role === "drums")
    assert.ok(drums.length >= 3, `${genre} has ${drums.length} drum loops`)
    assert.ok(GENRES.includes(genre))
  }
  assert.deepEqual([...ROLES], ["drums", "chords", "bass", "arp", "lead"])
})

test("every loop is tagged, named once, and becomes a valid pattern inside its length", () => {
  const ids = new Set()
  for (const loop of MIDI_LOOPS) {
    assert.ok(!ids.has(loop.id), `${loop.id} twice`)
    ids.add(loop.id)
    const { tags } = loop
    assert.ok(loop.name && tags.genre && tags.role && tags.feel && tags.part, `${loop.id} is missing a tag`)
    assert.ok(tags.mood.length >= 1, `${loop.id} has no mood`)
    assert.ok(tags.bars >= 1 && tags.bars <= 8, `${loop.id} lasts ${tags.bars} bars`)
    assert.ok(tags.bpm[0] >= 40 && tags.bpm[0] < tags.bpm[1] && tags.bpm[1] <= 220, `${loop.id} bpm ${tags.bpm}`)
    const project = song({ beats: loop.meter })
    const { pattern } = placeLoop(loop, project)
    assert.equal(pattern.beats, tags.bars * loop.meter, `${loop.id} is ${pattern.beats} beats`)
    let count = 0
    for (const lane of pattern.lanes) {
      if (loop.tags.role === "drums") assert.ok(lane.drum, `${loop.id} has a lane of notes`)
      else assert.ok(lane.pitch >= LOW && lane.pitch <= HIGH)
      for (const n of lane.notes) {
        count++
        assert.ok(Number.isInteger(n.start) && Number.isInteger(n.length), `${loop.id}: ${n.start}+${n.length}`)
        assert.ok(n.start >= 0 && n.length > 0 && n.start + n.length <= pattern.beats * BEAT, `${loop.id}: a note at ${n.start} for ${n.length} runs out of ${pattern.beats * BEAT}`)
        assert.ok(n.level >= 1 && n.level <= 100 && n.repeat >= 1 && n.repeat <= 4, `${loop.id}: level ${n.level} repeat ${n.repeat}`)
      }
    }
    assert.ok(count > 0, `${loop.id} has no notes`)
  }
})

test("famous progressions resolve to their chords in any key, relative keys for the other mode", () => {
  const at = (id, root, scale) => chordsOf(loopNamed(id), { root, scale })
  assert.deepEqual(at("axis-chords", 4, "major"), ["E", "B", "C#m", "A"])
  assert.deepEqual(at("axis-chords", 9, "minor"), ["C", "G", "Am", "F"])
  assert.deepEqual(at("fifties-chords", 7, "major"), ["G", "Em", "C", "D"])
  assert.deepEqual(at("andalusian-chords", 2, "minor"), ["Dm", "C", "A#", "A"])
  assert.deepEqual(at("andalusian-chords", 0, "major"), ["Am", "G", "F", "E"])
  assert.deepEqual(at("two-five-one-chords", 10, "major"), ["Cm7", "F7", "A#maj7", "A#maj7"])
  assert.deepEqual(at("canon-chords", 2, "major"), ["D", "A", "Bm", "F#m", "G", "D", "G", "A"])
  assert.deepEqual(at("royal-road-chords", 5, "major"), ["A#maj7", "C7", "Am7", "Dm"])
  assert.deepEqual(at("sensitive-chords", 0, "major"), ["Am", "F", "C", "G"])
  assert.deepEqual(at("mixolydian-chords", 2, "major"), ["C", "G", "D", "D"])
  assert.deepEqual(at("epic-minor-chords", 9, "minor"), ["Am", "F", "C", "G"])
  assert.deepEqual(at("creep-chords", 7, "major"), ["G", "B", "C", "Cm"])
  assert.deepEqual(at("blues-a-chords", 9, "major"), ["A7", "A7", "A7", "A7", "D7", "D7"])
  assert.deepEqual(at("blues-b-chords", 9, "major"), ["A7", "A7", "E7", "D7", "A7", "E7"])
})

test("what a progression plays in each bar is its chord, in every key and either mode", () => {
  const chordLoops = MIDI_LOOPS.filter((l) => l.tags.role === "chords")
  for (const loop of chordLoops) {
    for (const scale of ["major", "minor"]) {
      for (let root = 0; root < 12; root++) {
        const project = song({ key: { root, scale } })
        const { pattern, chords } = placeLoop(loop, project)
        const perChord = (pattern.beats * BEAT) / chords.length
        chords.forEach((symbol, i) => {
          const want = pitchClasses(symbol)
          // Somewhere in the chord's span every note sounding is one of its tones, and its root sounds.
          const heard = new Set()
          for (let tick = i * perChord; tick < (i + 1) * perChord; tick += 6) for (const p of sounding(pattern, tick)) heard.add(p % 12)
          for (const pc of heard) assert.ok(want.has(pc), `${loop.id} in ${root} ${scale}: bar ${i + 1} (${symbol}) plays pitch class ${pc}`)
          assert.ok(heard.size >= Math.min(2, want.size), `${loop.id} in ${root} ${scale}: ${symbol} is hardly heard`)
        })
      }
    }
  }
})

test("bass lines play their chord's root on its downbeat, and leads stay in the key", () => {
  for (const loop of MIDI_LOOPS.filter((l) => l.tags.role === "bass")) {
    const project = song({ key: { root: 7, scale: "major" } })
    const { pattern, chords } = placeLoop(loop, project)
    const perChord = (pattern.beats * BEAT) / chords.length
    chords.forEach((symbol, i) => {
      const root = parseChord(symbol).bass
      const first = sounding(pattern, i * perChord)
      assert.ok(first.some((p) => p % 12 === root), `${loop.id}: ${symbol} at bar ${i + 1} starts on ${first}`)
    })
  }
  for (const loop of MIDI_LOOPS.filter((l) => l.tags.role === "lead" || l.tags.role === "arp")) {
    for (const key of [{ root: 3, scale: "minor" }, { root: 11, scale: "major" }]) {
      const { pattern, key: placed } = placeLoop(loop, song({ key }))
      const scale = SCALES[placed.scale]
      if (loop.tags.role === "arp") continue
      for (const lane of pattern.lanes) if (lane.notes.length) assert.ok(scale.includes((lane.pitch - placed.root + 120) % 12), `${loop.id}: ${lane.label} is out of ${placed.root} ${placed.scale}`)
    }
  }
})

test("a loop is placed in the song's time signature where it can be, and says so where it cannot", () => {
  const groove = loopNamed("rock-main")
  const three = placeLoop(groove, song({ beats: 3 }))
  assert.equal(three.pattern.beats, groove.tags.bars * 3)
  assert.match(three.said, /4\/4.*3\/4/)
  const two = placeLoop(groove, song({ beats: 2 }))
  assert.equal(two.pattern.beats, groove.tags.bars * 4, "a bar of 4/4 is two bars of 2/4, kept whole")
  const six = loopNamed("essentials-six-eight")
  const placed = placeLoop(six, song({ beats: 4 }))
  assert.equal(placed.pattern.beats, six.tags.bars * 3)
  assert.match(placed.said, /6\/8/)
  // Chords follow the song's bar, whatever it is: a chord to each bar of 3/4.
  const chords = placeLoop(loopNamed("axis-chords"), song({ beats: 3 }))
  assert.equal(chords.pattern.beats, 4 * 3)
  assert.match(placeLoop(loopNamed("trap-main"), song({ bpm: 90 })).said, /meant for 130–160 BPM/)
})

test("loops are found by words, genre and role", () => {
  assert.ok(findLoops({ genre: "metalcore", role: "drums" }).some((l) => /blast/i.test(l.name)))
  assert.ok(findLoops({ genre: "metalcore", role: "drums" }).some((l) => /breakdown/i.test(l.name)))
  assert.ok(findLoops({ query: "double kick" }).length >= 1)
  assert.ok(findLoops({ query: "four on the floor" }).some((l) => l.tags.genre === "essentials"))
  const lofi = findLoops({ query: "lofi" })
  assert.ok(lofi.length >= 6 && lofi.every((l) => l.tags.genre === "lo-fi" || /lo-?fi/i.test(`${l.name} ${l.tags.mood.join(" ")}`)))
  assert.equal(findLoops({ genre: "jazz", role: "chords" }).every((l) => l.tags.genre === "jazz"), true)
  assert.deepEqual(findLoops({ query: "nothing like this" }), [])
})
