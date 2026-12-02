# Sound in the page (priority 1)

- **Start on a gesture.** An AudioContext begins suspended: resume it on the
  first click or key.
- **Never jump a parameter.** From a knob or fader, ramp (`setTargetAtTime`,
  or a short linear ramp; inside an engine, a smoothed value). Jumps click.
- **Think in dB, set in gain**: `gain = 10 ** (dB / 20)`. Leave headroom;
  lower a whole bounce rather than clip it, and say by how much.
- **Time on the audio clock.** Anything rhythmic is scheduled ahead on the
  audio clock (or in the engine), never with `setInterval`.
- **Live data stays outside the framework.** Meters, scopes, playheads and
  tuner needles read a source (`subscribe`, `getSnapshot`) and write one style
  or a canvas; the app's state is not touched thirty or sixty times a second.
  `Level` is the pattern.
- **Heavy sound off the main thread**, in an AudioWorklet or a native
  engine; the interface sends only what changed.
- **Clean up**: disconnect, stop and release the microphone when a part
  closes (the system's light must go out).
