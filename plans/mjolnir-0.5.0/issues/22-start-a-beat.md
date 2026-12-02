# 22: Start a beat from a style

**What to build:** *start a beat* on the first screen (and *new* on the set face) shows cards: empty first, then lo-fi, boom bap, trap, drill, house, techno, drum and bass, reggaeton, pop, rock, funk. A style is data (`ui/src/lib/styles.ts`): a tempo, a key, a kit, its genre's *main* drum loop, and the sounds a bass and a keys track would take.

Touching a card plays that style's beat at once; *start* makes the project with the kit track playing in the grid's first loop. *add a track* then offers "bass" and "keys" first, with the style's sounds. The first screen has three choices: *start a beat*, *listen first*, *learn* (the last leads to ticket 24's list; until then it is hidden).

**Blocked by:** 21

**Status:** done

**Spec:** `../spec.md`

- [x] From a fresh install to a playing beat is two touches
- [x] Every style's kit, loop and sounds exist (a unit test loads each)
- [x] *empty* gives exactly what 0.4.0's *start a beat* gave
- [x] The cards fit 360 wide without sideways scrolling

## Comments

`ui/src/lib/styles.ts`: eleven styles after *empty* (lo-fi, boom bap, trap, drill, house, techno, drum and bass, reggaeton, pop, rock, funk), each a tempo inside its loop's range, a key, a kit, its genre's *main* drum loop from the shelf, and the bass and keys sounds the add menu then offers. `styles.test.mjs` checks every kit and sound is one the engine has (read from `crates/sounds/src/model.rs`), every loop exists, fits and places, and every tempo is in its loop's range.

*start a beat* (first screen) and *new set* (set face) show the cards (`StyleCards.svelte`). *empty* is exactly 0.4.0's start a beat. Touching a style makes the set (`startStyle`: the kit with its beat written by `write_loop`, its tempo and key, the other tracks left out) and plays it at once; another card replaces it; *start* closes the welcome. *add a track* in a styled set offers "bass" and "keys" first with the style's sounds. Playwright: fresh install → *start a beat* → *boom bap* is two touches to a playing loop, the cards fit 360 wide, *start*, then *add a track → bass* makes a bass track with the style's sound.

The third choice of the first screen, *learn*, stays hidden until ticket 24, as the ticket says. A style's sounds are today's presets; they become the instrument's programs with ticket 10.
