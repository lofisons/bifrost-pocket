# The audio parts are lofisounds, lofisons' own, not audio/ui's

0.5.0 began moving Mjolnir's controls to audio/ui's styled components (ticket 06a). Seen side by side, Mjolnir's own drawing (the knob with its ring of ticks and a needle, the fader as one hairline with a narrow cap, the thin keys, the roll and the timeline in the track's colour) reads better than audio/ui's lyra look, and is already lofisons' in every way that matters. So the look stays lofisons', and becomes a library of its own, **lofisounds**, in the standard's repository, which is to be renamed after it.

What was good in audio/ui stays, as conventions and as code: the headless primitives (pointer, wheel, keys, typed values, ARIA, change versus commit, on the UI SDK) are copied into lofisounds under their MIT licence and are lofisounds' to change; the split between behaviour and drawing; copying parts into an app rather than depending on a package; controlled values with change and commit; `data-slot` parts and state attributes; silent displays; live data outside the framework; a skill with rules by priority. audio/ui itself, its registry, its CLI, its skills and its styled sheets are no longer used.

## Consequences

- ADR 0004's "audio/ui comes as Svelte primitives" now reads: lofisounds comes as Svelte components on its own copy of those primitives; Svelte stays.
- The tickets of 0.5.0 that say "audio/ui" mean lofisounds (`plans/mjolnir-1.0.0/README.md`).
- A part lofisounds lacks is drawn in lofisounds first (its skill's `new-parts` rule), not in the app.
- Bifrost, in React, needs lofisounds' React adapter, which is on lofisounds' roadmap.
