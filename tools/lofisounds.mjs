// Copy lofisounds (lofisons' audio parts: the look on audio/ui's headless
// primitives) into the app from a checkout of audio-ui-implementations:
//   node tools/lofisounds.mjs [path to audio-ui-implementations]
// It writes ui/src/components/lofisounds/ (core, primitives, svelte, the sheet). The
// files are ours once copied; copying again overwrites them.
import { cpSync, mkdirSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const from = join(process.argv[2] ?? join(root, "../audio-ui-implementations"), "lofisounds");
const to = join(root, "ui/src/components/lofisounds");
rmSync(to, { recursive: true, force: true });
mkdirSync(to, { recursive: true });
for (const part of ["core", "primitives", "svelte", "lofisounds.css"]) cpSync(join(from, part), join(to, part), { recursive: true });
console.log(`lofisounds copied from ${from}`);
