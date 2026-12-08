// Runs every `*.test.mjs` beside a module under ui/src, and desktop/*.test.cjs, with Node's own
// test runner. A new test is found by being there: no list is kept by hand.
import { readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const found = [];
const walk = (dir) => {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name.endsWith(".test.mjs")) found.push(relative(root, p));
  }
};
walk(join(root, "ui/src"));
// the desktop shell's own (its store of project files)
for (const e of readdirSync(join(root, "desktop"))) if (e.endsWith(".test.cjs")) found.push(join("desktop", e));
if (found.length === 0) {
  console.error("no *.test.mjs under ui/src/lib");
  process.exit(1);
}
found.sort();
const r = spawnSync(process.execPath, ["--test", "--disable-warning=ExperimentalWarning", ...found], { cwd: root, stdio: "inherit" });
process.exit(r.status ?? 1);
