# lofisons 1.0

The same text lives in bifrost (`docs/VISION-1.0.md`), Bifrost Pocket
(the repository `mjolnir`, `plans/VISION-1.0.md`) and valkyria
(`docs/VISION-1.0.md`). A change to it is made in all three.

## The three apps

- **Bifrost** 🌈: the DAW where music is made with an assistant. Next.js, an
  Electron desktop app, a Rust engine (native and WebAssembly). Projects are
  `.lf` files.
- **Bifrost Pocket** 🌈: Bifrost's sketchbook, as a pocket notebook is a
  studio's: a lite app for sketching beats on the go, a thumb and a beat in a
  minute. Rust and React; the Android APK (a WebView over the web app), the
  installed web app and the desktop app (Electron). It saves Bifrost's own
  `.lf` projects and feeds Bifrost: *send to bifrost* puts a sketch in
  Bifrost's projects folder and opens it there. It was named Mjolnir until
  1.0.0 (its repository is `lofisons/bifrost-pocket`).
- **Valkyria** 🪽: the instrument and sound engine. A product of its own (a
  standalone app and a VST 3 plugin for any DAW), and the engine both siblings
  play their sounds with.

Bifrost is to Bifrost Pocket what a full DAW is to its sketchbook: one
project, two ways in, the same sound.

## Decisions (2026-12-08, the owner)

0. **Mjolnir becomes Bifrost Pocket**, Bifrost's sketchbook (Pocket's ADR
   0009): a sketching app that feeds Bifrost, without AI, MCP or the FM-1
   (which moved to a project of its own).

1. **Valkyria stays a product.** Its app and its VST 3 ship; its repository is
   not retired. Its engine (`crates/engine`) is the one source of the
   instrument: Bifrost and Bifrost Pocket vendor it from the Valkyria repository at a
   recorded commit, with a sync script, and a change they need goes to
   Valkyria first. This reverses the parts of Bifrost 0.8.0's plan that
   retired Valkyria as a separate product and made its engine Bifrost's own.
2. **Agents.** Bifrost and Valkyria each bring a local MCP server and a skill,
   given to the agents installed on the computer (Claude Code, Codex,
   OpenCode, Gemini CLI, Antigravity, Cursor, Pi, Hermes…) when the app is
   installed or first started, with a way to turn it off or skip it. Bifrost
   Pocket has no AI of any kind and no MCP (its ADRs 0003 and 0009); its
   sketches are worked on with an assistant once they are in Bifrost.
3. **Design.** Everything drawn follows lofisounds (lofisons/lofisounds, its
   `docs/00-adopt.md` and `docs/07-checklist.md`): its parts through each
   app's `components/kit/`, the lofisons theme, square edges, tokens and
   bands only. A part an app lacks is drawn in lofisounds first.

## Constitution

1. **Quality**: Matt Pocock's engineering skills (`to-spec`, `to-tickets`,
   `implement`, `tdd`, `code-review`, `domain-modeling`, `codebase-design`)
   steer the work; specs and tickets are markdown in each repository.
2. **Agents**: as decision 2.
3. **Builds**: everything is built directly, on a machine or by an agent.
   **Never GitHub Actions.**
4. **Hardware**: the apps run well on modest machines and fly on good ones.
   Desktop reference: **8 GB of RAM, an 8th-generation Intel (~4.1 GHz), no
   dedicated GPU**. Mobile reference: **a basic Android phone runs Bifrost
   Pocket** (the one mobile app) without trouble.

## Where the plans are

- Bifrost: `docs/plans/bifrost-1.0.0/`.
- Bifrost Pocket: `plans/pocket-1.0.0/` (its tickets in `plans/mjolnir-0.5.0/issues/`).
- Valkyria: `plans/valkyria-1.0.0/`.
