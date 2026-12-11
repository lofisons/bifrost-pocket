# 0010 · Bifrost Pocket is not Mjolnir

**Date:** 2026-12-11 · **Status:** accepted (the owner) · **Replaces:** "What keeps the old name" in 0009

## Decision

Mjolnir is again an app of its own (`lofisons/m-jolnir`, Android package
`com.lofisons.mjolnir`). Bifrost Pocket stops carrying its names, so the two
install side by side and never read each other's data:

- the Android package is `com.lofisons.bifrostpocket` and its WebView's
  origin `pocket.app`; the signing key is `android/.keys/pocket.p12`, alias
  `pocket` (`android/.keys` is never committed);
- the desktop app id and macOS bundle id are `com.lofisons.bifrostpocket`,
  the page's origin `app://pocket/`; the settings folder is Bifrost Pocket's
  own and the projects folder Documents/Bifrost Pocket, never Mjolnir's;
- in the browser, the storage keys are `pocket.*`, the database `pocket` and
  the audio worklet `pocket`; the site's language is `pocket-site-lang`;
- a controller layout file is written as `{ "pocket": "controller", … }`
  (Mjolnir's, `"mjolnir": "controller"`, still opens);
- Bifrost Pocket no longer offers itself for `.mjolnir` files (desktop,
  Android, the installed web app) and no longer brings over Mjolnir 0.4.0's
  library: those are Mjolnir's.

Nothing is carried over from the old names: 1.0.0 is not released, and what
is kept under them is Mjolnir's.

## What keeps the name

What is a format or another app's, not this app's name: old sets
(`.mjolnir`, format `mjolnir/1`) still open from *open a file*; in the
project file a sound of this app's is `engine: "mjolnir"`, as Bifrost and
Valkyria read it; the vendored `valkyria-engine` keeps its `mjolnir` feature
as Valkyria has it; `plans/` and past changelog entries are history.
