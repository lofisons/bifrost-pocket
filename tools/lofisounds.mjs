// Copy lofisounds (lofisons' audio parts: the look on audio/ui's headless
// primitives) into the app from a checkout of audio-ui-implementations:
//   node tools/lofisounds.mjs [path to audio-ui-implementations]
// It writes ui/src/components/lofisounds/ (core, primitives, svelte, the sheet). The
// files are ours once copied; copying again overwrites them.
import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const from = join(process.argv[2] ?? join(root, "../audio-ui-implementations"), "lofisounds");
const to = join(root, "ui/src/components/lofisounds");
// a wrong path must not cost the app its copy
for (const part of ["core", "primitives", "svelte", "lofisounds.css"]) {
  if (!existsSync(join(from, part))) {
    console.error(`no lofisounds at ${from} (missing ${part}): nothing changed`);
    process.exit(1);
  }
}
rmSync(to, { recursive: true, force: true });
mkdirSync(to, { recursive: true });
for (const part of ["core", "primitives", "svelte", "lofisounds.css"]) cpSync(join(from, part), join(to, part), { recursive: true });
console.log(`lofisounds copied from ${from}: see what changed with git diff ui/src/components/lofisounds`);
