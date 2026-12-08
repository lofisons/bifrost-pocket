// Bifrost's loop library (copied; Bifrost Pocket leaves out `fittingSound`, which
// reads Bifrost's sound shelf: Bifrost Pocket chooses its own sounds): what the loops tab shows, what Bifrost lists and uses,
// and what is dragged from the tab onto a track or the timeline.
//
// - MIDI loops are built in (drums.ts, harmony.ts): placeLoop makes one a
//   pattern in a song's key and time signature.
// - Audio loops are the person's own, kept by the app (library.ts):
//   audioLoops() lists what is there now.
//
// A loop dragged carries a LoopDrag under the type LOOP_DRAG: whatever it is
// dropped on gives it to the action use_loop, with the track and the bar.

import { DRUM_LOOPS } from "./drums.ts"
import { HARMONY_LOOPS } from "./harmony.ts"
import { ROLES, type MidiLoop, type Role } from "./midi.ts"

export { ROLES, chordsOf, placeLoop, placedKey, degreeName, type MidiLoop, type Role, type LoopTags, type Placed } from "./midi.ts"

export const MIDI_LOOPS: MidiLoop[] = [...DRUM_LOOPS, ...HARMONY_LOOPS]

// The genres there are loops of, with the essentials first.
export const GENRES: string[] = [...new Set(MIDI_LOOPS.map((loop) => loop.tags.genre))].sort((a, b) => (a === "essentials" ? -1 : b === "essentials" ? 1 : a.localeCompare(b)))

export const loopNamed = (ref: string): MidiLoop | undefined => {
  const said = ref.trim().toLowerCase()
  return MIDI_LOOPS.find((loop) => loop.id === said) ?? MIDI_LOOPS.find((loop) => loop.name.toLowerCase() === said)
}

// What a loop can be found by, as one line of words: "lo-fi" and "lofi"
// both find it, as "post-punk" and "post punk" do.
const plain = (text: string) => text.toLowerCase().replace(/-/g, "")
export const wordsOf = (loop: MidiLoop) => plain(`${loop.name} ${loop.tags.genre} ${loop.tags.role} ${loop.tags.feel} ${loop.tags.part} ${loop.tags.mood.join(" ")} ${loop.signature ?? `${loop.meter}/4`}`)
const ALIASES: Record<string, string> = { dnb: "drum and bass", "d&b": "drum and bass", hiphop: "hip hop", keys: "chords", pads: "chords", melody: "lead", melodies: "lead", beat: "drums", beats: "drums", groove: "drums", arpeggio: "arp", "4otf": "four on the floor" }

export type LoopFilter = { query?: string; genre?: string; role?: string }
export const findLoops = ({ query = "", genre, role }: LoopFilter): MidiLoop[] => {
  const words = plain(query)
    .split(/\s+/)
    .filter(Boolean)
    .flatMap((word) => (ALIASES[word] ?? word).split(" "))
  return MIDI_LOOPS.filter((loop) => (!genre || loop.tags.genre === genre) && (!role || loop.tags.role === role) && words.every((word) => wordsOf(loop).includes(word)))
}

// What is dragged from the loops tab, under its own type.
export const LOOP_DRAG = "application/x-bifrost-loop"
export type AudioMode = "as is" | "tempo" | "tempo and key"
export type LoopDrag = { kind: "midi"; id: string } | { kind: "audio"; id: string; mode?: AudioMode }

// The kind of track a loop is for.
export const kindFor = (role: Role) => (role === "drums" ? "drums" : "melodic")

export { ROLES as LOOP_ROLES }
