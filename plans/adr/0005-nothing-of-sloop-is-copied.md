# Nothing of Sloop's code or sound is copied

Sloop is a groovebox firmware for the M-VAVE FM-1, and part of what prompted this release: a whole song from one small box. It is licensed GPL-3.0. Mjolnir is MIT, and its code is vendored into Bifrost.

Porting Sloop's synthesis or sequencer from C to Rust would make Mjolnir a derivative work and oblige Mjolnir, and everything that links it, to be GPL-3.0. So Mjolnir takes from Sloop only what cannot be owned: the aim, and the way a small set of controls is made to go a long way. It supports the FM-1 as a controller, from what the device sends over MIDI.

## Consequences

- No file of Sloop's (source, wavetable, preset, sample) enters this repository, and no code is written by reading its source and translating it.
- Sounds in that spirit are designed in Mjolnir's own instrument, by ear, in a later release.
- The controller layout is made from the device's public MIDI documentation and from the device.
