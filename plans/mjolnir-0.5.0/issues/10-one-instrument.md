# 10: Every melodic sound is a program of one instrument

**What to build:** **Measure first.** Before anything else, run the instrument in the wasm build and report the cost (spec: cost) on a desktop and on a real phone, in this ticket. If the budget is missed, apply the spec's fallbacks and report again. Stop and write to the owner if it cannot be met.

Then: a melodic track plays an instance of the instrument and keeps its whole state; a drum track keeps the kit player. The shelf is one list by kind with no maker (`crates/sounds/shelf.json`; spec: the shelf), drawn in `Sound.svelte` with the picker's manners: pressing a sound plays it and puts it on the track with the shelf still open; arrows try the next. A 0.4.0 track opens on the program that plays the same sound; sounds the instrument does not carry keep loading through `mjolnir-sounds`. A program's own reverb is bypassed while its track sends to the room.

The piano's recordings leave the wasm module: a separate file fetched on the first piano, decoded off the audio path, cached for offline, carried inside the desktop and Android packages; the track shows "loading" until it sounds.

**Blocked by:** 09a

**Status:** ready-for-agent

**Spec:** `../spec.md`

- [ ] The cost on the reference phone and on a desktop is written here, against the budget, with the device named
- [ ] Every program and every library sound is on exactly one shelf (a test), and no maker's name or suffix is shown
- [ ] Each 0.4.0 sound renders the same before and after (a test compares renders)
- [ ] The three demos open and sound as before
- [ ] The wasm module is not more than 1 MB larger than before; the piano file is fetched once and works offline afterwards
- [ ] A set with a kit and eight instrument tracks plays on the reference phone without a dropped block for a minute
