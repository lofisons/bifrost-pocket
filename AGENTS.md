# Working on Mjolnir with an agent

Mjolnir is lofisons' portable instrument: a beat and a song made fast, on a phone, in a browser or on a desktop, without having to know music. Bifrost is its sibling, the workstation; the two share one project file (`.lf`).

Read `CONTRIBUTING.md` (the bar, the layout, the words), `guide/ARCHITECTURE.md` and `GLOSSARY.md` before changing anything.

## The plan in hand

`plans/mjolnir-0.5.0/` is the plan for the next release: `spec.md`, three documents beside it, and one ticket per file under `issues/`. How plans and tickets work here is in `plans/README.md`. Decisions that outlive a release are in `plans/adr/`.

The plan is written; little of it is built. Where this file describes how the app *will* be drawn (audio/ui, the theme, `data-mjolnir`), the ticket that brings it in is named: until that ticket is `done`, the code is still as `CONTRIBUTING.md` says.

## audio/ui and ui-sdk (from ticket 04 on)

The interface is drawn with audio/ui (https://www.audio-ui.dev) in Svelte. Before using audio/ui, follow the audio-ui skill (`.agents/skills/audio-ui`, with `design` and `web-audio` beside it), and read https://www.audio-ui.dev/llms.txt. A component's page is https://www.audio-ui.dev/docs/components/base/<name>, and every docs page is also served as markdown (replace `/docs` with `/llm`).

- Components are copied in as Svelte primitives and styled elements with `node tools/audio-ui.mjs <name>` (what audio/ui's CLI, `npx @audio-ui/cli add <name>`, does: it reads the registry and writes the files). They land in `ui/src/components/audio-ui/` (audio parts) and `ui/src/components/ui/` (keys, sheets, menus, on ui-sdk's Svelte package), and are ours to edit. Their look is the lyra style's plain CSS, copied into the app. There is no Tailwind here.
- The theme is the preset `b3XobEmJ46` (lyra, neutral, Geist Mono with Geist for headings, Remix icons), as tokens in the one global sheet, `ui/src/app.css`. Colours are the theme's tokens and audio/ui's, or the app's bands (`ui/src/lib/bands.ts`): never a raw colour.
- Before using ui-sdk itself, follow the ui-sdk skill.
- Mjolnir's own parts carry `data-mjolnir` attributes, which styles, hints, lessons and tests select on: keep them when a part is replaced.
- Mjolnir's parts meet audio/ui in one place, `ui/src/components/kit/`: thin wrappers that say which variant a use takes.
- Standards: https://github.com/lofisons/audio-ui-implementations. One step of its checklist does not apply here: the app is not offered to agents as tools (`plans/adr/0003`).

## Names

No other lofisons product is named in the interface, the manual, the site or an error: things are called what they do (mix it, tuner, sampler, pitch shift, tape echo, lo-fi, sounds). The products' names appear only in `crates/vendor/README.md`, `SAMPLES.md`, `plans/` and past changelog entries. Identifiers that travel in a project file (`loki`, `draupnir`, `sindri`, `freya`, `valkyria`) and vendored crate names stay as they are.

Bifrost is named only as the sibling app. In the app Mjolnir is `mjolnir`; in writing, 🔨.

## Before a ticket is done

Run what applies, and all of it before a ticket's `Status` becomes `done`:

- `cargo test --workspace`: the engine and every vendored crate, the file, no allocation in the audio callback.
- `pnpm check`: types.
- `pnpm test:unit`: pure modules, beside their files (from ticket 01).
- `pnpm build && pnpm test:ui`: the built app driven in a browser at phone and desktop sizes.
- `pnpm desktop:test:all`: the real desktop window (from ticket 25).

Look at what you drew: screenshots at 360 × 740, 412 × 800 and 1280 × 800, light and dark.

No GitHub Actions in this repository, ever: checks are these commands, run by hand or by the agent.

## Not here

Mjolnir has no assistant, no chat, no MCP server and no plugin build. Do not add one; that is what Bifrost is for.
