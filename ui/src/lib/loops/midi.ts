// What a MIDI loop is, and how one becomes a pattern of a song.
//
// A loop is written once, as data, and placed in whatever song it is used
// in: drums as step strings per lane; harmony (chords, bass lines,
// arpeggios) as a progression of chords by degree, played in a style; a
// lead as degrees of the scale. Degrees are counted from the loop's tonic,
// so the reference key is only where it was written: placed, it is in the
// song's key, and a progression in major put in a minor song goes to the
// relative major (and the other way round), so its chords are the key's own.

import { meterName } from "./host.ts"
import { BEAT, FINEST, GRIDS, HIGH, LOW, drumPattern, melodicPattern, note, type DrumKey, type Key, type Note, type Pattern, type Project } from "./host.ts"
import { parseChord, type Chord } from "./theory.ts"

export const ROLES = ["drums", "chords", "bass", "arp", "lead"] as const
export type Role = (typeof ROLES)[number]

// What the loop is for, and how it is found: its genre, what it plays,
// its feel, what part of a song it is (a main groove, a variation, a fill,
// an intro or a half-time section), how many bars it lasts in its own
// time signature, the tempos it is meant for, and its moods.
export type LoopTags = { genre: string; role: Role; feel: string; part: string; bars: number; bpm: [number, number]; mood: string[] }

// Drums: a step string per lane over the whole loop, bars apart by "|".
// Each lane has as many steps to a bar as it is written with: sixteen are
// sixteenths of a bar of 4/4, twelve eighth-note triplets, thirty-two
// thirty-seconds. X is an accent, x a hit, o a ghost note; r, t and q are a
// hit played two, three or four times inside its step (a roll); - holds
// the hit before it a step longer; . is a rest.
export type DrumBody = { kind: "drums"; lanes: Partial<Record<DrumKey, string>> }

// Harmony: a chord to a bar, or several to a bar apart by spaces, each by
// degree counted on the major scale from the tonic: I, ii7, bVII, #iv°7,
// I/V. Upper case is major, lower case minor; ° diminished, ø half
// diminished; 5 a power chord. `style` is how the chords are played.
export type HarmonyBody = { kind: "harmony"; mode: "major" | "minor"; chords: string[]; style: string }

// A lead: a note to each eighth, as degrees of the mode's scale from the
// tonic (1 to 7; ' an octave up, , an octave down), _ holding the note
// before, . a rest. `chords` are what it is written over.
export type MelodyBody = { kind: "melody"; mode: "major" | "minor"; chords: string[]; notes: string }

export type MidiLoop = {
  id: string
  name: string
  // Beats (quarter notes) in a bar of it: 4 for 4/4, 3 for 3/4 and for 6/8.
  meter: number
  // What its time signature is called, when it is not that number over four.
  signature?: string
  tags: LoopTags
  body: DrumBody | HarmonyBody | MelodyBody
}

const NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
const MAJOR = [0, 2, 4, 5, 7, 9, 11]
const MINOR = [0, 2, 3, 5, 7, 8, 10]
const ROMAN: Record<string, number> = { i: 0, ii: 1, iii: 2, iv: 3, v: 4, vi: 5, vii: 6 }
const pc = (n: number) => ((n % 12) + 12) % 12

// The key a loop is placed in: the song's own when the modes agree;
// otherwise its relative key, which has the same notes.
export const placedKey = (mode: "major" | "minor", key: Key): Key => {
  if (key.scale === "chromatic") return { root: key.root, scale: mode }
  const minor = /minor|dorian/.test(key.scale)
  if (mode === "major" && minor) return { root: pc(key.root + 3), scale: "major" }
  if (mode === "minor" && !minor) return { root: pc(key.root + 9), scale: "minor" }
  return { root: key.root, scale: mode }
}

