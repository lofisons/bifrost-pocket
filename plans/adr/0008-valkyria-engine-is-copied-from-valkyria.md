# valkyria-engine is copied from Valkyria

`crates/vendor/valkyria-engine` was copied from Valkyria at `55b03ab` and, with the other vendored crates, was to be Mjolnir's own because its source repositories were being retired. On 2026-12-08 the owner kept Valkyria as a product and made its engine the one source of the instrument for Mjolnir and Bifrost (`plans/VISION-1.0.md`).

So `valkyria-engine` is copied from the Valkyria repository's `crates/engine` at a recorded commit by `scripts/sync-valkyria.sh`, and a change Mjolnir needs in it is made in Valkyria first. Ticket 10 (one instrument) integrates that copy. The other vendored crates stay Mjolnir's own.

ADR 0003 (no agent door) stands.
