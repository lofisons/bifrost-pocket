# 22: Start a beat from a style

**What to build:** *start a beat* on the first screen (and *new* on the set face) shows cards: empty first, then lo-fi, boom bap, trap, drill, house, techno, drum and bass, reggaeton, pop, rock, funk. A style is data (`ui/src/lib/styles.ts`): a tempo, a key, a kit, its genre's *main* drum loop, and the sounds a bass and a keys track would take.

Touching a card plays that style's beat at once; *start* makes the project with the kit track playing in the grid's first loop. *add a track* then offers "bass" and "keys" first, with the style's sounds. The first screen has three choices: *start a beat*, *listen first*, *learn* (the last leads to ticket 24's list; until then it is hidden).

**Blocked by:** 21

**Status:** ready-for-agent

**Spec:** `../spec.md`

- [ ] From a fresh install to a playing beat is two touches
- [ ] Every style's kit, loop and sounds exist (a unit test loads each)
- [ ] *empty* gives exactly what 0.4.0's *start a beat* gave
- [ ] The cards fit 360 wide without sideways scrolling
