// The app's keys, on ui-sdk's shortcuts: one listener, quiet while a field
// takes text, and a sheet's own keys (its Escape) answer first.
//
// space      play or stop
// ctrl z     undo (shift: redo)
// ?          how to play
// [ ]        the face before, the face after (Tab moves the focus)
// Escape     out of a track
import { useShortcut } from "@ui-sdk/react/shortcuts";

export type AppKeys = {
  play: () => void;
  undo: (redo: boolean) => void;
  help: () => void;
  face: (by: -1 | 1) => void;
  back: () => boolean;
};

export function useAppKeys(k: AppKeys): void {
  useShortcut("space", (e) => (e.preventDefault(), k.play()), { description: "play or stop" });
  useShortcut("mod+z", (e) => (e.preventDefault(), k.undo(false)), { description: "undo" });
  useShortcut("mod+shift+z", (e) => (e.preventDefault(), k.undo(true)), { description: "redo" });
  useShortcut("?", () => k.help(), { description: "how to play" });
  useShortcut("[", () => k.face(-1), { description: "the face before" });
  useShortcut("]", () => k.face(1), { description: "the face after" });
  useShortcut("escape", () => void k.back(), { description: "back to the loops" });
}
