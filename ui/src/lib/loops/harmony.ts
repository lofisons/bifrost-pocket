// The built-in progressions, each a loop of chords with a bass line and an
// arpeggio that go with it, and leads written over some of them. The famous
// ones first, then a progression for each genre, played as that genre plays
// it. Chords are degrees counted on the major scale from the tonic (see
// HarmonyBody in midi.ts); leads are degrees of the mode's own scale.

import type { MidiLoop } from "./midi.ts"

type Mode = "major" | "minor"
type Progression = {
  slug: string
  name: string
  genre: string
  mode: Mode
  chords: string[]
  styles: { chords: string; bass: string; arp: string }
  bpm: [number, number]
  mood: string[]
  feel?: string
}

// A progression as three loops: its chords, its bass line, its arpeggio.
const loopsOf = (p: Progression): MidiLoop[] => {
  const tags = (role: MidiLoop["tags"]["role"], part: string) => ({ genre: p.genre, role, feel: p.feel ?? "straight", part, bars: p.chords.length, bpm: p.bpm, mood: p.mood })
  return [
    { id: `${p.slug}-chords`, name: `${p.name} chords`, meter: 4, tags: tags("chords", "progression"), body: { kind: "harmony", mode: p.mode, chords: p.chords, style: p.styles.chords } },
    { id: `${p.slug}-bass`, name: `${p.name} bass`, meter: 4, tags: tags("bass", "progression"), body: { kind: "harmony", mode: p.mode, chords: p.chords, style: p.styles.bass } },
    { id: `${p.slug}-arp`, name: `${p.name} arpeggio`, meter: 4, tags: tags("arp", "progression"), body: { kind: "harmony", mode: p.mode, chords: p.chords, style: p.styles.arp } },
  ]
}

const FAMOUS: Progression[] = [
  { slug: "axis", name: "Axis I–V–vi–IV", genre: "pop", mode: "major", chords: ["I", "V", "vi", "IV"], styles: { chords: "piano", bass: "eighths", arp: "up" }, bpm: [76, 132], mood: ["famous", "uplifting", "anthemic"] },
  { slug: "fifties", name: "Fifties I–vi–IV–V", genre: "pop", mode: "major", chords: ["I", "vi", "IV", "V"], styles: { chords: "ballad", bass: "rootfive", arp: "broken" }, bpm: [60, 120], mood: ["famous", "doo-wop", "sweet"] },
  { slug: "andalusian", name: "Andalusian i–bVII–bVI–V", genre: "flamenco", mode: "minor", chords: ["i", "bVII", "bVI", "V"], styles: { chords: "strum", bass: "roots", arp: "updown" }, bpm: [70, 140], mood: ["famous", "dramatic", "spanish"] },
  { slug: "two-five-one", name: "ii–V–I", genre: "jazz", mode: "major", chords: ["ii7", "V7", "Imaj7", "Imaj7"], styles: { chords: "comp", bass: "walking", arp: "updown" }, bpm: [90, 200], mood: ["famous", "sophisticated"], feel: "swing" },
  { slug: "canon", name: "Canon (Pachelbel)", genre: "classical", mode: "major", chords: ["I V", "vi iii", "IV I", "IV V"], styles: { chords: "whole", bass: "roots", arp: "up" }, bpm: [60, 110], mood: ["famous", "graceful", "wedding"] },
  { slug: "blues-a", name: "12-bar blues, bars 1–6", genre: "blues", mode: "major", chords: ["I7", "I7", "I7", "I7", "IV7", "IV7"], styles: { chords: "piano", bass: "boogie", arp: "broken" }, bpm: [70, 160], mood: ["famous", "bluesy"], feel: "shuffle" },
  { slug: "blues-b", name: "12-bar blues, bars 7–12", genre: "blues", mode: "major", chords: ["I7", "I7", "V7", "IV7", "I7", "V7"], styles: { chords: "piano", bass: "boogie", arp: "broken" }, bpm: [70, 160], mood: ["famous", "bluesy"], feel: "shuffle" },
  { slug: "royal-road", name: "Royal Road IV–V–iii–vi", genre: "j-pop", mode: "major", chords: ["IVmaj7", "V7", "iii7", "vi"], styles: { chords: "piano", bass: "octaves", arp: "rise" }, bpm: [80, 160], mood: ["famous", "bittersweet", "anime"] },
  { slug: "sensitive", name: "Sensitive vi–IV–I–V", genre: "pop", mode: "major", chords: ["vi", "IV", "I", "V"], styles: { chords: "ballad", bass: "eighths", arp: "dream" }, bpm: [70, 130], mood: ["famous", "emotional", "yearning"] },
  { slug: "mixolydian", name: "Mixolydian bVII–IV–I", genre: "rock", mode: "major", chords: ["bVII", "IV", "I", "I"], styles: { chords: "arena", bass: "eighths", arp: "updown" }, bpm: [90, 150], mood: ["famous", "anthemic", "big"] },
  { slug: "epic-minor", name: "Epic minor i–bVI–bIII–bVII", genre: "rock", mode: "minor", chords: ["i", "bVI", "bIII", "bVII"], styles: { chords: "pad", bass: "octaves", arp: "up" }, bpm: [70, 150], mood: ["famous", "epic", "dark"] },
  { slug: "creep", name: "Creep I–III–IV–iv", genre: "alt rock", mode: "major", chords: ["I", "III", "IV", "iv"], styles: { chords: "strum", bass: "roots", arp: "broken" }, bpm: [70, 110], mood: ["famous", "melancholy", "brooding"] },
  { slug: "circle", name: "Circle vi–ii–V–I", genre: "pop", mode: "major", chords: ["vi7", "ii7", "V7", "Imaj7"], styles: { chords: "ballad", bass: "rootfive", arp: "updown" }, bpm: [70, 140], mood: ["famous", "warm", "resolving"] },
]

