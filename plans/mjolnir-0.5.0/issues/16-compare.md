# 16: Compare with the untouched sound

**What to build:** While *compare* is held (a long press latches it; a touch releases), the song plays without every mix chain and the master's, at the gain that matches the mix's loudness without passing the ceiling. An action does the same. The key is lit while it is on, and the status line says "as it was".

**Blocked by:** 15

**Status:** ready-for-agent

**Spec:** `../spec.md`

- [ ] Held, the song's loudness is within 0.5 LU of the mix's and under the ceiling (engine test)
- [ ] Releasing brings the mix back with no click
- [ ] Nothing in the project changes while comparing, and nothing is added to undo
