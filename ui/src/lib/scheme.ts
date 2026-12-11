// The interface's colour scheme, a setting of this device (lofisounds 2.0.5):
// lofisons' theme following the system's light or dark by default, or a
// scheme and a mode chosen in `set`. Only the colours change. The choice is
// kept by lofisounds under `lofisons-scheme` with its paint for either light,
// so public/theme.js paints the first frame before any module loads; here it
// is painted on :root, followed when the system changes its mind, and the
// ground's colour is handed to what is outside the page: the browser's bar
// (theme-color), the phone's bars (PocketHost) and the desktop window.
// Your own three colours (2.0.6) are kept in the same choice, and stay there
// while another scheme is chosen. The picker is a sub-menu of the set face
// (2.0.8): `open` says which, so the back button can step out of it.
import { followScheme, loadChoice, readChoice, type SchemeChoice } from "../components/lofisounds/core/schemes.ts";
import { reactive } from "./store.ts";

export const scheme = reactive({ choice: loadChoice(), open: "" as "" | "picker" | "custom" });

/** The back button inside the colours: from making your own to the picker, from the picker out. Whether it stepped. */
export function schemeBack(): boolean {
  if (scheme.open === "custom") scheme.open = "picker";
  else if (scheme.open === "picker") scheme.open = "";
  else return false;
  return true;
}

type Outside = {
  PocketHost?: { paint?: (colour: string, dark: boolean) => void };
  pocketDesktop?: { paint?: (colour: string) => void };
};

let follow: ReturnType<typeof followScheme> | null = null;

/** A CSS colour as #rrggbb, as the phone and the window take it (the sheet's are oklch). */
function hex(colour: string): string | null {
  const c = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  if (!c) return null;
  c.fillStyle = colour;
  c.fillRect(0, 0, 1, 1);
  const [r, g, b] = c.getImageData(0, 0, 1, 1).data;
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/** The ground as painted now, handed to the bars and the window around the page. */
function outside() {
  const colour = hex(getComputedStyle(document.body ?? document.documentElement).backgroundColor);
  if (!colour) return;
  for (const m of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) m.content = colour;
  const w = window as Outside;
  const dark = document.documentElement.classList.contains("dark");
  try {
    w.PocketHost?.paint?.(colour, dark);
    w.pocketDesktop?.paint?.(colour);
  } catch {
    /* an older shell without the door */
  }
}

/** Paint :root in the kept choice and follow the system from now on. */
export function startScheme(): void {
  if (follow) return;
  follow = followScheme(document.documentElement, scheme.choice);
  // after followScheme's own listener, so the ground read is the new one
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", outside);
  outside();
}

/** Another scheme or mode: painted at once and kept on this device. */
export function setScheme(choice: SchemeChoice): void {
  scheme.choice = readChoice(choice);
  follow?.set(scheme.choice);
  outside();
}

