# 02: The plugin and the agent door are gone

**What to build:** Mjolnir is only an instrument (ADR 0003). Remove the VST 3 build and everything of the agent door, and every word about either.

Remove: `crates/plugin`, `scripts/build-vst3.sh` and the VST 3 part of `scripts/release.sh`; `crates/mcp`, `crates/app/src/mcp.rs`, `crates/app/tests/mcp.rs`, the `Mcp` action; `window.mjolnirMcp` and `agent()` in the UI; the Agent menu, the HTTP server and `agent.json` in `desktop/main.cjs`; `guide/AGENTS.md`; the agent-messages Playwright test; their lines in `README.md`, `INSTALL.md`, `guide/ARCHITECTURE.md`, `site/index.html` and `Cargo.toml`. In the changelog, the "Unreleased" entry about the agent becomes one line under 0.5.0 saying the agent door and the plugin were removed and why.

Keep the one door. Add the script global `window.mjolnir` (`actions`: the names; `run(name, args)`; `project()`), which the Playwright tests then use instead of reaching into the app's state.

**Blocked by:** none

**Status:** done

**Spec:** `../spec.md`

- [x] `grep -rniE 'vst|mcp|modelcontext|agent' --include='*' .` finds nothing outside `plans/`, `AGENTS.md`, `.agents/`, `CHANGELOG.md` and words like "user agent"
- [x] The workspace builds and `cargo test --workspace` passes with three crates (`engine`, `app`, `web`)
- [x] The desktop app has no Agent menu and opens no port
- [x] `window.mjolnir.run('get_project')` answers in the built app, and the tests use it
- [x] The site, the README and the install guide offer no plugin

## Comments

Removed the two crates, the agent tests, the `Mcp` action, `agent()` and `window.mjolnirMcp`, the desktop's Agent menu with its HTTP server and `agent.json`, `guide/AGENTS.md`, the VST 3 build and its lines in the release script, the README, the install guide, the architecture and the site. The changelog's unreleased entry is now the line saying both were removed and why. `docs/` still mentions them until the next `scripts/build-site.sh`, which writes it from `site/` (ticket 30 rebuilds it).

`window.mjolnir` offers `actions` (every action's name, kept honest by the types: a `Record<Action["type"], true>` in `api.ts`), `run(name, args)` (throws a refusal instead of writing it on the status line) and `project()` / `status()`. The test that drove the agent now drives the door.

Found on the way: a refused action left an empty step of undo behind, so the next undo seemed to do nothing. The door now forgets a checkpoint after which nothing changed (`Controller::settle`), with a test in `crates/app/tests/door.rs`.
