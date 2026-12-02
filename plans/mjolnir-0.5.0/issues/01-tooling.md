# 01: The agent's skills, and one command per kind of check

**What to build:** The coding agent has what the lofisons standard asks for, and a developer knows with a few commands whether the app is green.

Install the skills (`audio-ui`, `design`, `web-audio`, `ui-sdk`) under `.agents/skills/` with `.claude/skills/` linking to them, pinned by `skills-lock.json` (the standard's template). Add `pnpm test:unit`: Node's test runner over every `*.test.mjs` beside a module under `ui/src/lib/`, with one first test so the command has something to run. Make `pnpm test` run cargo, the types, the unit tests, the build and Playwright, in that order. Add a 360 × 740 phone project to `playwright.config.ts` beside the two there are. `AGENTS.md` already names the commands: make it true. No GitHub Actions.

**Blocked by:** none

**Status:** ready-for-agent

**Spec:** `../spec.md`

- [ ] The four skills are in `.agents/skills/`, linked from `.claude/skills/`, and `skills-lock.json` pins them
- [ ] `pnpm test:unit` runs every `*.test.mjs` under `ui/src/lib/` without a hand-kept list and fails when one fails
- [ ] `pnpm test` runs all five checks and stops at the first that fails
- [ ] Playwright runs at 360 × 740, 412 × 800 and 1280 × 800
- [ ] `AGENTS.md` and `CONTRIBUTING.md` agree on the commands
