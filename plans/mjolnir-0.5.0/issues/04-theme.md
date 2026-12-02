# 04: The lofisons theme: tokens, type, scale, light and dark from the system

**What to build:** The app is drawn in the preset `b3XobEmJ46` instead of VSGARD: the standard's tokens in the one global sheet (`ui/src/app.css`), Geist Mono for everything and Geist for headings, bundled with the app, the scale (spaces in fours; heights 24, 32, 40; type 10, 12, 13, 16, 24), square corners, Remix icons, and light or dark as the system says from the first paint.

Copy `theme.css` as tokens (no Tailwind), `scale.css` and `colors.css` from the standard's templates. Replace every colour in the app's sheets and components with a token; map the old names (`--bg`, `--fg`, `--line`, `--rd`, `--gr`, `--yl`) onto the scale's (`--ink`, `--soft`, `--faint`, `--line`, `--on`, `--go`, `--warn`, `--stop`) and then remove the old ones. Remove Paper Mono, the grain, the paper theme and its switch on the set face. The screen's canvas reads its colours from the tokens, and again when the system's theme changes. Set `data-app` and `data-mjolnir="app"` on the root.

Nothing is rearranged in this ticket: the same parts, in the new skin.

**Blocked by:** 01

**Status:** done

**Spec:** `../spec.md`

- [x] The app opens with no network in Geist Mono, light or dark as the system is set, with no flash of the other
- [x] `grep -rnE '#[0-9a-fA-F]{3,8}\b|rgb\(|hsl\(' ui/src` finds nothing in the app's own sheets and components
- [x] Nothing is written under 10 px; nothing a finger must hit is under 40 high on a touch screen
- [x] Every face reads in both themes at 360, 412 and 1280 wide (screenshots kept with the tests)
- [x] The Playwright tests pass unchanged in what they do

## Comments

`ui/src/app.css` is now the standard's `theme.css` written as plain tokens (Tailwind's palette values written out in OKLCH, since there is no Tailwind to resolve them), its `scale.css` and `colors.css`, then the page's own rules. Dark comes from `prefers-color-scheme` in the sheet itself, so the first paint is right with no script; `public/theme.js` (loaded before the body, allowed by the CSP as `'self'`) also sets `.dark`/`.light` on `<html>` for parts that select on the class, and follows a change of the system's mind. The root carries `data-app` and `data-mjolnir="app"`. Geist Mono and Geist come from `@fontsource-variable/*`, bundled by Vite.

Old names mapped and removed: `--bg`→`--ground`, `--bg-subtle`→`--screen`, `--fg`→`--ink`, `--fg-muted`→`--soft`, `--fg-faint`→`--faint`, `--rd`/`--gr`/`--yl`→`--stop`/`--go`/`--warn`. Mjolnir adds four tokens made from the theme's (`--edge`, `--hover`, `--selected`, `--pressed`). The track colours `--id-0..7` are kept for now, as OKLCH, until ticket 05 replaces them with the bands. Paper Mono and the grain left the app; the public site still uses them and they live in `site/img/` until ticket 30 restyles it. The paper/dark switch is gone from the set face.

Touch: `tests/touch.spec.ts` visits every face, inside a track, the sound and the help, and fails on text under 10 px anywhere and, on a touch screen, on any target under 40 high. It found the screen's key and tempo, the grid's track heads, the track's head row, the roll's and the pads' tools and steps, the timeline's names, clips and ruler: all raised on `pointer: coarse`. The roll's notes are excluded: their height is the roll's row, which ticket 07 takes up.

Screenshots: `SHOTS=1 pnpm exec playwright test tests/look.spec.ts` writes every face in both themes at the three sizes to `tests/shots/` (kept). Looked at; both themes read. Narrow grid columns now write a track's name at 10 px so a word stays whole.

One Playwright test ("a held press … offers to delete it") failed once under the full parallel run and passed alone three times: timing, not the theme.
