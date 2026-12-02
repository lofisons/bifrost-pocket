# Values (priority 1)

- **Controlled.** Give a part `value` and take `onValueChange`; never keep a
  second copy of the value inside the app's component.
- **Change while turning, commit when let go.** `onValueChange` is for
  hearing it (a live action to the engine); `onValueCommitted` is for undo
  and saving. One gesture (a drag, a notch of the wheel, a key) is one step
  of undo, never one per pixel. In an app's `kit/` wrapper: call the app's
  "gesture starts" before the first change and "ends" at the commit.
- **Units.** A part shows and takes its value in its unit ("84 bpm",
  "1.2 kHz", "−6.0 dB"): set `min`/`max` in that unit and a `format`. A typed
  number is in the unit shown.
- **Scales.** `scale="log"` for frequency, resonance, ratios. A pan or a
  detune has `anchor` at its middle, so its travel is drawn from there.
- **Reset.** `defaultValue` is where a double click returns: the value a
  thing has when it is new.
- **Steps.** Set `step` to what the ear can tell apart (1/1000 of the range
  is the default) and `largeStep` to a tenth.
