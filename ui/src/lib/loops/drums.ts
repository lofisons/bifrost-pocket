// The built-in drum loops, genre by genre: a main groove, a variation, a
// fill and an intro or half-time section for each, and the essentials every
// drummer has. Written as step strings (see DrumBody in midi.ts): sixteen
// steps are a bar of sixteenths, twelve a bar of eighth-note triplets.

import type { DrumKey } from "./host.ts"
import type { MidiLoop } from "./midi.ts"

type Lanes = Partial<Record<DrumKey, string>>
type Spec = { part: string; feel?: string; bars?: number; mood?: string[]; meter?: number; signature?: string; bpm?: [number, number] }

const kit = (genre: string, slug: string, bpm: [number, number], mood: string[], feel: string, loops: [id: string, name: string, spec: Spec, lanes: Lanes][]): MidiLoop[] =>
  loops.map(([id, name, spec, lanes]) => {
    const bars = spec.bars ?? 1
    return {
      id: `${slug}-${id}`,
      name,
      meter: spec.meter ?? 4,
      ...(spec.signature ? { signature: spec.signature } : {}),
      tags: { genre, role: "drums", feel: spec.feel ?? feel, part: spec.part, bars, bpm: spec.bpm ?? bpm, mood: spec.mood ?? mood },
      body: { kind: "drums", lanes },
    }
  })

const ESSENTIALS = kit("essentials", "essentials", [70, 180], ["basic"], "straight", [
  ["four-floor", "Four on the floor", { part: "main", mood: ["driving", "dance"], bpm: [110, 135] }, { kick: "x...x...x...x...", clap: "....x.......x...", hat: "..x...x...x...x." }],
  ["backbeat", "Backbeat", { part: "main", mood: ["steady"] }, { kick: "x.......x.x.....", snare: "....x.......x...", hat: "x.x.x.x.x.x.x.x." }],
  ["half-time", "Half-time", { part: "half-time", feel: "half-time", mood: ["heavy", "wide"] }, { kick: "x.........x.....", snare: "........x.......", hat: "x.x.x.x.x.x.x.x." }],
  ["shuffle", "Shuffle", { part: "main", feel: "shuffle", mood: ["bouncy", "bluesy"], bpm: [80, 140] }, { kick: "x.....x.....", snare: "...x.....x..", hat: "x.xx.xx.xx.x" }],
  ["six-eight", "6/8 groove", { part: "main", feel: "triplet", meter: 3, signature: "6/8", bars: 2, mood: ["rolling", "ballad"], bpm: [50, 120] }, { kick: "x...........|x.........x.", snare: "......x.....|......x.....", hat: "x.x.x.x.x.x.|x.x.x.x.x.x." }],
  ["twelve-eight", "12/8 slow blues", { part: "main", feel: "triplet", meter: 6, signature: "12/8", bars: 2, mood: ["bluesy", "ballad", "rolling"], bpm: [45, 90] }, { kick: "x.....x.....|x.....x...x.", snare: "...x.....x..|...x.....x.x", hat: "xxxxxxxxxxxx|xxxxxxxxxxxx" }],
  ["waltz", "Waltz", { part: "main", meter: 3, bars: 2, mood: ["lilting"], bpm: [80, 180] }, { kick: "x...........|x...........", snare: "....x...x...|....x...x...", hat: "x...x...x...|x...x...x..." }],
  ["snare-roll", "Snare roll", { part: "fill", mood: ["build", "rising"] }, { kick: "x...............", snare: "o.o.o.x.xxxxXXXX" }],
  ["build", "Build-up roll", { part: "fill", bars: 2, mood: ["build", "rising", "dance"], bpm: [110, 140] }, { kick: "x...x...x...x...|x.x.x.x.xxxxxxxx", snare: "x...x...x...x...|x.x.x.x.rrrrqqqq" }],
  ["tom-fill", "Snare to toms fill", { part: "fill", mood: ["fill"] }, { kick: "x...............", snare: "x.x.x.x.........", tom: "........x.xxx.xx" }],
  ["triplet-fill", "Triplet fill", { part: "fill", feel: "triplet", mood: ["fill", "rolling"] }, { kick: "x.....x.....", snare: "xxx.........", tom: "...xxxxxx..." }],
  ["disco", "Disco", { part: "main", mood: ["dance", "bright"], bpm: [110, 130] }, { kick: "x...x...x...x...", snare: "....x.......x...", hat: "x...x...x...x...", open: "..x-..x-..x-..x-" }],
  ["breakbeat", "Breakbeat", { part: "main", bars: 2, mood: ["funky", "raw"], bpm: [85, 180] }, { kick: "x.x.......xx....|..x.......x.....", snare: "....x..o.o..x..o|.o..x..o.o..x..o", hat: "x.x.x.x.x.x.x.x.|x.x.x.x.x.x.x.x." }],
])

