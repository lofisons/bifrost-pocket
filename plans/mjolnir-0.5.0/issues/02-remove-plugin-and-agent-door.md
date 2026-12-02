# 02: The plugin and the agent door are gone

**What to build:** Mjolnir is only an instrument (ADR 0003). Remove the VST 3 build and everything of the agent door, and every word about either.

Remove: `crates/plugin`, `scripts/build-vst3.sh` and the VST 3 part of `scripts/release.sh`; `crates/mcp`, `crates/app/src/mcp.rs`, `crates/app/tests/mcp.rs`, the `Mcp` action; `window.mjolnirMcp` and `agent()` in the UI; the Agent menu, the HTTP server and `agent.json` in `desktop/main.cjs`; `guide/AGENTS.md`; the agent-messages Playwright test; their lines in `README.md`, `INSTALL.md`, `guide/ARCHITECTURE.md`, `site/index.html` and `Cargo.toml`. In the changelog, the "Unreleased" entry about the agent becomes one line under 0.5.0 saying the agent door and the plugin were removed and why.

Keep the one door. Add the script global `window.mjolnir` (`actions`: the names; `run(name, args)`; `project()`), which the Playwright tests then use instead of reaching into the app's state.

**Blocked by:** none

**Status:** ready-for-agent

**Spec:** `../spec.md`

- [ ] `grep -rniE 'vst|mcp|modelcontext|agent' --include='*' .` finds nothing outside `plans/`, `AGENTS.md`, `.agents/`, `CHANGELOG.md` and words like "user agent"
- [ ] The workspace builds and `cargo test --workspace` passes with three crates (`engine`, `app`, `web`)
- [ ] The desktop app has no Agent menu and opens no port
- [ ] `window.mjolnir.run('get_project')` answers in the built app, and the tests use it
- [ ] The site, the README and the install guide offer no plugin