// A degree as a chord's name, from a tonic: "ii7" from C is Dm7, "bVII" is A#.
export function degreeName(degree: string, tonic: number): string {
  const numeral = "(b|#)?(VII|VI|IV|V|III|II|I|vii|vi|iv|v|iii|ii|i)"
  const m = new RegExp(`^${numeral}([^/]*)(?:/${numeral})?$`).exec(degree.trim())
  if (!m) throw new Error(`"${degree}" is not a degree`)
  const at = (accidental: string | undefined, roman: string) => pc(tonic + MAJOR[ROMAN[roman.toLowerCase()]] + (accidental === "b" ? -1 : accidental === "#" ? 1 : 0))
  const root = at(m[1], m[2])
  const rest = m[3]
  const small = m[2] === m[2].toLowerCase()
  const quality = !small ? rest : rest === "" ? "m" : rest.startsWith("°") ? rest.replace("°", "dim") : rest.startsWith("ø") ? "m7b5" : rest === "5" ? "5" : `m${rest}`
  return `${NAMES[root]}${quality}${m[5] ? `/${NAMES[at(m[4], m[5])]}` : ""}`
}

// The chords of a loop of harmony or a lead, by name, in the key it is placed in.
export const chordsOf = (loop: MidiLoop, key: Key): string[] => {
  if (loop.body.kind === "drums") return []
  const tonic = placedKey(loop.body.mode, key).root
  return loop.body.chords.flatMap((bar) => bar.split(/\s+/).filter(Boolean).map((degree) => degreeName(degree, tonic)))
}

// ---- drums

const LEVEL: Record<string, number> = { X: 100, x: 82, o: 42, r: 76, t: 74, q: 72 }
const REPEAT: Record<string, number> = { r: 2, t: 3, q: 4 }

// A lane's notes from its steps, over bars of `barTicks`.
function drumNotes(text: string, bars: number, barTicks: number): { notes: Note[]; step: number } {
  const steps = text.replace(/[|\s]/g, "")
  const perBar = steps.length / bars
  const step = barTicks / perBar
  if (!Number.isInteger(perBar) || !Number.isInteger(step)) throw new Error(`a lane of ${steps.length} steps does not fill ${bars} bars evenly`)
  const notes: Note[] = []
  let last: Note | null = null
  ;[...steps].forEach((char, i) => {
    if (char === "-") {
      if (last) last.length += step
      return
    }
    if (char === ".") {
      last = null
      return
    }
    const level = LEVEL[char]
    if (level === undefined) throw new Error(`"${char}" is not a step`)
    last = note(i * step, step, level, 100, REPEAT[char] ?? 1)
    notes.push(last)
  })
  return { notes, step }
}

function drumsPattern(body: DrumBody, bars: number, meter: number, name: string): Pattern {
  const pattern = drumPattern(name)
  const barTicks = meter * BEAT
  return {
    ...pattern,
    beats: bars * meter,
    lanes: pattern.lanes.map((lane) => {
      const text = body.lanes[lane.drum!]
      if (!text) return lane
      const { notes, step } = drumNotes(text, bars, barTicks)
      // The lane's cells are as fine as it is written, or finer.
      const grid = step % lane.grid === 0 ? lane.grid : Object.values(GRIDS).includes(step) ? step : FINEST
      return { ...lane, grid, notes }
    }),
  }
}

// ---- harmony

// How each style plays: a rhythm over a bar of sixteenths (laid over a
// chord however long it lasts, as far as it goes), where the chord sits,
// and whether a left hand plays its bass note.
type Style = { rhythm: string; centre: number; low?: boolean; power?: [number, number]; octave?: boolean }
export const CHORD_STYLES: Record<string, Style> = {
  whole: { rhythm: "x---------------", centre: 62 },
  pad: { rhythm: "x---------------", centre: 64, octave: true },
  ballad: { rhythm: "x-------x-------", centre: 62, low: true },
  piano: { rhythm: "x-----x-----x---", centre: 62, low: true },
  lofi: { rhythm: "x-------------.x", centre: 60, low: true },
  stabs: { rhythm: "..x-..x-..x-..x-", centre: 66 },
  eighths: { rhythm: "x-x-x-x-x-x-x-x-", centre: 62 },
  strum: { rhythm: "x--x--x-x-x-x-x-", centre: 60 },
  comp: { rhythm: "x-----x---......", centre: 60 },
  bossa: { rhythm: "x-.x-.x-..x-.x-.", centre: 60 },
  funk: { rhythm: "x.x...x.x.x...x.", centre: 64 },
  dembow: { rhythm: "x--x--x-x--x--x-", centre: 64 },
  gospel: { rhythm: "x-------x---x---", centre: 64, low: true },
  wash: { rhythm: "x---------------", centre: 67, octave: true },
  power: { rhythm: "x-x-x-x-x-x-x-x-", centre: 0, power: [40, 51] },
  chug: { rhythm: "x.xxx.x.x.xxx.x.", centre: 0, power: [31, 42] },
  arena: { rhythm: "x---------------", centre: 0, power: [40, 51] },
}