const BOOM_BAP = kit("boom bap", "boom-bap", [84, 96], ["gritty", "head nod"], "swing", [
  ["main", "Boom bap groove", { part: "main", bars: 2 }, { kick: "x.........x.x...|x......x..x.....", snare: "....x.......x...|....x.......x...", hat: "x.x.x.x.x.x.x.x.|x.x.x.x.x.x.x.x." }],
  ["variation", "Boom bap, kicks pushed", { part: "variation", bars: 2 }, { kick: "x..x......x.....|x.x.......x..x..", snare: "....x.......x..o|....x..o....x...", hat: "x.x.x.x.x.x.x.x.|x.x.x.x.x.x.xox.", open: "..............x." }],
  ["fill", "Boom bap fill", { part: "fill" }, { kick: "x.........x.....", snare: "....x.......xoxx", hat: "x.x.x.x.x.x....." }],
  ["intro", "Boom bap intro, rim and hats", { part: "intro", bars: 2, mood: ["sparse", "head nod"] }, { rim: "....x.......x...|....x.......x...", hat: "x.x.x.x.x.x.x.x.|x.x.x.x.x.x.x.x." }],
])

const LOFI = kit("lo-fi", "lofi", [68, 90], ["chill", "dusty", "lofi hip hop"], "swing", [
  ["main", "Lo-fi groove", { part: "main", bars: 2 }, { kick: "x......x..x.....|x.......x.....x.", snare: "....x.......x...|....x.......x...", hat: "x.xox.xox.xox.xo|x.xox.xox.xox.xo" }],
  ["rim", "Lo-fi rim groove", { part: "variation", bars: 2 }, { kick: "x.....x...x.....|x.....x.......x.", rim: "....x.......x...|....x.......x...", hat: "x.x.x.x.x.x.x.x.|x.x.x.x.x.x.x.x.", perc: "o.o.o.o.o.o.o.o.|o.o.o.o.o.o.o.o." }],
  ["fill", "Lo-fi fill", { part: "fill" }, { kick: "x......x........", snare: "....x.......x.o.", tom: "............x.x." }],
  ["half-time", "Lo-fi half-time", { part: "half-time", feel: "half-time", bars: 2, mood: ["sleepy", "chill", "lofi hip hop"] }, { kick: "x...............|x.........x.....", snare: "........x.......|........x.......", hat: "x...x...x...x...|x...x...x...x..." }],
])

const TRAP = kit("trap", "trap", [130, 160], ["dark", "hard"], "half-time", [
  ["main", "Trap groove", { part: "main", bars: 2 }, { kick: "x......x..x.....|x.....x...x..x..", clap: "........x.......|........x.......", hat: "x.x.x.x.x.xrx.x.|x.x.x.xrx.x.xxrr" }],
  ["variation", "Trap, triplet hats", { part: "variation", bars: 2 }, { kick: "x.......x.x.....|x..x......x.....", clap: "........x.......|........x.....x.", hat: "x.x.x.x.x.x.x.x.x.x.x.x.|xxxxxxx.x.x.xxxxxxx.x.x." }],
  ["fill", "Trap roll fill", { part: "fill" }, { kick: "x.........x.....", clap: "........x...x.x.", hat: "x.x.x.x.qqqqqqqq" }],
  ["intro", "Trap intro, hats only", { part: "intro", bars: 2, mood: ["dark", "tense"] }, { hat: "x.x.x.x.x.x.x.xr|x.x.x.x.x.xrx.qq", perc: "........x.......|........x......." }],
])

