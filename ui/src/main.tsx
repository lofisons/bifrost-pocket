import { createRoot } from "react-dom/client";
// The typefaces travel with the app: it opens with no network.
import "@fontsource-variable/geist-mono";
import "@fontsource-variable/geist";
// the loud word's face, in the scripts the app speaks (its katakana is not used here)
import "@fontsource/dela-gothic-one/latin.css";
import "@fontsource/dela-gothic-one/latin-ext.css";
// The theme, its scale and the bands' colours; then lofisounds' sheets, once.
import "./theme/theme-plain.css";
import "./theme/scale.css";
import "./theme/colors.css";
import "./components/lofisounds/lofisounds.css";
import "./components/lofisounds/ui.css";
import "./app.css";
import App from "./App";
import { startScheme } from "./lib/scheme";

// the colours chosen on this device (theme.js painted the first frame from them)
startScheme();

createRoot(document.getElementById("app")!).render(<App />);

// Kept on the device after the first visit, so it opens with no network.
// Only where pages can keep things: a plain web address, never a file or an
// app's own scheme.
if ("serviceWorker" in navigator && location.protocol === "https:" && !("PocketHost" in window)) {
  addEventListener("load", () => void navigator.serviceWorker.register("./sw.js").catch(() => {}));
}
