# 18: Reading and writing the `.lf` container

**What to build:** A new crate, `crates/lf`, reads and writes the container of `lf/1` exactly as Bifrost's `docs/lf-format.md` describes it: a zip of stored entries with UTF-8 names and CRC-32, `manifest.json`, `project.json`, `summary.json`, `preview.wav`, `audio/<id>.wav`. No third-party crate; it builds for wasm.

It takes and gives bytes (the host owns files). It reads the manifest and the JSON at once and audio on demand; keeps unknown manifest fields and unknown entries; copies an unchanged recording byte for byte from the file it read; refuses a newer major version with a message that says what to do, and opens a newer minor with a notice. The project is handed on as a JSON tree: this ticket does not interpret it.

Start `tests/fixtures/lf/` with project files written by Bifrost 0.7.0: an empty project, the example song, one with recordings, one with a plugin, buses and automation. Ask the owner for them; until they arrive, build fixtures from the format's worked example and say so here.

**Blocked by:** none

**Status:** done

**Spec:** `../spec.md`

- [x] Every fixture is read and written back with the same entries, and every entry but the manifest's `app`, `version` and `written` byte for byte
- [x] An unknown manifest field and an unknown entry (`extra/thing.json`) survive a read and a write
- [x] `lf/1.4` opens with a notice; `lf/2.0` is refused with a sentence that says to update
- [x] A file written by the crate opens with a standard unzip
- [x] The crate builds for wasm with no dependency outside the workspace

## Comments

`crates/lf` (`mjolnir-lf`): `zip.rs` reads and writes stored archives (CRC-32 checked on read, UTF-8 flag, sizes in both headers), `lib.rs` is the container (`Lf::read(bytes)`, `entry`, `project`, `audio(id)`, `set_*`, `write(writer, ticks, features)`), and `json.rs` is the instrument's small JSON reader and writer, copied so the crate depends on nothing: it is used for the manifest only; the project is handed on as text. Entries nobody set are written from the bytes read; the manifest is written anew with its unknown fields kept after the known ones, as Bifrost's writer does. Refusing a newer major says "→ update Mjolnir to open it".

Fixtures: no files saved from the app were at hand, so `tests/fixtures/lf/make.mjs` writes five with **Bifrost's own container code** (`lib/bifrost/lf.ts` and `zip.ts` from Bifrost's `main`, run by Node) from projects built after the format's worked example (empty, the example with a preview, recordings with an encoded id, plugins/buses/automation, unknown manifest field and entry). The owner's own saved files go in the same folder and are picked up. A file rewritten by this crate was also read back by Bifrost's `readLf` (by hand here; ticket 19 makes it a test). `unzip -t` accepts what the crate writes.