const DRILL = kit("drill", "drill", [138, 146], ["dark", "menacing"], "half-time", [
  ["main", "Drill groove", { part: "main", bars: 2 }, { kick: "x.........x.....|..x...x.........", snare: "........x.......|........x.....x.", hat: "x..x..x.x..x..x.|x..x..x.x..x.x.." }],
  ["variation", "Drill, late snares", { part: "variation", bars: 2 }, { kick: "x.....x...x.....|x..x......x.....", snare: "........x..x....|......x.x.......", hat: "x..x..x.x..x..x.|x..x..x.x.rx..x." }],
  ["fill", "Drill fill", { part: "fill" }, { kick: "x.........x.....", snare: "........x.x.xxrr", hat: "x..x..x........." }],
  ["intro", "Drill intro, hats and perc", { part: "intro", bars: 2 }, { hat: "x..x..x.x..x..x.|x..x..x.x..x.x..", perc: "....x.......x...|....x.......x..." }],
])

const HOUSE = kit("house", "house", [118, 128], ["dance", "warm"], "straight", [
  ["main", "House groove", { part: "main" }, { kick: "x...x...x...x...", clap: "....x.......x...", open: "..x-..x-..x-..x-", hat: "oxo.oxo.oxo.oxo." }],
  ["variation", "House, shaker and rim", { part: "variation", bars: 2 }, { kick: "x...x...x...x...|x...x...x...x...", clap: "....x.......x...|....x.......x...", open: "..x...x...x...x.|..x...x...x...x.", perc: "oxoxoxoxoxoxoxox|oxoxoxoxoxoxoxox", rim: "...x..x....x....|...x..x....x..x." }],
  ["fill", "House snare build", { part: "fill" }, { kick: "x...x...x...x...", snare: "x.x.x.x.xxxxXXXX", open: "..x...x...x....." }],
  ["intro", "House intro, kick and hats", { part: "intro", bars: 2 }, { kick: "x...x...x...x...|x...x...x...x...", hat: "..x...x...x...x.|..x...x...x...x." }],
])

const TECHNO = kit("techno", "techno", [125, 140], ["hypnotic", "dark"], "straight", [
  ["main", "Techno groove", { part: "main" }, { kick: "x...x...x...x...", open: "..x...x...x...x.", hat: "xxxxxxxxxxxxxxxx", rim: "......x.......x." }],
  ["variation", "Techno, rumble and clap", { part: "variation", bars: 2 }, { kick: "x...x...x...x...|x...x...x...x...", clap: "....x.......x...|....x.......x...", perc: ".xx..xx..xx..xx.|.xx..xx..xx..x.x", open: "..x...x...x...x.|..x...x...x...x." }],
  ["fill", "Techno break, kick out", { part: "fill", mood: ["tense", "build"] }, { clap: "....x.......x...", hat: "xxxxxxxxxxxxxxxx", snare: "........xxxxXXXX" }],
  ["intro", "Techno intro, kick alone", { part: "intro", bars: 2, mood: ["hypnotic", "minimal"] }, { kick: "x...x...x...x...|x...x...x...x...", hat: "x.x.x.x.x.x.x.x.|x.x.x.x.x.x.x.x." }],
])

