# The headless primitives

Behaviour without a look: the knob's and the fader's pointer, wheel, keys,
typed values, scales, ARIA, and change versus commit. They are audio/ui's
(github.com/ouestlabs/audio-ui), written on the UI SDK's kernel
(`@ui-sdk/core`, `@ui-sdk/svelte`), copied here whole under its MIT licence
(`LICENSE-audio-ui.txt`) and now lofisounds' to change. Nothing in lofisounds
fetches them from audio/ui any more: lofisounds' components import them from
this folder.

| Folder | What | Adapter |
|---|---|---|
| `primitive.ts` | what every primitive shares: details of a change, the editable readout, CSS helpers | — |
| `knob/core.ts` | the knob: vertical, circular or revolution drag, log scales, reset, keys | `knob/svelte/` |
| `fader/core.ts` | the fader: drag, jump to a click, keys, editable value | `fader/svelte/` |

They pin `@ui-sdk/core` and `@ui-sdk/svelte` at `0.1.0-beta.17`.
