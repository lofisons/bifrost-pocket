# Changelog

## 1.0.0 (unreleased)

- **Bifrost Pocket**, grown out of Mjolnir: Bifrost's sketchbook, a lite app for sketching beats on the go whose sketches are finished in Bifrost. It wears Bifrost's icon, the crayon rainbow road. It is an app of its own beside Mjolnir: its own Android package (`com.lofisons.bifrostpocket`) and desktop app id, its own settings, library and projects folder; Mjolnir's are left to Mjolnir. Old `.mjolnir` sets still open from *open a file*.
- **Motion, polished** after Emil Kowalski's rules (lofisounds' `rules/motion.md`): a key gives under the finger, menus and dialogs grow from where they were opened and leave faster than they came, a face arrives with a fade, and a tap on a phone leaves no hover lit behind. With less motion asked for, nothing travels.
- **Polished for a phone**, a second pass after Emil Kowalski's skills: the status bar follows the light or dark theme; no pull-to-refresh, swipe-back or rubber band; a fullscreen help or notice clears the notch and the home bar; what a key opens (a face, a sheet, help) is there at once, with no motion; fields don't zoom the page on an iPhone; keys and switches answer a tap at once and a long press opens no callout; a list's open key shows it is open; a step's level follows the finger.
- **The colours are yours to choose**, quietly (lofisounds 2.0.5 to 2.0.8): one line on the set face under *this device* opens the colour scheme, a sub-menu printed as lofisounds prints it (in English). lofisons' own following the system's light or dark is the default; under the system, light or dark, the schemes printed in it (soft paper in the light, soft carbon and AMOLED among the darks, gruvbox, nord, solarized and the other famous ones). *make your own* opens a further sub-menu: a paper, an ink and an accent, and whether the ink reads. Only the colours change: the edges, the keys and the faces stay as they are. The choice is kept on the device and the first frame is painted in it; the browser's bar, the phone's bars in the Android app and the desktop window follow it.
- **The page can be zoomed** with two fingers, on a phone and in the Android app; the playing surfaces (pads, keys, the roll, knobs) still take every touch, so a chord never zooms.
- **Send to bifrost**, on the set face (and File → Send to Bifrost, ctrl shift b, on a desktop): the sketch is written into Bifrost's projects folder, under a name of its own, and opened in Bifrost when it is installed; the project here stays as it is. On a phone or in a browser it is saved as a `.lf` to open in Bifrost.
- **No controller comes bound**: the layout made for the M-VAVE FM-1 is gone (the FM-1 has a project of its own). Any controller can still be learned.
- **The desktop app saves files.** Save (ctrl s) writes the `.lf` the project was opened from or last saved to; Save As (ctrl shift s) another, and works on that one; Save a copy writes one and stays. The title has a dot while there are changes the file does not hold, and closing, a new project or another file asks *save, don't save, cancel*. A file is written beside the old one and put in its place, and the last three versions are kept, dated, in the folder's `backups`.
- **Nothing is lost in a crash** on a desktop: the changes are kept beside the file a moment after each one and offered back at the next start; a clean close leaves nothing behind.
- **The projects folder**: on a desktop the set face lists the `.lf` files in Documents/Bifrost Pocket and the files opened lately from elsewhere, with *show the folder*. Projects kept by an earlier desktop version are carried into the folder once.
- `bifrost-pocket song.lf`, a double click or *open with* opens the file in the one window, also when Bifrost Pocket is already running. Bifrost Pocket opens `.lf` as an editor without taking it from Bifrost.
- **On Android** a project shared from another app opens in Bifrost Pocket, as one tapped in a file manager does, and *save this project to a file* offers the copy to another app through the share sheet as well as keeping it in Downloads/Bifrost Pocket.
- **Offline**: the installed web app keeps the instrument, the workers and the demos from its first visit, and opens `.lf` files from the system.
- **A newer version** is looked for at start: one line on the status bar with a link to its page. Nothing is downloaded.
- **One export sheet**, from the timeline, the set face and ctrl e: the song; this section as a loop; one file per track; MIDI; or the project as `.lf`, in WAV of 16 or 24 bits. It opens on the choices made last time, says how far it is, can be cancelled (nothing is given), and hands several files over as one zip. A bounce that would clip is lowered as a whole, and the sheet says by how many dB. The song's first thirty seconds become the project's preview, which plays from the list of projects.

## 0.5.0b

The first half of 0.5.0, drawn in lofisons' own parts. What is left of 0.5.0 comes as 0.5.1 (`plans/mjolnir-0.5.1/README.md`).

