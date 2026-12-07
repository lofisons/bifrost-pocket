// Copy lofisounds (lofisons' audio parts in React, on the UI SDK) into the
// app from a checkout of its repository (lofisons/lofisounds, once
// lofisons/audio-ui-implementations; the checkout may still carry that name):
//   node tools/lofisounds.mjs [path to the checkout]
// It writes ui/src/components/lofisounds/ (core, primitives, react, the
// sheets: lofisounds.css and ui.css). The files are ours once copied; copying again overwrites them.
import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const checkout = process.argv[2] ?? ["../lofisounds", "../audio-ui-implementations"].map((p) => join(root, p)).find((p) => existsSync(join(p, "lofisounds"))) ?? join(root, "../lofisounds");
const from = join(checkout, "lofisounds");
const to = join(root, "ui/src/components/lofisounds");
// a wrong path must not cost the app its copy
for (const part of ["core", "primitives", "react", "lofisounds.css", "ui.css"]) {
  if (!existsSync(join(from, part))) {
    console.error(`no lofisounds at ${from} (missing ${part}): nothing changed`);
    process.exit(1);
  }
}
rmSync(to, { recursive: true, force: true });
mkdirSync(to, { recursive: true });
for (const part of ["core", "primitives", "react", "lofisounds.css", "ui.css"]) cpSync(join(from, part), join(to, part), { recursive: true });
console.log(`lofisounds copied from ${from}: see what changed with git diff ui/src/components/lofisounds`);