const BY_GENRE: Progression[] = [
  { slug: "lofi-jazz", name: "Lo-fi jazz ii9–V13–Imaj9–vi9", genre: "lo-fi", mode: "major", chords: ["ii9", "V13", "Imaj9", "vi9"], styles: { chords: "lofi", bass: "lofi", arp: "dream" }, bpm: [68, 90], mood: ["chill", "dusty", "lofi hip hop"], feel: "swing" },
  { slug: "lofi-sunday", name: "Lo-fi IVmaj7–iii7–ii9–Imaj7", genre: "lo-fi", mode: "major", chords: ["IVmaj7", "iii7", "ii9", "Imaj7"], styles: { chords: "lofi", bass: "lofi", arp: "pluck" }, bpm: [68, 90], mood: ["chill", "nostalgic", "lofi hip hop"], feel: "swing" },
  { slug: "boom-bap", name: "Boom bap i9–bVImaj7", genre: "boom bap", mode: "minor", chords: ["i9", "i9", "bVImaj7", "V7"], styles: { chords: "piano", bass: "roots", arp: "pluck" }, bpm: [84, 96], mood: ["gritty", "soulful"], feel: "swing" },
  { slug: "neo-soul", name: "Neo-soul Imaj9–vi9–ii9–V7sus4", genre: "neo-soul", mode: "major", chords: ["Imaj9", "vi9", "ii9", "V7sus4"], styles: { chords: "ballad", bass: "neo", arp: "broken" }, bpm: [70, 96], mood: ["smooth", "warm", "soulful"], feel: "laid back" },
  { slug: "trap-minor", name: "Trap minor i–i–bVI–V", genre: "trap", mode: "minor", chords: ["i", "i", "bVI", "V"], styles: { chords: "whole", bass: "808", arp: "pluck" }, bpm: [130, 160], mood: ["dark", "cold"], feel: "half-time" },
  { slug: "drill-minor", name: "Drill i–iv–bVI–V", genre: "drill", mode: "minor", chords: ["i", "iv", "bVI", "V"], styles: { chords: "whole", bass: "slide", arp: "pluck" }, bpm: [138, 146], mood: ["dark", "menacing"], feel: "half-time" },
  { slug: "post-punk", name: "Post-punk i–bVII–bVI–bVII", genre: "post-punk", mode: "minor", chords: ["i", "bVII", "bVI", "bVII"], styles: { chords: "eighths", bass: "melodic", arp: "up" }, bpm: [128, 160], mood: ["cold", "driving"] },
  { slug: "metalcore", name: "Metalcore i5–bVI5–bVII5–i5", genre: "metalcore", mode: "minor", chords: ["i5", "bVI5", "bVII5", "i5"], styles: { chords: "chug", bass: "chug", arp: "broken" }, bpm: [120, 200], mood: ["heavy", "aggressive"] },
  { slug: "djent", name: "Djent i5–i5–bII5–i5", genre: "metalcore", mode: "minor", chords: ["i5", "i5", "bII5", "i5"], styles: { chords: "chug", bass: "chug", arp: "rise" }, bpm: [110, 160], mood: ["heavy", "crushing", "djent"] },
  { slug: "emo", name: "Emo IVmaj7–V–vi7–Iadd9", genre: "emo", mode: "major", chords: ["IVmaj7", "V", "vi7", "Iadd9"], styles: { chords: "strum", bass: "eighths", arp: "dream" }, bpm: [110, 170], mood: ["emotional", "twinkly", "midwest emo"] },
  { slug: "post-hardcore", name: "Post-hardcore vi–IV–I–V", genre: "post-hardcore", mode: "major", chords: ["vi5", "IV5", "I5", "V5"], styles: { chords: "power", bass: "eighths", arp: "updown" }, bpm: [140, 180], mood: ["urgent", "emotional"] },
  { slug: "synthwave", name: "Synthwave i–bVI–bIII–bVII", genre: "synthwave", mode: "minor", chords: ["i", "bVI", "bIII", "bVII"], styles: { chords: "pad", bass: "pulse", arp: "up" }, bpm: [80, 118], mood: ["retro", "neon", "nostalgic"] },
  { slug: "house-piano", name: "House piano i7–iv7–bVII7–bIIImaj7", genre: "house", mode: "minor", chords: ["i7", "iv7", "bVII7", "bIIImaj7"], styles: { chords: "stabs", bass: "house", arp: "up" }, bpm: [118, 128], mood: ["dance", "warm", "piano house"] },
  { slug: "gospel", name: "Gospel IV–#iv°7–I/V", genre: "gospel", mode: "major", chords: ["IVmaj7", "#iv°7", "I/V", "vi7", "ii7", "V7", "Imaj7", "Imaj7"], styles: { chords: "gospel", bass: "gospel", arp: "broken" }, bpm: [60, 100], mood: ["uplifting", "churchy", "soulful"] },
  { slug: "bossa", name: "Bossa Imaj7–VI7–ii7–V7", genre: "bossa nova", mode: "major", chords: ["Imaj7", "VI7", "ii7", "V7"], styles: { chords: "bossa", bass: "bossa", arp: "broken" }, bpm: [110, 140], mood: ["breezy", "warm"] },
  { slug: "minor-two-five", name: "Minor iiø–V–i", genre: "jazz", mode: "minor", chords: ["iiø7", "V7", "i7", "i7"], styles: { chords: "comp", bass: "walking", arp: "updown" }, bpm: [90, 200], mood: ["noir", "sophisticated"], feel: "swing" },
  { slug: "funk-vamp", name: "Funk vamp i7–IV7", genre: "funk", mode: "minor", chords: ["i7", "IV7"], styles: { chords: "funk", bass: "funk", arp: "pluck" }, bpm: [94, 116], mood: ["funky", "tight"] },
  { slug: "afrobeat", name: "Afrobeat i7–iv7–bVII7", genre: "afrobeat", mode: "minor", chords: ["i7", "i7", "iv7", "bVII7"], styles: { chords: "funk", bass: "afro", arp: "pluck" }, bpm: [100, 120], mood: ["hypnotic", "joyful"] },
  { slug: "reggaeton", name: "Reggaeton i–iv–bVII–bIII", genre: "reggaeton", mode: "minor", chords: ["i", "iv", "bVII", "bIII"], styles: { chords: "dembow", bass: "dembow", arp: "pluck" }, bpm: [88, 100], mood: ["dance", "hot"] },
  { slug: "techno-stab", name: "Techno stab i7–bVII7", genre: "techno", mode: "minor", chords: ["i7", "i7", "i7", "bVII7"], styles: { chords: "stabs", bass: "rolling", arp: "rise" }, bpm: [125, 140], mood: ["hypnotic", "dark"] },
  { slug: "liquid", name: "Liquid ii9–iii7–IVmaj9–V7sus4", genre: "drum and bass", mode: "major", chords: ["ii9", "iii7", "IVmaj9", "V7sus4"], styles: { chords: "pad", bass: "sustain", arp: "rise" }, bpm: [168, 178], mood: ["liquid", "uplifting"] },
  { slug: "shoegaze", name: "Shoegaze Iadd9–IVadd9–vi7–IVmaj7", genre: "shoegaze", mode: "major", chords: ["Iadd9", "IVadd9", "vi7", "IVmaj7"], styles: { chords: "wash", bass: "roots", arp: "dream" }, bpm: [96, 132], mood: ["dreamy", "washed"] },
  { slug: "hard-rock", name: "Hard rock i5–bVII5–bVI5–bVII5", genre: "hard rock", mode: "minor", chords: ["i5", "bVII5", "bVI5", "bVII5"], styles: { chords: "power", bass: "eighths", arp: "updown" }, bpm: [90, 132], mood: ["big", "swagger"] },
  { slug: "punk", name: "Punk I5–V5–vi5–IV5", genre: "punk", mode: "major", chords: ["I5", "V5", "vi5", "IV5"], styles: { chords: "power", bass: "eighths", arp: "updown" }, bpm: [160, 200], mood: ["fast", "raw"] },
  { slug: "rock-ballad", name: "Rock ballad I–iii–IV–V", genre: "rock", mode: "major", chords: ["I", "iii", "IV", "V"], styles: { chords: "ballad", bass: "halves", arp: "broken" }, bpm: [60, 90], mood: ["tender", "big"] },
  { slug: "pop-lift", name: "Pop lift IV–I–V–vi", genre: "pop", mode: "major", chords: ["IVadd9", "I", "V", "vi7"], styles: { chords: "eighths", bass: "octaves", arp: "rise" }, bpm: [96, 128], mood: ["bright", "catchy"] },
]