// Bass lines, in the same way: R the chord's root (its bass note), 3 and 7
// its third and seventh, 5 its fifth, 6 a sixth over it, 8 its octave, a a
// note a semitone under the next chord's root.
export const BASS_STYLES: Record<string, string> = {
  roots: "R---------------",
  halves: "R-------R-------",
  eighths: "R-R-R-R-R-R-R-R-",
  rootfive: "R---5---R---5---",
  octaves: "R-8-R-8-R-8-R-8-",
  walking: "R---3---5---a---",
  boogie: "R-3-5-6-7-6-5-3-",
  808: "R---------R-----",
  slide: "R-----R---R-----",
  lofi: "R-------5---R---",
  neo: "R-----R-..5-8---",
  pulse: "R.R.R.R.R.R.R.R.",
  house: "R-..R-.8R-..R-.8",
  funk: "R..8..R.5..R.8R.",
  bossa: "R--.5---R--.5---",
  dembow: "R--R--R-R--R--R-",
  afro: "R..R..R.R...5.R.",
  chug: "R.RRR.R.R.RRR.R.",
  sustain: "R---------------",
  rolling: "R.RR.RRR.RR.RRR.",
  melodic: "R-R-8-R-5-R-8-5-",
  gospel: "R---5---R---3---",
}

// Arpeggios: which note of the chord, counted up from its root (1 the
// root, then each tone above it, going on up an octave).
export const ARP_STYLES: Record<string, string> = {
  up: "1234123412341234",
  updown: "1-2-3-4-3-2-1-2-",
  broken: "1-3-2-4-1-3-2-4-",
  rise: "123456781234567-",
  pluck: "1.3.5.3.1.3.5.3.",
  dream: "1-5-3-6-4-5-3-2-",
}

type Hit = { at: number; length: number; token: string }
// A rhythm of sixteenths laid over `span` ticks, from its start.
const hitsIn = (rhythm: string, span: number): Hit[] => {
  const hits: Hit[] = []
  const steps = Math.floor(span / (BEAT / 4))
  let holding: Hit | null = null
  for (let i = 0; i < steps; i++) {
    const token = rhythm[i % rhythm.length]
    if (token === "-") {
      if (holding) holding.length += BEAT / 4
    } else if (token === ".") holding = null
    else {
      holding = { at: i * (BEAT / 4), length: BEAT / 4, token }
      hits.push(holding)
    }
  }
  // A held note ends where the chord does; each leaves a breath before the next.
  return hits.map((hit) => ({ ...hit, length: Math.max(3, Math.min(hit.length, span - hit.at) - 2) }))
}

// Chord tones near a centre, each as close as it can be to where the last
// chord's were, so the hand moves by steps: the root left out of a chord
// of four or more, as a pianist's right hand does.
const voiceNear = (chord: Chord, before: number[] | undefined, centre: number) => {
  const tones = chord.tones.length >= 4 ? chord.tones.filter((t) => t % 12 !== 0) : chord.tones
  const target = before?.length ? (before.reduce((a, b) => a + b, 0) / before.length) * 0.6 + centre * 0.4 : centre
  const upper = [...new Set(tones.map((tone) => {
    const p = pc(chord.root + tone)
    let pitch = Math.round((target - p) / 12) * 12 + p
    while (pitch < centre - 10) pitch += 12
    while (pitch > centre + 16) pitch -= 12
    return pitch
  }))].sort((a, b) => a - b)
  if (upper.length > 2 && upper[1] - upper[0] === 1) upper.push(upper.shift()! + 12)
  return upper.sort((a, b) => a - b)
}

const inRange = (pitch: number, from: number, to: number) => {
  let p = pitch
  while (p < from) p += 12
  while (p > to) p -= 12
  return p
}

