// What the tools that write music know of harmony: chord names, the degrees
// of a key, and how a chord is laid on the keys so that it sits well and
// moves little from the one before it.

import { noteName } from "./host.ts"

const LETTER: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }
// A note's name without its octave, as a number from 0 (C) to 11 (B).
export const pitchClass = (name: string): number | undefined => {
  const m = /^([a-g])(#|b)?$/i.exec(name.trim())
  return m ? (LETTER[m[1].toLowerCase()] + (m[2] === "#" ? 1 : m[2] ? 11 : 0)) % 12 : undefined
}

export type Chord = { symbol: string; root: number; bass: number; tones: number[] }

// The notes of each kind of chord, in semitones over its root. The longest
// names first, so "maj7" is not read as "m".
const KINDS: [name: RegExp, tones: number[]][] = [
  [/^(maj9|M9)$/, [0, 4, 7, 11, 14]],
  [/^(maj7|M7|Δ)$/, [0, 4, 7, 11]],
  [/^(m11|min11)$/, [0, 3, 7, 10, 14, 17]],
  [/^(m9|min9)$/, [0, 3, 7, 10, 14]],
  [/^(m7b5|ø)$/, [0, 3, 6, 10]],
  [/^(m7|min7|-7)$/, [0, 3, 7, 10]],
  [/^(m6|min6)$/, [0, 3, 7, 9]],
  [/^(madd9|m\(add9\))$/, [0, 3, 7, 14]],
  [/^(m|min|-)$/, [0, 3, 7]],
  [/^(dim7|°7)$/, [0, 3, 6, 9]],
  [/^(dim|°)$/, [0, 3, 6]],
  [/^(aug|\+)$/, [0, 4, 8]],
  [/^(sus2)$/, [0, 2, 7]],
  [/^(sus4|sus)$/, [0, 5, 7]],
  [/^(7sus4|7sus)$/, [0, 5, 7, 10]],
  [/^(add9|\(add9\))$/, [0, 4, 7, 14]],
  [/^(13)$/, [0, 4, 7, 10, 14, 21]],
  [/^(9)$/, [0, 4, 7, 10, 14]],
  [/^(7)$/, [0, 4, 7, 10]],
  [/^(6)$/, [0, 4, 7, 9]],
  [/^(5)$/, [0, 7]],
  [/^(maj|M)?$/, [0, 4, 7]],
]

// A chord by its name: C#m9, Amaj7, F#m7, B7, Dsus2, E/G#, A5. Null for what is not one.
export function parseChord(symbol: string): Chord | null {
  const m = /^([A-Ga-g])(#|b)?([^/]*)(?:\/([A-Ga-g])(#|b)?)?$/.exec(symbol.trim())
  if (!m) return null
  const root = pitchClass(m[1] + (m[2] ?? ""))!
  const kind = KINDS.find(([name]) => name.test(m[3].trim()))
  if (!kind) return null
  const bass = m[4] ? pitchClass(m[4] + (m[5] ?? ""))! : root
  return { symbol: symbol.trim(), root, bass, tones: kind[1] }
}

const MAJOR = [0, 2, 4, 5, 7, 9, 11]
const MINOR = [0, 2, 3, 5, 7, 8, 10]
const NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
const ROMAN: Record<string, number> = { i: 0, ii: 1, iii: 2, iv: 3, v: 4, vi: 5, vii: 6 }

// A degree of the key as a chord's name: "VI" in C# minor is A, "iv7" is
// F#m7, "bII" is D. Upper case is major, lower case minor; what follows the
// numeral is kept as written.
export function degreeChord(degree: string, key: { root: number; scale: string }): string | null {
  const m = /^(b|#)?(VII|VI|IV|V|III|II|I|vii|vi|iv|v|iii|ii|i)(.*)$/.exec(degree.trim())
  if (!m) return null
  const minor = /minor/.test(key.scale)
  const step = (minor ? MINOR : MAJOR)[ROMAN[m[2].toLowerCase()]]
  const root = (key.root + step + (m[1] === "b" ? 11 : m[1] === "#" ? 1 : 0)) % 12
  const small = m[2] === m[2].toLowerCase()
  const rest = m[3]
  // "ø" and "°" say their own quality; otherwise the case of the numeral does.
  const quality = /^(dim|°|ø|m7b5|sus|5|aug|\+)/.test(rest) ? rest : small ? `m${rest.replace(/^m(?!aj)/, "")}` : rest
  return NAMES[root] + quality
}

// A chord written either way: by name, or as a degree of the key.
export const chordOf = (text: string, key: { root: number; scale: string }): Chord | null => parseChord(text) ?? (degreeChord(text, key) ? parseChord(degreeChord(text, key)!) : null)

// The chord on the keys. The root goes low, for the left hand; the rest sit
// around middle C, each as near as it can to where the last chord's notes
// were, so that a progression moves by steps and not by leaps.
export function voice(chord: Chord, before?: number[], centre = 62): { low: number; upper: number[] } {
  // The bass note between E2 and D#3.
  let low = 36 + chord.bass
  while (low < 40) low += 12
  while (low > 51) low -= 12
  // With four notes or more the root is the left hand's, and the fifth is the first to go.
  const tones = chord.tones.length >= 4 ? chord.tones.filter((t) => t % 12 !== 0) : chord.tones
  const target = before?.length ? before.reduce((a, b) => a + b, 0) / before.length : centre
  const upper = tones
    .map((tone) => {
      const pc = (chord.root + tone) % 12
      let pitch = Math.round((target - pc) / 12) * 12 + pc
      while (pitch < 52) pitch += 12
      while (pitch > 79) pitch -= 12
      return pitch
    })
    .sort((a, b) => a - b)
  // Two notes a semitone apart at the bottom are mud: the lower goes up an octave.
  if (upper.length > 2 && upper[1] - upper[0] === 1) upper.push(upper.shift()! + 12)
  return { low, upper: [...new Set(upper)].sort((a, b) => a - b) }
}

// The chord's root where a bass plays it: between F1 and E2.
export const bassPitch = (chord: Chord) => {
  let pitch = 24 + chord.bass
  while (pitch < 29) pitch += 12
  while (pitch > 40) pitch -= 12
  return pitch
}

export const name = noteName

// The notes of a key across the keyboard, for a line that stays in it.
export const scalePitches = (key: { root: number; scale: string }, from: number, to: number, steps: number[]) => {
  const out: number[] = []
  for (let pitch = from; pitch <= to; pitch++) if (steps.includes((pitch - key.root + 120) % 12)) out.push(pitch)
  return out
}