const DNB = kit("drum and bass", "dnb", [168, 178], ["fast", "energetic"], "double-time", [
  ["main", "Two-step", { part: "main", bars: 2 }, { kick: "x.........x.....|x.........x.....", snare: "....x.......x...|....x.......x...", hat: "x.x.x.x.x.x.x.x.|x.x.x.x.x.x.x.x." }],
  ["amen", "Chopped break", { part: "variation", bars: 2, mood: ["jungle", "raw"] }, { kick: "x.x.......xx....|..x.......x.....", snare: "....x..o.o..x..o|.o..x..o.o..x..o", hat: "x.x.x.x.x.x.x.x.|x.x.x.x.x.x.x.x." }],
  ["fill", "Drum and bass fill", { part: "fill" }, { kick: "x.........x.....", snare: "....x...xxxxXXXX", tom: "..........x.x..." }],
  ["half-time", "Drum and bass half-time", { part: "half-time", feel: "half-time", bars: 2, mood: ["heavy", "dark"] }, { kick: "x.........x.....|x.....x.........", snare: "........x.......|........x.......", hat: "x.x.x.x.x.x.x.x.|x.x.x.x.x.x.x.x." }],
])

const REGGAETON = kit("reggaeton", "reggaeton", [88, 100], ["dance", "hot"], "straight", [
  ["main", "Dembow", { part: "main" }, { kick: "x...x...x...x...", snare: "...x..x....x..x.", hat: "x.x.x.x.x.x.x.x." }],
  ["variation", "Dembow, perc and open hats", { part: "variation", bars: 2 }, { kick: "x...x...x...x...|x...x...x...x...", snare: "...x..x....x..x.|...x..x....x..xx", perc: "x..x..x...x.x...|x..x..x...x.x...", open: "..x...x...x...x.|..x...x...x...x." }],
  ["fill", "Dembow fill", { part: "fill" }, { kick: "x...x...x.......", snare: "...x..x.....xxxx", tom: "........x.x....." }],
  ["intro", "Dembow intro, no kick", { part: "intro", bars: 2 }, { snare: "...x..x....x..x.|...x..x....x..x.", hat: "x.x.x.x.x.x.x.x.|x.x.x.x.x.x.x.x." }],
])

const FUNK = kit("funk", "funk", [94, 116], ["funky", "tight"], "straight", [
  ["main", "Funk groove, ghost notes", { part: "main", bars: 2 }, { kick: "x.x.......x..x..|x.x.......x.....", snare: "....x..o.o..x..o|.o..x..o.o..x.o.", hat: "XxxxXxxxXxxxXxxx|XxxxXxxxXxxxXxxx" }],
  ["variation", "Funk, open hat", { part: "variation", bars: 2 }, { kick: "x..x..x...x.....|x..x......x.x...", snare: "....x..o.o..x...|....x..o.o..x..o", hat: "x.x.x.x.x.x.x...|x.x.x.x.x.x.x.x.", open: "..............x.|................" }],
  ["fill", "Funk fill", { part: "fill" }, { kick: "x.............x.", snare: "....xoxoxx..x.x.", tom: "..........xx.x.x" }],
  ["intro", "Funk intro, hats and ghosts", { part: "intro", bars: 2, mood: ["funky", "sparse"] }, { snare: ".o..x..o.o..x..o|.o..x..o.o..x..o", hat: "x.x.x.x.x.x.x.x.|x.x.x.x.x.x.x.x." }],
])

const ROCK = kit("rock", "rock", [100, 140], ["energetic", "solid"], "straight", [
  ["main", "Rock beat", { part: "main" }, { kick: "x.......x.x.....", snare: "....x.......x...", hat: "x.x.x.x.x.x.x.x." }],
  ["variation", "Rock beat, busier kick", { part: "variation", bars: 2 }, { kick: "x.x.....x.x.....|x.x.....x.x..x..", snare: "....x.......x...|....x.......x...", hat: "x.x.x.x.x.x.x.x.|x.x.x.x.x.x.x.x." }],
  ["fill", "Rock tom fill", { part: "fill" }, { kick: "x...............", snare: "x.x.x.x.........", tom: "........xxxxxxxx" }],
  ["floor-tom", "Floor tom groove", { part: "intro", mood: ["tribal", "brooding"] }, { kick: "x.......x.......", tom: "x.x.x.x.x.x.x.x.", snare: "....x.......x..." }],
])

