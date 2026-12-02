# Plans and tickets

Specs and tickets for this repository are markdown files here, committed with the code. (`docs/` is the built public site and is erased by every build: nothing is kept there.)

## Conventions

- One release or feature per directory: `plans/<slug>/`.
- The spec is `plans/<slug>/spec.md`; documents it leans on sit beside it.
- Tickets are one file each, `plans/<slug>/issues/<NN>-<slug>.md`, numbered from `01` in dependency order. Never one combined file.
- Each ticket carries a `**Blocked by:**` line and a `**Status:**` line near its top: `ready-for-agent`, `in-progress` or `done`.
- Comments and what was found while working append to the bottom of the ticket under `## Comments`.
- Decisions that outlive a release are ADRs in `plans/adr/`, numbered, one decision each.
- Words are fixed in `GLOSSARY.md` at the root; a ticket that settles a term adds it there.

## Working the tickets

The **frontier** is every ticket whose `Status` is `ready-for-agent` and whose blockers are all `done`; the lowest number goes first. One ticket per fresh session. Set `Status: in-progress` before any work and `Status: done` in the commit that finishes it, after the checks in `AGENTS.md`.

A ticket is a slice that can be shown working. If one turns out to be two, split it into `NNa` and `NNb` and say why under `## Comments`; do not quietly do half.

When the spec is wrong, fix the spec in the same commit and say so in the ticket.

## Never

No GitHub Actions: no ticket may add a workflow. Checks are scripts in `package.json`, run by hand or by the agent.
