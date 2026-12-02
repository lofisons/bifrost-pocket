// Layouts that come with the app, for devices recognised by the name the
// system gives them. Each is made only from what the device sends, read from
// its public MIDI documentation or from the device itself: never from a
// firmware's source (plans/adr/0005).
import type { Binding } from "./learn";

export type Ready = { name: string; match: RegExp; bindings: Binding[]; about: string };

export const READY: Ready[] = [
  {
    // The M-VAVE FM-1 running Sloop. Its keys play the track in hand through
    // the default layout already. What its knobs and buttons send under
    // Sloop is not written down anywhere public that could be read when this
    // was made (Sloop's own notes say only that recent versions send CC), so
    // no binding is guessed: the owner fills these from the device (see
    // ticket 27's checklist), and until then anything can be learned on it.
    name: "M-VAVE FM-1 (Sloop)",
    match: /\bFM-?1\b/i,
    bindings: [],
    about: "keys play the track in hand; knobs are learned",
  },
];