type Span = { chord: Chord; start: number; length: number; next: Chord }
// Each chord of a progression where it lasts in bars of the song's own length.
const spansOf = (body: HarmonyBody | MelodyBody, tonic: number, barTicks: number): Span[] => {
  const spans: Omit<Span, "next">[] = []
  body.chords.forEach((bar, b) => {
    const degrees = bar.split(/\s+/).filter(Boolean)
    degrees.forEach((degree, i) => {
      const chord = parseChord(degreeName(degree, tonic))
      if (!chord) throw new Error(`${degree} is not a chord`)
      const share = Math.floor(barTicks / degrees.length)
      spans.push({ chord, start: b * barTicks + i * share, length: i === degrees.length - 1 ? barTicks - i * share : share })
    })
  })
  return spans.map((span, i) => ({ ...span, next: spans[(i + 1) % spans.length].chord }))
}

type Written = [pitch: number, start: number, length: number, level: number]

function harmonyNotes(loop: MidiLoop, body: HarmonyBody, tonic: number, barTicks: number): Written[] {
  const out: Written[] = []
  const spans = spansOf(body, tonic, barTicks)
  const role = loop.tags.role
  let before: number[] | undefined
  for (const { chord, start, length, next } of spans) {
    if (role === "chords") {
      const style = CHORD_STYLES[body.style] ?? CHORD_STYLES.whole
      let pitches: number[]
      if (style.power) {
        const low = inRange(chord.root, style.power[0], style.power[1])
        pitches = chord.tones.includes(7) || chord.tones.length === 2 ? [low, low + 7, low + 12] : [low, low + chord.tones[1], low + 7]
      } else {
        pitches = voiceNear(chord, before, style.centre)
        before = pitches
        if (style.octave) pitches = [...pitches, pitches[0] + 12]
        if (style.low) pitches = [inRange(chord.bass, 40, 51), ...pitches]
      }
      for (const hit of hitsIn(style.rhythm, length)) for (const p of pitches) out.push([p, start + hit.at, hit.length, hit.at === 0 ? 80 : 70])
    } else if (role === "bass") {
      const root = inRange(chord.bass, 28, 39)
      const third = chord.tones.find((t) => t === 3 || t === 4) ?? 4
      const seventh = chord.tones.find((t) => t === 10 || t === 11) ?? 10
      const steps: Record<string, number> = { R: 0, "3": third, "5": 7, "6": 9, "7": seventh, "8": 12 }
      for (const hit of hitsIn(BASS_STYLES[body.style] ?? BASS_STYLES.roots, length)) {
        const pitch = hit.token === "a" ? inRange(next.bass, 28, 39) - 1 : root + (steps[hit.token] ?? 0)
        out.push([pitch, start + hit.at, hit.length, hit.at === 0 ? 92 : 78])
      }
    } else {
      // An arpeggio climbs the chord from its root, near middle C.
      const root = inRange(chord.root, 55, 66)
      const tones = [...new Set(chord.tones.map((t) => t % 12))].sort((a, b) => a - b)
      const ladder = (i: number) => root + tones[i % tones.length] + 12 * Math.floor(i / tones.length)
      for (const hit of hitsIn(ARP_STYLES[body.style] ?? ARP_STYLES.up, length)) out.push([ladder(Number(hit.token) - 1), start + hit.at, hit.length, hit.at % BEAT === 0 ? 84 : 68])
    }
  }
  return out
}

