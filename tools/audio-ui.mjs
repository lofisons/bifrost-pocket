// Copy audio/ui's Svelte parts into the app, as its CLI (`npx @audio-ui/cli
// add <name>`) does: the primitive, its Svelte adapter, the styled element
// where there is one, and the lyra style's sheet for it. The files are ours to
// edit afterwards; running this again overwrites only with --overwrite.
//
//   node tools/audio-ui.mjs knob fader meter [--overwrite]
//
// Writes under ui/src/components/audio-ui/ (the registry's
// `src/lib/components/audio-ui/`), sheets under its css/ with an index.css
// that imports them all. The files import each other through `$lib`, which
// vite.config.ts and tsconfig.json point at ui/src.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REGISTRY = process.env.AUDIO_UI_REGISTRY ?? "https://www.audio-ui.dev";
const STYLE = "lyra";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "ui/src/components/audio-ui");
const args = process.argv.slice(2);
const overwrite = args.includes("--overwrite");
const names = args.filter((a) => !a.startsWith("--"));

const get = async (path) => {
  const r = await fetch(REGISTRY + path, { redirect: "follow" });
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return r;
};
const manifest = await (await get("/css/index.json")).json();
const written = [];
const packages = new Set();

function write(to, content) {
  if (existsSync(to) && readFileSync(to, "utf8") !== content && !overwrite) {
    console.log(`kept (changed here): ${to.slice(ROOT.length + 1)}`);
    return;
  }
  mkdirSync(dirname(to), { recursive: true });
  writeFileSync(to, content);
  written.push(to.slice(ROOT.length + 1));
}

const seen = new Set();
async function item(name) {
  if (seen.has(name)) return;
  seen.add(name);
  const r = await fetch(`${REGISTRY}/r/${name}.json`, { redirect: "follow" });
  if (!r.ok) return false;
  const it = await r.json();
  for (const d of it.dependencies ?? []) if (d !== "svelte") packages.add(d);
  for (const dep of it.registryDependencies ?? []) await item(dep.replace(/^@audio-ui\//, ""));
  for (const f of it.files ?? []) {
    const rel = f.target.replace(/^~\/src\/lib\/components\/audio-ui\//, "");
    write(join(OUT, rel), f.content);
  }
  return true;
}

for (const name of names) {
  const styled = await item(`${name}-element-svelte`);
  if (!styled) await item(`${name}-svelte`);
  if (manifest.elements.includes(name)) {
    write(join(OUT, "css", `${name}.css`), await (await get(`/css/${STYLE}/${name}.css`)).text());
  }
}

// the index imports every sheet there is
const sheets = manifest.elements.filter((e) => existsSync(join(OUT, "css", `${e}.css`)));
writeFileSync(join(OUT, "css", "index.css"), "/* audio/ui's sheets, lyra style: one per part in the app. */\n" + sheets.map((s) => `@import "./${s}.css";`).join("\n") + "\n");

for (const f of written) console.log(`wrote ${f}`);
if (packages.size) console.log(`packages: pnpm add ${[...packages].join(" ")}`);
