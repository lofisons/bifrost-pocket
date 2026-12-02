# Hints, words and lessons

How Mjolnir teaches. Three layers, from lightest to fullest: a **hint** on every control, a sentence for each music **word**, and **lessons** done by playing.

The voice, everywhere: second person, present tense, lowercase labels, no exclamation marks, no praise ("great job"), no jargon without its plain word first. A step says what to do, never why the person is wrong.

## Hints

`ui/src/lib/hints.ts`:

```ts
export const HINTS: Record<string, { en: string; es: string; term?: string; keys?: string }> = {
  "strip-room": { en: "how much of this track goes to the room", es: "cuánto de esta pista va a la sala", term: "reverb send" },
  "play":       { en: "play, or stop", es: "tocar, o parar", keys: "space" },
}
```

- The key is the part's `data-mjolnir` name. A part that repeats (a strip per track) has one hint.
- Shown as `text · term · keys` on the status line: on hover with a pointer; in hint mode (`?` at the foot) on touch, where a touch shows the hint and does nothing else.
- A unit test walks the built app's `data-mjolnir` names and fails on one with no hint, or with a hint in only one language.
- At most twelve words in English.

## Words

Nine, each one sentence, shown from the help sheet and under a lesson step that uses the word (the word is underlined in the step; a touch opens its sentence).

| Word | English | Spanish |
|---|---|---|
| beat | the pulse you tap your foot to | el pulso que marcas con el pie |
| bar | a group of beats, usually four, that the music counts in | un grupo de pulsos, casi siempre cuatro, en que se cuenta la música |
| tempo | how fast the beats go, in beats per minute | qué tan rápido van los pulsos, en pulsos por minuto |
| loop | a short piece, a bar or a few, that repeats | un trozo corto, de uno o pocos compases, que se repite |
| section | a part of a song: every track's loop for that part, side by side | una parte de la canción: el loop de cada pista para esa parte |
| key | the home note of the song and the family of notes that sound right with it | la nota base de la canción y la familia de notas que suenan bien con ella |
| scale | that family of notes, in order | esa familia de notas, en orden |
| chord | several notes of the key played together | varias notas de la tonalidad tocadas a la vez |
| swing | playing every second small step a little late, so the beat leans | tocar cada segundo paso un poco tarde, para que el ritmo se incline |

## Lessons

### Format

`ui/public/lessons/<id>.json`, and the set it starts from as `ui/public/lessons/<id>.lf` (omitted when a lesson starts from an empty set).

```json
{
  "id": "first-beat",
  "title": { "en": "your first beat", "es": "tu primer ritmo" },
  "about": { "en": "a kick, a snare and hats, in four steps", "es": "bombo, caja y platillos, en cuatro pasos" },
  "minutes": 2,
  "steps": [
    {
      "say": { "en": "touch steps 1 and 9 on the kick's lane", "es": "toca los pasos 1 y 9 en la línea del bombo" },
      "at": "lane:kick",
      "done": { "is": "lane-has", "track": 0, "pad": "kick", "steps": [0, 8] }
    }
  ]
}
```

- `at` is a `data-mjolnir` name, optionally with `:` and which one. It is ringed, and scrolled into view. The lesson opens the face and the track the part is on if they are not already open.
- `done` is one predicate, or `{ "all": [...] }` / `{ "any": [...] }` of them. It is checked on every answer from the engine and every status. A step can have `"skip": true` to show *next* from the start (for steps that are about listening).
- A lesson is data. It cannot run code, call an action or change the project: the person does everything.

### Predicates

| `is` | True when |
|---|---|
| `playing` | the transport plays (`stopped` for the opposite) |
| `played-for` | it has played `bars` bars since the step began |
| `face` | the face `name` is open; with `track`, inside that track; with `page` (`sound`, `fx`, `more`), on that page |
| `lane-has` | the pattern in hand of `track` has notes of `pad` at each of `steps`; with `count`, at least that many notes on the lane |
| `notes` | the pattern in hand of `track` has at least `count` notes; with `distinct`, at least that many different pitches; with `together`, at least that many starting on one step |
| `loop-kept` | `track` has a pattern in `section` |
| `sections` | at least `count` sections hold a loop |
| `clips` | the timeline holds at least `count` clips; with `bars`, the song is at least that long |
| `sound` | `track`'s sound is on shelf `shelf`; or is not the one the lesson began with (`changed: true`) |
| `knob-moved` | the control named `at` has moved by at least `by` (0–1) since the step began |
| `value` | project value `path` (`bpm`, `swing`, `key.root`, `key.scale`) is `equals`, or between `min` and `max` |
| `effect` | `track` (or `master`) has an effect of `kind` |
| `mixed` | the mix has been run since the lesson began |
| `compared` | compare was held for at least a second |
| `exported` | an export finished |
| `tracks` | the project has at least `count` tracks; with `kind` |

