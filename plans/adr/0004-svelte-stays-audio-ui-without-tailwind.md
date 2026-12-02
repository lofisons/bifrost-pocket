# The interface stays Svelte; audio/ui comes as Svelte primitives, without Tailwind

**Superseded** by [0007](0007-the-interface-is-react.md): the interface is React.

Bifrost draws audio/ui with React and Tailwind, through the shadcn CLI. Mjolnir's interface is Svelte 5 with scoped styles and a few global tokens. For 0.5.0 Mjolnir keeps Svelte and takes audio/ui the way the lofisons standard describes for "another framework": headless primitives and styled elements for Svelte copied in with audio/ui's CLI, the lyra style's plain CSS copied into the app, the preset's values written as tokens in the one global sheet, and ui-sdk's Svelte package for dialogs, menus and lists.

Rewriting the interface in React would replace about six thousand lines that work, on three hosts, to arrive at the same pixels; the standard exists so that an app need not. Adding Tailwind to a Svelte app that has never had it would be a second styling system beside the first.

## Consequences

- The standard's React paths (`components.json`, the shadcn registry, its MCP server) do not apply; `AGENTS.md` says which commands do.
- Where audio/ui has no Svelte adapter for a part, the web adapter's custom element is used, or the part is built headless on ui-sdk, and the gap is written in the ticket.
- Bifrost and Mjolnir share the theme, the tokens, the scale and the behaviour of controls, not component code.
