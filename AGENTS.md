# Working on Mjolnir with an agent

Mjolnir is lofisons' portable instrument: a beat and a song made fast, on a phone, in a browser or on a desktop, without having to know music. Bifrost is its sibling, the workstation; the two share one project file (`.lf`).

Read `CONTRIBUTING.md` (the bar, the layout, the words), `guide/ARCHITECTURE.md` and `GLOSSARY.md` before changing anything.

## The plan in hand

`plans/mjolnir-0.5.0/` is the plan for the next release: `spec.md`, three documents beside it, and one ticket per file under `issues/`. How plans and tickets work here is in `plans/README.md`. Decisions that outlive a release are in `plans/adr/`.

0.5.0 was worked to 0.5.0b: what it left is gathered in `plans/mjolnir-0.5.1/README.md`, and the next session starts there.

## lofisounds and ui-sdk

The interface is **React** on the UI SDK (`@ui-sdk/react`), its state a reactive store (`ui/src/lib/store.ts`: change `app` in place; the tree redraws once a frame). Its audio parts are **lofisounds**, lofisons' own (https://github.com/lofisons/lofisounds, `lofisounds/`): the knob with its ring of ticks, the hairline fader with its level, icons, and the parts it proposes next. Before drawing or changing an audio control, follow the lofisounds skill (`.agents/skills/lofisounds`); the reference with every part drawn and playable is `lofisounds/showcase/index.html` in the standard's repository.

- lofisounds is copied in with `node tools/lofisounds.mjs <path to the standard's checkout>` into `ui/src/components/lofisounds/` (`core/` the geometry and icons, `primitives/` the headless behaviour on the UI SDK, `react/` the components, `lofisounds.css` the look). The copy is ours; a change that is not Mjolnir's alone goes back to lofisounds first.
- Adopting or changing an audio part follows lofisounds' convention (its `docs/00-adopt.md`): its skill and install guide, the showcase as the visual reference, nothing of audio/ui, and a part Mjolnir lacks drawn in lofisounds first, never here.
- A component's own styles are `Name.css` beside it, scoped with `@scope ([data-s="Name"]) to ([data-s])`: every element a component renders at its top carries `data-s="Name"`.
- Mjolnir's parts meet lofisounds in one place, `ui/src/components/kit/`: thin wrappers that say Mjolnir's units (0..1), its `data-mjolnir` names and how a gesture becomes one step of undo.
- The theme is the lofisons theme (Geist Mono with Geist for headings, the neutral palette, square corners), as tokens in the one global sheet, `ui/src/app.css`. Colours are tokens, or the app's bands (`ui/src/lib/bands.ts`): never a raw colour.
- Before using ui-sdk itself (menus, sheets), follow the ui-sdk skill.
- Mjolnir's own parts carry `data-mjolnir` attributes, which styles, hints, lessons, controllers and tests select on: keep them when a part is replaced.
- For design work on modules, `codebase-design` (deep modules, seams); for reviews, `code-review` (standards and spec, apart); for tests first, `tdd`.
- Standards: https://github.com/lofisons/lofisounds (once audio-ui-implementations). One step of its checklist does not apply here: the app is not offered to agents as tools (`plans/adr/0003`).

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
