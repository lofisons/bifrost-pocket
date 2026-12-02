# A project is saved as Bifrost's `.lf`, and Mjolnir's model takes its shape

Up to 0.4.0 Mjolnir saved a set as `.mjolnir`: JSON holding the project and every recording as base64. Bifrost saves `.lf`: a stored zip with a manifest, the project as JSON and each recording as a WAV. From 0.5.0 Mjolnir saves only `.lf`, in the schema Bifrost's `docs/lf-format.md` defines, and its own model changes to that schema's shape (string ids, lanes, clips in beats, an effect list, recordings beside the project) instead of converting at the door.

We chose this because the two apps are one workflow: a song sketched on a phone is finished at a desk and carried back. Two formats with a converter between them means every feature is mapped twice and drifts; one schema means a field has one meaning. Bifrost's own decision (its ADR 0001) already says Mjolnir will follow its schema rather than keep a private section.

## Considered options

- **Keep `.mjolnir`, add import and export of `.lf`.** Least work now; every round trip loses whatever the converter does not know, and the two models drift for ever.
- **`.lf` as a container with Mjolnir's own project inside** (a `mjolnir/project.json` entry beside Bifrost's). Lossless for Mjolnir, but two copies of one song that disagree as soon as either app edits it.
- **`.lf` with Mjolnir's model reshaped to it** (chosen).

## Consequences

- What lf has no place for (the loops grid, a pad beyond the eight named drums, motion inside a loop) is written as extra fields, which the format obliges every reader to keep, and proposed to Bifrost as `lf/1.1`.
- Mjolnir keeps what it does not understand: the JSON it read is kept and what it knows is laid over it.
- A reshaped model touches the controller, the engine and every action. It is done once, behind the test that every 0.4.0 demo still renders the same.
- `.mjolnir`, `.yggdrasil` and sets in the browser's storage are read and converted; they are never written again.
