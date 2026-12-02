# The interface is React, on the UI SDK; Svelte is gone

Supersedes ADR 0004 ("Svelte stays").

ADR 0004 kept Mjolnir's interface in Svelte 5 because rewriting it would cost six thousand working lines to arrive at the same pixels. The owner asked for React: lofisons' apps share one audio library, **lofisounds**, and lofisounds is React on the UI SDK (`@ui-sdk/react`) and nothing else. Keeping Mjolnir in Svelte would keep a second set of components alive for one app, and every new part would be drawn twice. So Mjolnir's interface was ported to React in 0.5.0b, before 0.8.0 (once planned as 0.5.1) builds on it.

The port changes the framework, not the app: the same markup, class names, `data-mjolnir` names, words and behaviour, checked by the same browser tests and by the screenshots of the Svelte interface.

## How

- **State.** `lib/app.ts`, `lib/i18n.ts` and `lib/controllers/index.ts` keep their exports; the objects Svelte's runes made reactive are now `reactive()` proxies (`lib/store.ts`): they are changed in place as before, and any change, however deep, redraws the React tree once a frame (`useStore()` at the root). Nothing subscribes part by part; live displays (the meters, the screen's sand, the loudness line) still paint outside the framework.
- **Actions.** Svelte's `use:` actions (`hold`, `learnable`, `loudnessLine`) stay plain functions; `lib/action.ts`'s `useAction` makes one a ref.
- **Styles.** Each component's own styles are `Name.css` beside it, scoped as Svelte scoped them with CSS `@scope ([data-s="Name"]) to ([data-s])`; the elements a component renders at its top carry `data-s="Name"`.
- **Menus** are ui-sdk's, through `@ui-sdk/react/menu` (`kit/Menu.tsx`).
- **Checks.** `pnpm check` is `tsc`; the rest is unchanged.

## Consequences

- lofisounds has no Svelte components; Mjolnir uses its React parts as they are, through `components/kit/`.
- `svelte`, `svelte-check`, `@sveltejs/vite-plugin-svelte` and `@ui-sdk/svelte` are no longer dependencies.
- Every host loads the same built interface (`dist/`), so the desktop and Android shells did not change.
