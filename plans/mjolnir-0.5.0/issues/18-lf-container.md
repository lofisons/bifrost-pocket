# 18: Reading and writing the `.lf` container

**What to build:** A new crate, `crates/lf`, reads and writes the container of `lf/1` exactly as Bifrost's `docs/lf-format.md` describes it: a zip of stored entries with UTF-8 names and CRC-32, `manifest.json`, `project.json`, `summary.json`, `preview.wav`, `audio/<id>.wav`. No third-party crate; it builds for wasm.

It takes and gives bytes (the host owns files). It reads the manifest and the JSON at once and audio on demand; keeps unknown manifest fields and unknown entries; copies an unchanged recording byte for byte from the file it read; refuses a newer major version with a message that says what to do, and opens a newer minor with a notice. The project is handed on as a JSON tree: this ticket does not interpret it.

Start `tests/fixtures/lf/` with project files written by Bifrost 0.7.0: an empty project, the example song, one with recordings, one with a plugin, buses and automation. Ask the owner for them; until they arrive, build fixtures from the format's worked example and say so here.

**Blocked by:** none

**Status:** ready-for-agent

**Spec:** `../spec.md`

- [ ] Every fixture is read and written back with the same entries, and every entry but the manifest's `app`, `version` and `written` byte for byte
- [ ] An unknown manifest field and an unknown entry (`extra/thing.json`) survive a read and a write
- [ ] `lf/1.4` opens with a notice; `lf/2.0` is refused with a sentence that says to update
- [ ] A file written by the crate opens with a standard unzip
- [ ] The crate builds for wasm with no dependency outside the workspace