const POP = kit("pop", "pop", [95, 125], ["bright", "catchy"], "straight", [
  ["main", "Pop groove", { part: "main" }, { kick: "x.......x.......", clap: "....x.......x...", hat: "x.x.x.x.x.x.x.x." }],
  ["variation", "Pop, syncopated kick", { part: "variation", bars: 2 }, { kick: "x..x..x...x.....|x..x..x...x..x..", clap: "....x.......x...|....x.......x...", hat: "x.x.x.x.x.x.x.x.|x.x.x.x.x.x.x.x.", perc: "......x.......x.|......x.......x." }],
  ["fill", "Pop clap build", { part: "fill", mood: ["build", "bright"] }, { kick: "x...x...x...x...", clap: "x.x.x.x.xxxxxxxx" }],
  ["half-time", "Pop half-time chorus", { part: "half-time", feel: "half-time", bars: 2, mood: ["big", "emotional"] }, { kick: "x.....x...x.....|x.....x.........", clap: "........x.......|........x.......", hat: "x...x...x...x...|x...x...x...x..." }],
])

const PUNK = kit("punk", "punk", [160, 200], ["fast", "raw"], "double-time", [
  ["main", "Punk skank beat", { part: "main" }, { kick: "x...x...x...x...", snare: "..x...x...x...x.", hat: "x.x.x.x.x.x.x.x." }],
  ["d-beat", "D-beat", { part: "variation", bars: 2, mood: ["fast", "aggressive"] }, { kick: "x.....x.x.......|x.....x.x.......", snare: "....x.......x...|....x.......x...", open: "x.x.x.x.x.x.x.x.|x.x.x.x.x.x.x.x." }],
  ["fill", "Punk fill", { part: "fill" }, { kick: "x...............", snare: "xxxxxxxx........", tom: "........xxxxxxxx" }],
  ["intro", "Punk intro, floor toms", { part: "intro", bars: 2 }, { kick: "x...x...x...x...|x...x...x...x...", tom: "x.x.x.x.x.x.x.x.|x.x.x.x.x.x.xxxx" }],
])

const POST_PUNK = kit("post-punk", "post-punk", [128, 160], ["cold", "driving"], "straight", [
  ["main", "Post-punk motorik", { part: "main" }, { kick: "x...x...x...x...", snare: "....x.......x...", hat: "xxxxxxxxxxxxxxxx" }],
  ["toms", "Post-punk tom groove", { part: "variation", bars: 2, mood: ["cold", "tribal"] }, { kick: "x.......x.......|x.......x.......", tom: "x.x...x.x.x...x.|x.x...x.x.x.x.x.", snare: "....x.......x...|....x.......x..." }],
  ["fill", "Post-punk fill", { part: "fill" }, { kick: "x.......x.......", snare: "....x...x.x.x.x.", tom: "........x.x.xxxx" }],
  ["intro", "Post-punk intro, hats and kick", { part: "intro", bars: 2 }, { kick: "x...x...x...x...|x...x...x...x...", hat: "x.x.x.x.x.x.x.x.|x.x.x.x.x.x.x.x." }],
])

const METALCORE = kit("metalcore", "metalcore", [120, 200], ["heavy", "aggressive"], "straight", [
  ["double-kick", "Double-kick groove", { part: "main", mood: ["heavy", "relentless"] }, { kick: "xxxxxxxxxxxxxxxx", snare: "....x.......x...", open: "x...x...x...x..." }],
  ["blast", "Blast beat", { part: "variation", feel: "double-time", mood: ["extreme", "aggressive"], bpm: [160, 220] }, { kick: "x.x.x.x.x.x.x.x.", snare: ".x.x.x.x.x.x.x.x", hat: "x.x.x.x.x.x.x.x." }],
  ["breakdown", "Breakdown", { part: "breakdown", feel: "half-time", bars: 2, mood: ["crushing", "heavy"], bpm: [110, 160] }, { kick: "x..x..x...x..x..|x..x..x.........", snare: "........x.......|........x.......", open: "x...x...x...x...|x...x...x...x..." }],
  ["fill", "Metalcore fill, toms and double kick", { part: "fill" }, { kick: "xxxxxxxxxxxxxxxx", snare: "x.x.x.x.........", tom: "........xxxxXXXX" }],
])

