# 04: The lofisons theme: tokens, type, scale, light and dark from the system

**What to build:** The app is drawn in the preset `b3XobEmJ46` instead of VSGARD: the standard's tokens in the one global sheet (`ui/src/app.css`), Geist Mono for everything and Geist for headings, bundled with the app, the scale (spaces in fours; heights 24, 32, 40; type 10, 12, 13, 16, 24), square corners, Remix icons, and light or dark as the system says from the first paint.

Copy `theme.css` as tokens (no Tailwind), `scale.css` and `colors.css` from the standard's templates. Replace every colour in the app's sheets and components with a token; map the old names (`--bg`, `--fg`, `--line`, `--rd`, `--gr`, `--yl`) onto the scale's (`--ink`, `--soft`, `--faint`, `--line`, `--on`, `--go`, `--warn`, `--stop`) and then remove the old ones. Remove Paper Mono, the grain, the paper theme and its switch on the set face. The screen's canvas reads its colours from the tokens, and again when the system's theme changes. Set `data-app` and `data-mjolnir="app"` on the root.

Nothing is rearranged in this ticket: the same parts, in the new skin.

**Blocked by:** 01

**Status:** ready-for-agent

**Spec:** `../spec.md`

- [ ] The app opens with no network in Geist Mono, light or dark as the system is set, with no flash of the other
- [ ] `grep -rnE '#[0-9a-fA-F]{3,8}\b|rgb\(|hsl\(' ui/src` finds nothing in the app's own sheets and components
- [ ] Nothing is written under 10 px; nothing a finger must hit is under 40 high on a touch screen
- [ ] Every face reads in both themes at 360, 412 and 1280 wide (screenshots kept with the tests)
- [ ] The Playwright tests pass unchanged in what they do
