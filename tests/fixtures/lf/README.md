# Project files for the tests

`.lf` files the container and the model are checked against. Until the owner
adds files saved from Bifrost 0.7.0 (and 0.8.0), these are written by
Bifrost's own container code (`lib/bifrost/lf.ts` and `zip.ts`, run by Node)
from projects made after the format's worked example: `make.mjs` writes them
again from a checkout of Bifrost.

| File | What it holds |
|---|---|
| `empty.lf` | an empty project |
| `example.lf` | the worked example's song: a kit and keys, a marker, a `preview.wav` |
| `recordings.lf` | an audio track with two recordings (one id needs encoding), clips with an offset, a gain and a fade |
| `plugins-buses-automation.lf` | a plugin sound, a CLAP effect with a sidechain, a bus with an effect, a send, a loop region and automation |
| `unknown.lf` | a manifest field and an entry no reader knows |
| `plays.lf` | only what Bifrost Pocket plays: its own sounds, a loop at half a bar and partway into itself, recordings with an offset, a gain, fades and one muted, a level that moves, two markers; its `preview.wav` rendered by Bifrost's engine (`BIFROST_ENGINE=… --render`) |
| `unplayed.lf` | four things Bifrost Pocket keeps and does not play: an effect it lacks, a plugin sound, takes (a comp) and a stretched recording |

Files a person saves from Bifrost go here too, with a line in this table; the
tests pick up every `.lf` in the folder.
