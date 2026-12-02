// The hint line: the part under the mouse says what it does on the status
// line. In hint mode (`?` at the foot) a touch or a click on a part only
// says it: the gesture is held back before any part hears it, so a pad makes
// no sound, and leaving the mode gives every gesture back.
import { app } from "./app";
import { hintFor } from "./hints";
import { lang } from "./i18n";

const named = (t: EventTarget | null) => (t instanceof Element ? t.closest<HTMLElement>("[data-mjolnir]") : null);
// the frame around the parts: under a resting mouse the line keeps saying
// what is happening; a touch in hint mode still names them
const FRAME = new Set(["app", "shell", "status", "status-sentence", "loops", "track", "melodic", "mix-strip", "mix-master", "set-row", "note-detail", "loop-sheet", "sound-group", "controllers", "controller", "export", "help", "screen"]);
const say = (el: HTMLElement | null, frame = true) => {
  // the most precise name that has a hint: a pad before the pads around it
  for (let e = el; e; e = named(e.parentElement)) {
    if (!frame && FRAME.has(e.dataset.mjolnir ?? "")) return "";
    const h = hintFor(e.dataset.mjolnir, lang.code === "es" ? "es" : "en");
    if (h) return h;
  }
  return "";
};
// the switch itself still answers in hint mode, and so does what closes a sheet
const exempt = (el: Element) => !!el.closest('[data-mjolnir="hint-mode"]');

export function watchHints(): () => void {
  const over = (e: PointerEvent) => {
    if (e.pointerType !== "mouse" || app.hinting) return;
    app.hint = say(named(e.target), false);
  };
  const out = (e: PointerEvent) => {
    if (e.pointerType === "mouse" && !app.hinting && !e.relatedTarget) app.hint = "";
  };
  const hold = (e: Event) => {
    // a press says what it did, not what the part is: the hint waits for the next part
    if (!app.hinting && e.type === "pointerdown") app.hint = "";
    if (!app.hinting || !(e.target instanceof Element) || exempt(e.target)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.type === "pointerdown") app.hint = say(named(e.target)) || "—";
  };
  const kinds = ["pointerdown", "pointerup", "click", "dblclick", "contextmenu", "touchstart", "mousedown"] as const;
  addEventListener("pointerover", over, true);
  addEventListener("pointerout", out, true);
  for (const k of kinds) addEventListener(k, hold, { capture: true, passive: false });
  return () => {
    removeEventListener("pointerover", over, true);
    removeEventListener("pointerout", out, true);
    for (const k of kinds) removeEventListener(k, hold, { capture: true });
  };
}
