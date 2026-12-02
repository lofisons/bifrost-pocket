# Saving is explicit on a desktop and by itself everywhere else

On the web and on Android a project is kept in the app's storage a moment after every change, as before; *save a copy* hands over the `.lf`. On a desktop a project is bound to the file it was opened from or last saved to: Save writes it, Save As another, the title marks unsaved changes, closing asks, and a recovery copy beside the file covers a crash. This is Bifrost's rule (its ADR 0002), taken whole for the desktop.

A phone has no file the person chose, so there is nothing to write back to and asking would only be in the way. A desktop does: a file opened from a folder has to hold what the person chose to put in it, and a silent write over it cannot be told apart from damage.

## Consequences

- The same web app behaves in two ways; which one is decided by one fact, whether the host lends a file to write back to (`window.mjolnirDesktop`).
- On a desktop a new project lives only in the recovery copy until it is first saved; closing asks.
- The library on a desktop is a folder of `.lf` files, visible in the system's file manager; in a browser it is the app's storage.
