# 19: A project is an lf project: the model, saving, and old sets

**What to build:** Mjolnir's project takes lf's shape and `.lf` becomes the only saved form (ADR 0001, ADR 0002; `lf-mapping.md` is the whole mapping).

First answer the five questions at the end of `lf-mapping.md` by reading Bifrost's code, and write the answers there. Then: string ids on tracks, patterns, notes and clips; clips in beats with an offset; recordings as audio beside the project; the track's mix, sound and effects in lf's fields; the room and the echo as two buses; `scenes` for the loops grid. The reader keeps the JSON it read and the writer lays what Mjolnir knows over it by id, so nothing unknown is lost. The level, tone and master calibration tables are tests.

Actions `open_project` and `save_project` take and give `.lf` bytes; the old `.mjolnir` reader stays for opening only. In the browser and on Android the library stores `.lf` bytes and old rows are converted on first run, left where they were; *save a copy* hands over the file. The word in the interface becomes *project*; the fourth face stays **set**. (Explicit saving on the desktop is ticket 25: until then the desktop saves as the browser does.)

**Blocked by:** 18, 10, 12, 13

**Status:** ready-for-agent

**Spec:** `../spec.md`

- [ ] The answers to the five questions are written in `lf-mapping.md`
- [ ] Each 0.4.0 demo, converted, renders the same as before (a test keeps the old renders)
- [ ] A project carrying an unknown field on the project, a track, a pattern, a lane, a note, a clip and a recording keeps every one through open and save
- [ ] Every Bifrost fixture opens and saves with `project.json` differing only in fields Mjolnir owns (a test lists them)
- [ ] A project saved by Mjolnir passes Bifrost's own reader (`lib/bifrost/lf.ts`, run from a checkout of Bifrost in a test that is skipped when there is none)
- [ ] Sets in a browser's storage from 0.4.0 are listed and open after the update, and the old rows are still there
- [ ] No code path writes `.mjolnir`