function melodyNotes(body: MelodyBody, tonic: number): Written[] {
  const scale = body.mode === "minor" ? MINOR : MAJOR
  const home = inRange(tonic, 60, 71)
  const out: Written[] = []
  const eighth = BEAT / 2
  let last: Written | null = null
  const tokens = body.notes.replace(/\|/g, " ").split(/\s+/).filter(Boolean)
  if (tokens.length !== body.chords.length * 8) throw new Error(`a lead of ${body.chords.length} bars has ${tokens.length} eighths`)
  tokens.forEach((token, i) => {
    if (token === "_") {
      if (last) last[2] += eighth
      return
    }
    if (token === ".") {
      last = null
      return
    }
    const m = /^([1-7])(['|,]*)$/.exec(token)
    if (!m) throw new Error(`"${token}" is not a degree`)
    const octave = [...m[2]].reduce((sum, mark) => sum + (mark === "'" ? 12 : -12), 0)
    last = [home + scale[Number(m[1]) - 1] + octave, i * eighth, eighth - 2, i % 2 === 0 ? 86 : 72]
    out.push(last)
  })
  return out
}

// ---- placing

export type Placed = {
  pattern: Pattern
  // What it is and how it was placed, in words.
  said: string
  // The key it is in, and its chords by name (none for drums).
  key: Key
  chords: string[]
  // Whether it sits on the song's bars as written, was cut to them, or is in another time signature.
  fit: "fits" | "cut" | "other"
}

const signatureOf = (loop: MidiLoop) => loop.signature ?? `${loop.meter}/4`

// Notes written in bars of `meter` beats, put in bars of `beats`: only
// what falls inside each shorter bar is kept.
const cutBars = (notes: Written[], meter: number, beats: number): Written[] =>
  notes.flatMap(([pitch, start, length, level]) => {
    const bar = Math.floor(start / (meter * BEAT))
    const inBar = start - bar * meter * BEAT
    if (inBar >= beats * BEAT) return []
    return [[pitch, bar * beats * BEAT + inBar, Math.min(length, beats * BEAT - inBar), level] as Written]
  })

export function placeLoop(loop: MidiLoop, project: Pick<Project, "beats" | "unit" | "key" | "bpm">, name = "A"): Placed {
  const { body, tags } = loop
  const key = body.kind === "drums" ? project.key : placedKey(body.mode, project.key)
  const chords = chordsOf(loop, project.key)
  const notes: string[] = []
  // Harmony is played in the song's own bars; drums and leads are written in bars of their own.
  let fit: Placed["fit"] = "fits"
  let beats = tags.bars * loop.meter
  const own = loop.meter
  const cut = body.kind !== "harmony" && project.beats !== own && !loop.signature && project.beats < own && own % project.beats !== 0
  const other = body.kind !== "harmony" && project.beats !== own && !cut && own % project.beats !== 0
  if (body.kind === "harmony") beats = tags.bars * project.beats
  else if (cut) {
    fit = "cut"
    beats = tags.bars * project.beats
    notes.push(`written in ${signatureOf(loop)}, cut to bars of ${meterName(project)}: what was after beat ${project.beats} of each bar is left out`)
  } else if (other) {
    fit = "other"
    notes.push(`written in ${signatureOf(loop)}, and the song is in ${meterName(project)}: set the time signature to ${signatureOf(loop)} to have it on the bars`)
  }
  let pattern: Pattern
  if (body.kind === "drums") {
    pattern = drumsPattern(body, tags.bars, own, name)
    if (cut) {
      const cutNotes = (list: Note[]) =>
        list.flatMap((n) => {
          const bar = Math.floor(n.start / (own * BEAT))
          const inBar = n.start - bar * own * BEAT
          return inBar >= project.beats * BEAT ? [] : [{ ...n, start: bar * project.beats * BEAT + inBar, length: Math.min(n.length, project.beats * BEAT - inBar) }]
        })
      pattern = { ...pattern, beats, lanes: pattern.lanes.map((lane) => ({ ...lane, notes: cutNotes(lane.notes) })) }
    }
  } else {
    let written = body.kind === "harmony" ? harmonyNotes(loop, body, key.root, project.beats * BEAT) : melodyNotes(body, key.root)
    if (cut) written = cutBars(written, own, project.beats)
    pattern = melodicPattern(name, written.filter(([pitch]) => pitch >= LOW && pitch <= HIGH), beats)
  }
  const [lo, hi] = tags.bpm
  if (project.bpm < lo || project.bpm > hi) notes.push(`meant for ${lo}–${hi} BPM, and the song is at ${project.bpm}`)
  const what = body.kind === "drums" ? loop.name : `${loop.name}: ${chords.join(" ")} in ${NAMES[key.root]} ${key.scale}${key.root !== project.key.root || key.scale !== project.key.scale ? ` (the relative ${key.scale} of the song's key)` : ""}`
  return { pattern, said: [what, ...notes].join("; "), key, chords, fit }
}