- **lofisounds**: the knobs with their ring of ticks and the hairline faders are back, now as lofisons' own library of audio parts, on solid ground: drag, wheel, arrows, typing a value and screen readers work the same everywhere, and a fader's level is drawn in the track's colour under it. Icons on play, stop, rec, undo, redo, back and the tuner.
- **The interface is React**, on the UI SDK, as every lofisons app's is: the same screens, words and gestures, drawn by the same parts as the other apps. Nothing to learn again.
- **Start a beat** asks for a style (lo-fi, boom bap, trap, drill, house, techno, drum and bass, reggaeton, pop, rock, funk) and plays its beat at once; *empty* is the set it made before. Adding a track then offers the style's bass and keys first.
- **A shelf of 226 ready-made loops** (beats, bass lines, chords, arps, leads, in thirty genres), placed in the song's key and time: touch one to hear it on the track while the song plays, *keep* writes it as ordinary notes, *next* tries another. From a cell's menu, or *edit* inside a track.
- **How loud the song is**: under the master, its loudness (LUFS) and peak while it plays; *notes* listens to the song and each track and says what to fix, in English and Spanish.
- **A tuner**, behind the tuning fork on the top bar: thirteen tunings for guitar, bass and ukulele, A4 from 430 to 450 Hz, and a reference tone. It takes the microphone only while it is open.
- **Any MIDI controller can be learned**: right click or hold a knob, a fader, a pad, a punch key or play, choose *learn*, move a knob or press a key. A learned knob takes over without jumping. Layouts are kept per controller and can be exported and imported from the set face. A controller with nothing learned plays as before.
- **The lofisons look**: Geist, light or dark as the system is, square corners, lofisounds' knobs, faders and meters with the UI SDK's menus, every control at least 40 high under a finger, and track colours taken from the new icon: a hammer in crayon, cut to the same squircle on every system.
- Mjolnir is only an instrument: the agent door (the Model Context Protocol server, the desktop app's Agent menu and its local port) and the VST 3 build are gone. Making music with an assistant is what Bifrost is for, and Bifrost plays Mjolnir's sounds; each door was a server, a menu and a protocol to keep up on three platforms for a use the sibling serves better.
- A synth sound can be renamed.

## 0.4.0

The same instrument with less on screen: every option is still there, one touch further in.

- A first visit asks one thing: **start a beat** or **listen first**.
- Loops shows the rows in use and one to grow into; empty cells stay quiet until the pointer or a finger is near. A section's tools moved into its letter's menu, with **rename**.
- Drums are lanes of steps, one per sound, with the pads under them and a fold for the pads. **edit** holds beats to start from and hats to lay over them.
- Inside a track there is one row at the top: back, the tracks, the section, and **sound**.
- The key and the tempo are changed on the screen, from any face.
- Timeline: one section in hand instead of a picker on every lane; fades, zoom and clear behind **edit**.
- Mix on a phone: each strip shows its level and gates; `···` opens its pan, room and echo.
- A new melodic loop starts two bars long. A new set opens on the loops.
- Escape closes the sheet or menu that is open and leaves the track where it is.

## 0.3.0

Less in the way between an idea and a loop.

- The notes view is rebuilt around the piano roll: one line of tools (note length, bars, chords, edit) that open as sheets over the roll, a keyboard that folds away, taller rows and bigger grips on touch, and a picked note's detail in the bar, so nothing jumps.
- Hold a loop, or right click it: open, copy, paste, copy to the next free row, delete. On a track's name: open, mute, remove. On a section's letter: play the row, copy it to the next empty row, clear it.
- `+` adds a track from a menu where the hand is, and the new track opens on its sounds. New tracks start with a sound that is on the shelves (the Shadow kit, the soft piano).
- The tempo is changed on the screen: touch the bpm for −, +, and tap.
- Drums: a step's detail opens when the step is held, in the header's own line, so the pads never move. Writing a step no longer opens it, and the right button no longer switches a step off.
- A phone gives the screen less height and the work more.
- The song face is called **timeline**.
- English until another language is chosen in `set`: following the device's language left stray translated words on an English screen.

## 0.2.0

- A VST 3 instrument for Windows, macOS and Linux: the 45 sounds, the seven knobs, tape, vinyl and warmth, and the ready-made drum loops in time with the host's song.
- A public site (`site/`, built into `docs/`): a front page with the instrument playing inside it, and the web app under `app/`.

- The piano roll writes a note only on a tap: a finger that scrolls the sheet, up, down or sideways, leaves it untouched.
- A loop told to stop shows it (a red light, dimmed notes) while it plays out its bar; a second touch stops it at once instead of starting it again.
- **move** carries every note of a loop to another octave or another note of the key.
- **harmony** doubles a loop at a third, fourth, fifth, sixth or octave of the key, above or below.

## 0.1.0

The first Mjolnir.

- Loops, drum steps, a piano roll, chords, capture and recording.
- Sounds from lofisons' own tracks (two kits, two chop kits, subs, airs, leads), seven real instruments, a ten-engine macro synth with 24 sounds, three synth kits, and your own samples.
- One plate reverb and one tape echo for the whole mix; pump; tape, vinyl and warmth; eight punch effects.
- A mixer, a lane timeline, export of mix, stems, MIDI and single rows.
- A library of sets, three demos, files you own.
- English and Spanish; dark and paper; MIDI in.
- A web app that installs and works offline; desktop apps for Linux, Windows and macOS; an Android app.