A unit test evaluates every predicate against small made-up projects, and loads every shipped lesson to check that each `at` names a part that exists and each `done` uses only this list.

### How a lesson runs

- Opened from *learn* (first screen, set face). The list shows each lesson's title, what it is about, its minutes, and a mark when done.
- It opens its set as a new project named after the lesson. The step strip sits above the foot: the text, `2 of 5`, *back*, *leave*. It never covers the part it points at; on a phone it is at most three lines.
- When a step's `done` turns true the strip shows the next step after half a second. Nothing plays a sound or flashes for "correct".
- After the last step: "that's the lesson. this set is yours → keep playing, or pick another." *leave* at any time keeps the set.
- Done marks are kept in the app's storage (`mjolnir.lessons`), never in a project.

### The ten lessons

Each line is a step; the predicate it ends on is in brackets.

**1. your first beat** (empty set, a kit; 2 min)
1. press play. nothing sounds yet: that moving line counts four beats, one bar [playing]
2. touch steps 1 and 9 on the kick's lane [lane-has kick 0, 8]
3. now the snare, on 5 and 13 [lane-has snare 4, 12]
4. hats on every other step [lane-has hat, count 8]
5. listen to it go round twice. that is a loop [played-for 2]

**2. make it lean** (starts from lesson 1's beat; 2 min)
1. touch the tempo and bring it down to somewhere near 80 [value bpm 70–90]
2. open set and turn swing up a little [value swing 15–60]
3. hold a hat step and lower its level, so some hats are soft [knob-moved note-level]
4. give one hat a chance of sounding of less than a hundred, and listen: it changes each time round [knob-moved note-chance]

**3. start from a loop** (empty set, a kit; 2 min)
1. touch the empty loop, then *start from a loop* [face loops shelf open]
2. pick a genre and touch a few beats. each plays as you touch it [played-for 1]
3. keep the one you like [loop-kept track 0]
4. it is ordinary notes now. change one step [lane-has, changed]

**4. a bass line in key** (a beat is there; 3 min)
1. add a track: keys. choose a sound from the bass shelf [sound shelf bass]
2. play the pads under the roll. every one fits: they are the notes of the song's key [notes count 0, skip]
3. press rec and play a few notes over the beat, then stop [notes count 3]
4. or write them: touch the roll where a note should start [notes count 4]

**5. chords** (beat and bass are there; 3 min)
1. add another keys track with a sound from pianos or pads [sound shelf pianos|pads]
2. turn chords on. now one pad plays several notes of the key together [face track page notes, chords on]
3. write one chord at the start of each bar [notes together 3, count 6]
4. try *start from a loop* here too: the shelf shows chord progressions [skip]

**6. make the sound yours** (a keys track; 3 min)
1. open sound. touch other sounds on the shelf while it plays [sound changed]
2. turn the first knob and listen to what it does [knob-moved sound-knob-1]
3. drag a finger across the pad: that is two knobs at once [knob-moved sound-xy]
4. open fx and add tape echo [effect tape echo]
5. *keep as…* saves this sound to yours, for any song [skip]

**7. a second section** (one section full; 2 min)
1. hold the letter a and copy the row to the next [sections 2]
2. in b, change the drums: take the kick out of the first bar [lane-has, changed]
3. touch a, then b: each letter plays its whole row [played-for 2]

**8. a song on the timeline** (two sections; 3 min)
1. open timeline. with section a chosen, touch *add to the end* twice [clips 2]
2. choose b and add it once, then a again [clips bars 16]
3. press play here: now the song plays from the start, not a loop [played-for 4]

**9. mix it** (a small song; 3 min)
1. open mix and touch *mix it*. choose a genre [mixed]
2. hold *compare* to hear it as it was [compared]
3. the faders moved. move one yourself: it is yours now, and mixing again will leave it [knob-moved strip-level]
4. read the notes, if there are any [skip]

**10. finish and share** (a mixed song; 2 min)
1. open export and choose *the song* [face export]
2. export it [exported]
3. *the project* gives you one file with everything in it. it opens here, and in Bifrost on a desktop [skip]

A lesson's text in Spanish is written with it, not after. The texts above are the English; the Spanish is written in ticket 24 by the same hand and read by the owner.
