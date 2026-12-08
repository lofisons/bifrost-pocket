// Every desktop test, one after another: each file in desktop/tests, found
// there and not listed by hand, so a test added later is run without editing
// anything. A line per file, the files that failed named at the end, and a
// non-zero exit if any did. Where there is no screen (a Linux box with no
// DISPLAY) each runs under xvfb-run. A file is stopped after ten minutes
// (DESKTOP_TEST_MINUTES), and counted as failed.
//
//   pnpm desktop:test:all            every file
//   pnpm desktop:test:all home loops only the files whose names hold one of these
import { spawnSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const desktop = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "desktop")
const only = process.argv.slice(2)
const files = fs
  .readdirSync(path.join(desktop, "tests"))
  .filter((f) => f.endsWith(".cjs") && !f.startsWith("_"))
  .filter((f) => !only.length || only.some((o) => f.includes(o)))
  .sort()
const electron = path.join(desktop, "node_modules", ".bin", process.platform === "win32" ? "electron.cmd" : "electron")
const headless = process.platform === "linux" && !process.env.DISPLAY
// A file that hangs is stopped and counted as failed, so one never holds up the rest.
const LIMIT = Number(process.env.DESKTOP_TEST_MINUTES || 10) * 60 * 1000
const failed = []
const started = Date.now()
for (const file of files) {
  const at = Date.now()
  const args = ["--no-sandbox", path.join("tests", file)]
  const run = headless ? spawnSync("xvfb-run", ["-a", electron, ...args], { cwd: desktop, encoding: "utf8", maxBuffer: 1 << 28, timeout: LIMIT, killSignal: "SIGKILL" }) : spawnSync(electron, args, { cwd: desktop, encoding: "utf8", maxBuffer: 1 << 28, shell: process.platform === "win32", timeout: LIMIT, killSignal: "SIGKILL" })
  const out = `${run.stdout ?? ""}${run.stderr ?? ""}`
  const lines = out.split("\n").filter((l) => /^(ok|FAIL|all |\d+ failed|skip)/.test(l))
  const passed = run.status === 0
  if (!passed) failed.push(file)
  const summary = lines.filter((l) => /^(all |\d+ failed)/.test(l)).pop() ?? (passed ? "passed" : run.error?.code === "ETIMEDOUT" ? `stopped after ${LIMIT / 60000} min` : `exit ${run.status ?? run.signal}`)
  console.log(`${passed ? "ok  " : "FAIL"} ${file.padEnd(22)} ${summary} · ${((Date.now() - at) / 1000).toFixed(0)} s`)
  if (!passed) for (const l of lines.filter((l) => l.startsWith("FAIL"))) console.log(`       ${l}`)
}
console.log(`\n${files.length - failed.length} of ${files.length} files passed in ${((Date.now() - started) / 60000).toFixed(1)} min${failed.length ? `; failed: ${failed.join(", ")}` : ""}`)
process.exit(failed.length ? 1 : 0)
