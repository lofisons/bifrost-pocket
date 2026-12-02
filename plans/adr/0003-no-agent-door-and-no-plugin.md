# Mjolnir has no agent door and no plugin build

0.4.0 carried an MCP server (a stdio binary and an HTTP server behind an Agent menu) and a VST 3 instrument. Both are removed in 0.5.0, and the lofisons standard's step "the app as tools for an agent" is not followed here.

lofisons now has an app whose whole purpose is making music with an assistant: Bifrost. Mjolnir's purpose is the opposite end: a person, a thumb, a beat in a minute. An assistant in Mjolnir would be a second, lesser Bifrost, and each door (a server, a menu, a protocol to keep up with) is code and documents to maintain on three platforms for a use the sibling serves better. The plugin put Mjolnir's sounds in a DAW; those sounds are now the instrument's, and Bifrost plays them.

## Consequences

- The one door stays: every change to a project is an action, JSON in and JSON out, and `window.mjolnir` exposes it to the page. That is how the interface and the tests work; it is simply not offered to anything outside the page.
- A project made in Mjolnir can still be worked on by an assistant: open it in Bifrost.
- Should this be reversed, the door is where it was; an MCP server is a thin layer over the actions.