const POST_HARDCORE = kit("post-hardcore", "post-hardcore", [140, 180], ["urgent", "emotional"], "straight", [
  ["main", "Post-hardcore groove", { part: "main", bars: 2 }, { kick: "x.....x.x.......|x.....x.x..x....", snare: "....x.......x...|....x.......x...", open: "x.x.x.x.x.x.x.x.|x.x.x.x.x.x.x.x." }],
  ["dance", "Post-hardcore dance beat", { part: "variation", mood: ["urgent", "dance"] }, { kick: "x...x...x...x...", snare: "....x.......x...", open: "..x...x...x...x.", hat: "x...x...x...x..." }],
  ["fill", "Post-hardcore fill", { part: "fill" }, { kick: "x.......x.......", snare: "xxxx....xxxx....", tom: "....xxxx....xxxx" }],
  ["half-time", "Post-hardcore half-time", { part: "half-time", feel: "half-time", bars: 2, mood: ["huge", "emotional"] }, { kick: "x.....x...x.....|x.....x.....x...", snare: "........x.......|........x.......", open: "x...x...x...x...|x...x...x...x..." }],
])

const HARD_ROCK = kit("hard rock", "hard-rock", [90, 132], ["big", "swagger"], "straight", [
  ["main", "Hard rock groove", { part: "main", bars: 2 }, { kick: "x.....x.x.......|x.....x.x..x....", snare: "....x.......x...|....x.......x...", hat: "x.x.x.x.x.x.x.x.|x.x.x.x.x.x.x.x." }],
  ["variation", "Hard rock, open hats on the beat", { part: "variation" }, { kick: "x.......x.x.....", snare: "....x.......x...", open: "x-..x-..x-..x-.." }],
  ["fill", "Hard rock triplet fill", { part: "fill", feel: "triplet" }, { kick: "x.....x.....", snare: "xxx.........", tom: "...xxxxxxxxx" }],
  ["intro", "Hard rock intro, kick and crashes", { part: "intro", bars: 2 }, { kick: "x.......x.......|x.......x.......", open: "x-------........|x-------........" }],
])

const SHOEGAZE = kit("shoegaze", "shoegaze", [96, 132], ["dreamy", "washed"], "straight", [
  ["main", "Shoegaze groove", { part: "main" }, { kick: "x.......x.x.....", snare: "....x.......x...", open: "x.x.x.x.x.x.x.x." }],
  ["floor", "Shoegaze floor toms", { part: "variation", bars: 2 }, { kick: "x.......x.......|x.......x...x...", tom: "x.x.x.x.x.x.x.x.|x.x.x.x.x.x.x.x.", snare: "....x.......x...|....x.......x..." }],
  ["fill", "Shoegaze roll", { part: "fill", mood: ["swelling"] }, { kick: "x...............", snare: "o.o.o.o.xxxxXXXX", open: "x..............." }],
  ["half-time", "Shoegaze half-time", { part: "half-time", feel: "half-time", bars: 2, mood: ["dreamy", "slow"] }, { kick: "x.........x.....|x...............", snare: "........x.......|........x.......", open: "x...x...x...x...|x...x...x...x..." }],
])

