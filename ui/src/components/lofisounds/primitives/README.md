# The headless primitives

Behaviour without a look: the knob's and the fader's pointer, wheel, keys,
typed values, scales, ARIA, and change versus commit. They are audio/ui's
(github.com/ouestlabs/audio-ui), written on the UI SDK's kernel
(`@ui-sdk/core`, `@ui-sdk/react`), copied here whole under its MIT licence
(`LICENSE-audio-ui.txt`) and now lofisounds' to change. Nothing in lofisounds
fetches them from audio/ui any more: lofisounds' components import them from
this folder.

| Folder | What | Adapter |
|---|---|---|
| `primitive.ts` | what every primitive shares: details of a change, the editable readout, CSS helpers | — |
| `knob/core.ts` | the knob: vertical, circular or revolution drag, log scales, reset, keys | `knob/react/` |
| `fader/core.ts` | the fader: drag, jump to a click, keys, editable value | `fader/react/` |
| `plot/core.ts` | several points on one surface (an EQ's bands), each the UI SDK's 2-D slider (`createArea`): which point a press is for, and its focus. lofisounds' own, not audio/ui's | `react/Plot.tsx` |

They pin `@ui-sdk/core` and `@ui-sdk/react` at `0.1.0-beta.17`. (audio/ui wrote them with a Svelte adapter; lofisounds is React only.)

## Changed here

- `fader/core.ts` takes a `scale` (as the knob does): a fader's travel can be a taper, so a level is set in dB on a fader that spends its length where the ear needs it.
- The knob's public state carries `percent` and `anchorPercent`, and the fader's `share`: lofisounds draws from the primitive's own state, so the drawing and the behaviour never disagree (a draft mid-drag, a log scale, a clamped value).
- A small turn (a drag of 12 px or less that changed the value) is committed, not taken as a tap: only a press that changed nothing is a tap.
- A step of 0 (continuous, as a log knob is) is written to the range input as `step="any"`, so typing and a screen reader's steps are not snapped to whole units.
- A typed value reads the minus sign the readout prints (U+2212) as well as `-`.