type Lead = { slug: string; name: string; genre: string; mode: Mode; chords: string[]; notes: string; bpm: [number, number]; mood: string[]; feel?: string }

// Leads, each over a progression above: a motif to play or to start from.
const LEADS: Lead[] = [
  { slug: "axis", name: "Axis hook", genre: "pop", mode: "major", chords: ["I", "V", "vi", "IV"], notes: "3 _ 5 _ 1' _ 7 5 | 7, _ 2 _ 5 _ 2 _ | 1 _ 3 _ 6 _ 5 3 | 4 _ 6 _ 1' _ _ .", bpm: [76, 132], mood: ["uplifting", "catchy"] },
  { slug: "fifties", name: "Fifties melody", genre: "pop", mode: "major", chords: ["I", "vi", "IV", "V"], notes: "5 _ 3 _ 1 _ 3 5 | 6 _ 1' _ 6 _ 5 3 | 4 _ 6 _ 1' _ 6 4 | 5 _ 7 _ 2' _ . .", bpm: [60, 120], mood: ["sweet", "doo-wop"] },
  { slug: "andalusian", name: "Andalusian line", genre: "flamenco", mode: "minor", chords: ["i", "bVII", "bVI", "V"], notes: "5 _ 3 _ 1 _ 3 5 | 4 _ 2 _ 7, _ 2 4 | 3 _ 1 _ 6, _ 1 3 | 2 _ 5, _ _ _ . .", bpm: [70, 140], mood: ["dramatic", "spanish"] },
  { slug: "two-five-one", name: "ii–V–I bebop line", genre: "jazz", mode: "major", chords: ["ii7", "V7", "Imaj7", "Imaj7"], notes: "2 3 4 6 1' _ 6 4 | 4 _ 2 _ 7, _ 5, _ | 3 _ _ _ 5 _ 7 _ | 1' _ _ _ . . . .", bpm: [90, 200], mood: ["sophisticated", "bebop"], feel: "swing" },
  { slug: "lofi-jazz", name: "Lo-fi jazz melody", genre: "lo-fi", mode: "major", chords: ["ii9", "V13", "Imaj9", "vi9"], notes: "3 _ 2 _ 1 _ 6, _ | 4 _ 3 _ 2 _ _ _ | 7 _ 5 _ 3 _ 2 _ | 1 _ _ _ . . 5, .", bpm: [68, 90], mood: ["chill", "lofi hip hop"], feel: "swing" },
  { slug: "trap-minor", name: "Trap bell melody", genre: "trap", mode: "minor", chords: ["i", "i", "bVI", "V"], notes: "5 . 5 . 3 . 1 . | 5 . 6 . 5 . 3 . | 6 . 3 . 1 . 3 . | 2 _ 5, _ 2 _ . .", bpm: [130, 160], mood: ["dark", "eerie"], feel: "half-time" },
  { slug: "synthwave", name: "Synthwave lead", genre: "synthwave", mode: "minor", chords: ["i", "bVI", "bIII", "bVII"], notes: "1' _ 7 _ 5 _ 3 _ | 1' _ _ _ 3 _ 6 _ | 5 _ _ _ 3 _ 5 _ | 4 _ 2 _ 7, _ _ _", bpm: [80, 118], mood: ["retro", "neon"] },
  { slug: "house-piano", name: "House vocal-style hook", genre: "house", mode: "minor", chords: ["i7", "iv7", "bVII7", "bIIImaj7"], notes: "5 . 5 . 3 . 1 . | 4 . 4 . 1 . 6, . | 4 . 4 . 2 . 7, . | 5 . 5 . 3 . 2 .", bpm: [118, 128], mood: ["dance", "warm"] },
  { slug: "post-punk", name: "Post-punk guitar line", genre: "post-punk", mode: "minor", chords: ["i", "bVII", "bVI", "bVII"], notes: "1' _ 5 _ 1' _ 3' _ | 2' _ 7 _ 2' _ 4' _ | 1' _ 6 _ 1' _ 3' _ | 2' _ 7 _ 5 _ _ _", bpm: [128, 160], mood: ["cold", "angular"] },
  { slug: "emo", name: "Emo twinkle riff", genre: "emo", mode: "major", chords: ["IVmaj7", "V", "vi7", "Iadd9"], notes: "6 5 3 5 6 5 3 5 | 7 5 2 5 7 5 2 5 | 1' 6 3 6 1' 6 3 6 | 2' 1' 5 3 2 1 _ _", bpm: [110, 170], mood: ["emotional", "twinkly", "midwest emo"] },
  { slug: "neo-soul", name: "Neo-soul melody", genre: "neo-soul", mode: "major", chords: ["Imaj9", "vi9", "ii9", "V7sus4"], notes: "3 _ 5 7 1' _ 7 5 | 6 _ 1' _ 3' _ 1' 6 | 2 _ 4 6 1' _ 6 4 | 5 _ 4 _ 2 _ _ _", bpm: [70, 96], mood: ["smooth", "soulful"], feel: "laid back" },
  { slug: "bossa", name: "Bossa melody", genre: "bossa nova", mode: "major", chords: ["Imaj7", "VI7", "ii7", "V7"], notes: "7 _ 5 _ 3 _ 2 _ | 1' _ 6 _ 4 _ 3 _ | 2 _ 4 _ 6 _ 1' _ | 7 _ 5 _ 4 _ 2 _", bpm: [110, 140], mood: ["breezy", "warm"] },
  { slug: "metalcore", name: "Metalcore lead riff", genre: "metalcore", mode: "minor", chords: ["i5", "bVI5", "bVII5", "i5"], notes: "1' 7 1' 3' 5' 3' 1' 7 | 6 5 6 1' 3' 1' 6 5 | 7 6 7 2' 4' 2' 7 6 | 1' _ _ _ 5 _ 1 _", bpm: [120, 200], mood: ["aggressive", "melodic"] },
  { slug: "funk-vamp", name: "Funk riff", genre: "funk", mode: "minor", chords: ["i7", "IV7"], notes: "1' . 7 . 5 . 3 4 | 5 . 4 . 2 . 1 .", bpm: [94, 116], mood: ["funky", "tight"] },
  { slug: "reggaeton", name: "Reggaeton hook", genre: "reggaeton", mode: "minor", chords: ["i", "iv", "bVII", "bIII"], notes: "5 5 . 5 4 3 . 1 | 4 4 . 4 3 1 . 6, | 4 4 . 4 2 7, . 2 | 3 _ 5 _ 3 _ . .", bpm: [88, 100], mood: ["dance", "hot"] },
  { slug: "epic-minor", name: "Epic minor theme", genre: "rock", mode: "minor", chords: ["i", "bVI", "bIII", "bVII"], notes: "1 _ 3 _ 5 _ 1' _ | 1' _ 7 _ 6 _ 3 _ | 5 _ 3 _ 5 _ 1' _ | 7 _ 5 _ 2 _ _ _", bpm: [70, 150], mood: ["epic", "heroic"] },
]

const leadLoop = (l: Lead): MidiLoop => ({
  id: `${l.slug}-lead`,
  name: l.name,
  meter: 4,
  tags: { genre: l.genre, role: "lead", feel: l.feel ?? "straight", part: "motif", bars: l.chords.length, bpm: l.bpm, mood: l.mood },
  body: { kind: "melody", mode: l.mode, chords: l.chords, notes: l.notes },
})

export const HARMONY_LOOPS: MidiLoop[] = [...[...FAMOUS, ...BY_GENRE].flatMap(loopsOf), ...LEADS.map(leadLoop)]
