// Copy lofisounds (lofisons' audio parts in React, on the UI SDK) into the
// app from a checkout of its repository (lofisons/lofisounds, once
// lofisons/audio-ui-implementations; the checkout may still carry that name):
//   node tools/lofisounds.mjs [path to the checkout]
// It writes ui/src/components/lofisounds/ (core, primitives, react, the
// sheets: lofisounds.css and ui.css) and, from the standard's
// templates/shared/, the theme into ui/src/theme/ (theme-plain.css, scale.css,
// colors.css, each whole, and fonts/: Geist Pixel with its licence). The files
// are ours once copied; copying again overwrites them. bands.ts is not copied:
// ui/src/lib/bands.ts is the standard's with Bifrost Pocket's own below it.
import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const checkout = process.argv[2] ?? ["../lofisounds", "../audio-ui-implementations"].map((p) => join(root, p)).find((p) => existsSync(join(p, "lofisounds"))) ?? join(root, "../lofisounds");
const from = join(checkout, "lofisounds");
const shared = join(checkout, "templates/shared");
const to = join(root, "ui/src/components/lofisounds");
const theme = join(root, "ui/src/theme");
const PARTS = ["core", "primitives", "react", "lofisounds.css", "ui.css"];
const THEME = ["theme-plain.css", "scale.css", "colors.css", "fonts/GeistPixel.woff2", "fonts/LICENSE-geist.txt"];
// a wrong path must not cost the app its copy
for (const [dir, list] of [[from, PARTS], [shared, THEME]]) {
  for (const part of list) {
    if (!existsSync(join(dir, part))) {
      console.error(`no lofisounds at ${checkout} (missing ${join(dir, part)}): nothing changed`);
      process.exit(1);
    }
  }
}
rmSync(to, { recursive: true, force: true });
mkdirSync(to, { recursive: true });
for (const part of PARTS) cpSync(join(from, part), join(to, part), { recursive: true });
mkdirSync(join(theme, "fonts"), { recursive: true });
for (const part of THEME) cpSync(join(shared, part), join(theme, part));
console.log(`lofisounds copied from ${checkout}: see what changed with git diff ui/src/components/lofisounds ui/src/theme`);
