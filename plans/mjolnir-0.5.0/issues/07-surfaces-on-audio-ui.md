# 07: Pads, keys, lanes, the roll, the timeline and waveforms are audio/ui's

**What to build:** The playing surfaces and the editors are audio/ui's parts: pads (lit as hard as they are struck), the piano (a glide under a held finger, playable from the computer keyboard), the sequencer for drum lanes, the piano roll, the timeline, and the waveform. Where a part must look or behave as Mjolnir's own (the roll showing only the notes of the key; a touch that travels scrolling and writing nothing; hold for a step's level, chance and repeats; lanes that appear when a pad is played), it is the headless primitive with Mjolnir's sheet, and the behaviour is kept exactly.

One wheel scheme for the roll and the timeline (wheel scrolls; ctrl wheel zooms on the pointer; shift wheel goes sideways). A readout beside the pointer while a note or a clip is dragged (bar.beat). The transport and the readouts on the screen are the transport bar and LCD.

Then look at everything: every face and sheet, at 360, 412, 1280, 1440 and 1920 wide, light and dark, and fix what reads in one and not the other.

**Blocked by:** 06a

**Status:** ready-for-agent

**Spec:** `../spec.md`

- [ ] Every gesture in `guide/GUIDE.md` still does what the guide says, on touch and with a pointer
- [ ] The roll, the drum lanes and the timeline keep their Playwright tests, finding parts by `data-mjolnir`
- [ ] Scrolling the roll with a finger still writes nothing
- [ ] Screenshots of every face and sheet at the five widths in both themes are kept, and a person has looked at them
- [ ] No home-made control or surface component is left that audio/ui has a part for
