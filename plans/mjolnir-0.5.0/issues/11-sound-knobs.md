# 11: Four knobs per sound, a pad for two of them, and everything else under more

**What to build:** Each sound shows four knobs named for what is heard, the first two also on an XY pad; *more* opens the whole instrument; *keep as…* puts a sound on the *yours* shelf.

`crates/sounds/knobs.json` gives, for every program on a shelf, the four words (from the spec's list) and each macro's routes; loading a program sets them. Write them by listening where possible and by the program's `about` and its strongest parameters otherwise, and mark in the file which were set without listening, for the owner. *more* is drawn from `params::defs()` in pages (sections, effects, envelopes and LFOs, mod matrix, wavetables), so nothing in it is written per parameter. The seven track knobs move to the track's strip on the mix face (behind `···` on a phone) and stay recordable into a loop.

Every change is the track's: saved in the project, one step of undo per gesture. *keep as…* saves the state under a name in the app's storage (and, on a desktop, as a file in the library folder); *yours* lists them; a kept sound can be renamed and removed.

**Blocked by:** 10, 06a

**Status:** ready-for-agent

**Spec:** `../spec.md`

- [ ] Every shelf program has four named knobs, and turning each changes a render of a held chord (a test)
- [ ] The XY pad moves the first two knobs and is one step of undo per drag
- [ ] *more* shows every parameter `defs()` lists, in its group, with its unit; a parameter added to the engine appears without a change to the interface
- [ ] A changed sound survives saving and opening; undo takes one gesture back
- [ ] A kept sound appears under *yours* in another project
- [ ] The owner's list of knobs set without listening is in this ticket