const JAZZ = kit("jazz", "jazz", [110, 220], ["swinging", "light"], "swing", [
  ["swing", "Jazz swing ride", { part: "main", bars: 2 }, { hat: "x..x.xx..x.x|x..x.xx..x.x", perc: "...x.....x..|...x.....x..", kick: "o..o..o..o..|o..o..o..o..", snare: "........o...|.....o.....x" }],
  ["comp", "Jazz swing, snare comping", { part: "variation", bars: 2 }, { hat: "x..x.xx..x.x|x..x.xx..x.x", perc: "...x.....x..|...x.....x..", snare: "..o.....o..x|.....o..o...", kick: "x...........|......x....." }],
  ["fill", "Jazz triplet fill", { part: "fill" }, { hat: "x..x........", snare: "...xoxxoxxox", tom: "..........x.", kick: "x..........x" }],
  ["two-feel", "Jazz two-feel", { part: "intro", bars: 2, mood: ["relaxed", "light"] }, { hat: "x..x.xx..x.x|x..x.xx..x.x", kick: "x.....x.....|x.....x.....", perc: "...x.....x..|...x.....x.." }],
])

const BOSSA = kit("bossa nova", "bossa", [110, 140], ["breezy", "warm"], "straight", [
  ["main", "Bossa nova", { part: "main", bars: 2 }, { kick: "x..xx..xx..xx..x|x..xx..xx..xx..x", rim: "x..x..x...x..x..|..x..x...x......", hat: "x.x.x.x.x.x.x.x.|x.x.x.x.x.x.x.x." }],
  ["shaker", "Bossa nova, shaker", { part: "variation", bars: 2 }, { kick: "x..xx..xx..xx..x|x..xx..xx..xx..x", rim: "x..x..x...x..x..|..x..x...x......", perc: "xoxoxoxoxoxoxoxo|xoxoxoxoxoxoxoxo" }],
  ["fill", "Bossa nova fill", { part: "fill" }, { kick: "x..xx..x........", rim: "x..x..x.........", tom: "........x.x.xx.x" }],
  ["intro", "Bossa nova intro, rim alone", { part: "intro", bars: 2, mood: ["breezy", "sparse"] }, { rim: "x..x..x...x..x..|..x..x...x......", hat: "o.o.o.o.o.o.o.o.|o.o.o.o.o.o.o.o." }],
])

const AFROBEAT = kit("afrobeat", "afrobeat", [100, 120], ["hypnotic", "joyful"], "straight", [
  ["main", "Afrobeat groove", { part: "main", bars: 2 }, { kick: "x......x..x.....|x.....x.x.......", snare: "....o..x.o..x..o|....o..x.o..x...", hat: "xxXxxxXxxxXxxxXx|xxXxxxXxxxXxxxXx", perc: "..x...x...x...x.|..x...x...x...x." }],
  ["variation", "Afrobeat, open hat and clave", { part: "variation", bars: 2 }, { kick: "x......x..x.....|x.....x.x.......", snare: "....x.......x...|....x.......x...", open: "..x...x...x...x.|..x...x...x...x.", rim: "x..x...x..x.x...|x..x...x..x.x..." }],
  ["fill", "Afrobeat fill", { part: "fill" }, { kick: "x.......x.......", snare: "....o..x.o..xxxx", tom: "......x.x.x....." }],
  ["intro", "Afrobeat intro, percussion", { part: "intro", bars: 2, mood: ["hypnotic", "sparse"] }, { perc: "x.x.xx.x.x.xx.x.|x.x.xx.x.x.xx.x.", rim: "x..x...x..x.x...|x..x...x..x.x...", hat: "..x...x...x...x.|..x...x...x...x." }],
])

export const DRUM_LOOPS: MidiLoop[] = [...ESSENTIALS, ...BOOM_BAP, ...LOFI, ...TRAP, ...DRILL, ...HOUSE, ...TECHNO, ...DNB, ...REGGAETON, ...FUNK, ...ROCK, ...POP, ...PUNK, ...POST_PUNK, ...METALCORE, ...POST_HARDCORE, ...HARD_ROCK, ...SHOEGAZE, ...JAZZ, ...BOSSA, ...AFROBEAT]
