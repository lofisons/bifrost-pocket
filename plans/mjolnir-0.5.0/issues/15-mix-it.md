# 15: One key mixes the song

**What to build:** *mix it*, at the top of the mix face, makes the song sound balanced for a genre, as ordinary values and one step of undo (spec: mix it).

It asks for the genre the first time and keeps it in the project. Each track's part comes from its sound (kit, shelf), then its name, then how it sounds; each track is bounced alone without the mix's own processing; `auto_mix` and `fit_master` do the arithmetic; the result is written as the track's volume and pan, its **mix chain** effect with the settings learned, its room and echo sends, the room's and the echo's settings and the pump for the genre, and a mix chain on the master before the lo-fi and the limiter. Write and test the table that translates the mixing engine's room, echo and lo-fi numbers onto Mjolnir's (`sources.md`).

Each value written is remembered beside it: mixing again replaces values the person has not moved and leaves the rest. A lock on a strip makes the mix skip it. The mix chain's page: its curve on the plot with four bands to drag, the compressor's reduction, its knobs. The key shows progress while it bounces; the song keeps playing.

**Blocked by:** 13, 14

**Status:** ready-for-agent

**Spec:** `../spec.md`

- [ ] A small song mixed in each of the nine genres lands within 0.5 LU of the genre's loudness, under −1 dB (engine test)
- [ ] After mixing, a fader the person moves is kept by the next mix; the others are replaced (unit test on the marks)
- [ ] A locked track is untouched
- [ ] Undo after a mix restores every value in one step, and says "mix (genre)"
- [ ] A kit is mixed as drums and a sound from the bass shelf as bass without being asked
- [ ] The whole flow works with a thumb at 360 wide and takes under ten seconds for the demos on a phone
