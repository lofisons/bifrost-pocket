# 16: Compare with the untouched sound

**What to build:** While *compare* is held (a long press latches it; a touch releases), the song plays without every mix chain and the master's, at the gain that matches the mix's loudness without passing the ceiling. An action does the same. The key is lit while it is on, and the status line says "as it was".

**Blocked by:** 15

**Status:** done

**Spec:** `../spec.md`

- [x] Held, the song's loudness is within 0.5 LU of the mix's and under the ceiling (engine test)
- [x] Releasing brings the mix back with no click
- [x] Nothing in the project changes while comparing, and nothing is added to undo

**Done.** The engine: `Command::Compare { on, gain_db }` holds every mix chain off (the tracks' and the master's; `MixUnit::hold`, so a chain replaced while comparing is held too) and plays the song at `gain_db` before the master's lo-fi and limiter; both ease over 20 ms, so neither the press nor the release clicks. The gain is measured by *mix it* on Mjolnir's own master, as the master's loudness is fitted: beside the song with the mix, the song with every mix chain held off is bounced over the same pieces, and the gain that brings it through the master (lo-fi, volume, limiter; its mix chain off) to the mix's measured loudness is found the way the master is fitted (`aim` in `crates/app/src/mix.rs`). The plan carries it (`bypass_gain_db`, no longer the mixing engine's figure) and `apply` writes it on the project as `mix_compare_db` (a value the mix writes, not marked: `Option`, serde default, older sets open without it and compare at 0 dB). The action `compare { on }` (`crates/app/src/lib.rs`, `ui/src/lib/api.ts`) is live: it answers nothing, changes nothing in the project and opens no step of undo. The interface: *compare* is the third key at the top of the mix face (`data-mjolnir="mix-compare"`), lofisounds' `Toggle` through `kit/Hold` (on while held with the mouse or Space/Enter; under a finger a long press, 450 ms, latches it and the next touch lets it go; `lib/latch.ts`, unit-tested), lit while on, with "as it was" on the status line; it is off until a mix chain is on the song, and a new mix, an undo, leaving the mix face or opening another set let it go. Tests: `crates/app/tests/compare.rs` (lo-fi, acoustic and trap: compared through the whole song within 0.5 LU of the mix and under −1 dBTP, measured: within 0.12 LU, true peak −2.5 to −2.7; around each switch no step steeper than the music's own, and the mix back as loud after; the action changes nothing and adds no undo; an older set opens), `tests/compare.spec.ts` (held after a real mix at a desk, by the keys, and by a thumb at 360: tap, long press, touch to release), `ui/src/lib/latch.test.mjs`.

## Comments

- **Where the gain goes.** Compare plays the song at its gain before the master's lo-fi and limiter, in place of the master's mix chain, so the comparison is made through the same master and never passes the ceiling. For a loud genre the limiter then holds the untouched song back too (trap: +21 dB on the starter); the mixing engine's own figure capped the gain at the untouched files' peak instead, which made a loud mix sound louder than what it is compared with. Matching the loudness through the limiter is what the spec asks ("the gain that matches the mix's loudness without passing the ceiling").
- On a whole song the compared loudness lands within about 0.5 LU of the mix's (the demos: 0.02 to 0.5 LU), since both are measured on the half minute of pieces *mix it* listens to; the engine test's songs are within 0.12.
- "Held (or toggled with a long press)": with a mouse or the keys the key is on while held, however long (a mouse has no long press: `lib/hold.ts` reads holding a button as a drag); under a finger a short press is heard while it lasts and a long press latches it, so a phone can be put down to listen.
- The spec's line on compare now says where the gain is measured, kept and applied (`spec.md`, Mixing).
