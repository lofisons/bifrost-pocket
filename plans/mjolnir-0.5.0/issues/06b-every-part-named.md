# 06b: Every part has a name, and the tests find parts by it

**What to build:** The rest of 06 (see `06a`'s comments). Give every interactive element and every part a hint or a lesson may point at a `data-mjolnir` name (`data-mjolnir="strip-level"`) and its states as data attributes; draw keys, toggles, sheets and listboxes on ui-sdk's Svelte package under `ui/src/components/ui/`; move the Playwright tests to find parts by `data-mjolnir`. Undo says what it undid on the status line; Escape cancels a drag.

**Blocked by:** 06a

**Status:** ready-for-agent

**Spec:** `../spec.md`

- [ ] Every interactive element has a `data-mjolnir` name, an `aria-label`, and is reachable by keyboard with a visible focus ring only for the keyboard (a Playwright test walks the faces)
- [ ] Keys, toggles, sheets and lists are ui-sdk's, in `ui/src/components/ui/`
- [ ] Tests find parts only by `data-mjolnir`
- [ ] Undo names what it undid
