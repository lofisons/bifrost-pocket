// Bifrost's own reader on project files Bifrost Pocket saved: `readLf` from
// lib/bifrost/lf.ts, then the `migrate` Bifrost runs on every project it opens.
// Run by tests/lf.rs: node bifrost-reader.mjs <bifrost>/lib/bifrost <dir of .lf files>
//
// Bifrost's sources are TypeScript importing each other without extensions;
// they are copied beside this script's temporary folder with `.ts` added, and
// node strips the types.
import { readdirSync, readFileSync, writeFileSync, mkdtempSync, existsSync, rmSync } from "node:fs"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { pathToFileURL } from "node:url"

const [lib, dir] = process.argv.slice(2)
const work = mkdtempSync(join(tmpdir(), "bifrost-lib-"))
try {
  for (const name of ["lf", "zip", "model", "bands", "sampler"]) {
    const from = join(lib, `${name}.ts`)
    if (!existsSync(from)) continue
    const text = readFileSync(from, "utf8").replace(/from "\.\/([\w-]+)"/g, (all, n) => (existsSync(join(lib, `${n}.ts`)) ? `from "./${n}.ts"` : all))
    writeFileSync(join(work, `${name}.ts`), text)
  }
  const { readLf, featuresOf } = await import(pathToFileURL(join(work, "lf.ts")).href)
  const { migrate } = await import(pathToFileURL(join(work, "model.ts")).href)
  let failed = 0
  for (const name of readdirSync(dir).filter((n) => n.endsWith(".lf")).sort()) {
    try {
      const file = readLf(new Uint8Array(readFileSync(join(dir, name))))
      if (file.notice) throw new Error(`a notice: ${file.notice}`)
      if (file.manifest.app !== "Bifrost Pocket") throw new Error(`written by ${file.manifest.app}`)
      const project = migrate(structuredClone(file.project))
      if (!Array.isArray(project.tracks) || project.tracks.length !== file.project.tracks.length) throw new Error("its tracks were not kept")
      for (const t of project.tracks) {
        if (typeof t.id !== "string" || !t.id) throw new Error(`a track without an id: ${t.name}`)
        for (const p of t.patterns ?? []) for (const l of p.lanes ?? []) for (const n of l.notes ?? []) {
          if (!(n.start >= 0 && n.length > 0)) throw new Error(`a note out of place on ${t.name}`)
        }
        if (t.sound?.engine === "sampler" && !file.audio(t.sound.id)) throw new Error(`${t.name}: its recording ${t.sound.id} is not in the file`)
      }
      for (const c of project.clips ?? []) {
        if (!project.tracks.some((t) => t.id === c.trackId)) throw new Error(`a clip on no track: ${c.trackId}`)
      }
      const said = new Set(file.manifest.features ?? [])
      const has = featuresOf(file.project).filter((f) => !said.has(f))
      if (has.length) throw new Error(`features not in the manifest: ${has.join(", ")}`)
      console.log(`read ${name}: ${project.tracks.length} tracks, ${(project.clips ?? []).length} clips, bpm ${project.bpm}`)
    } catch (error) {
      failed++
      console.error(`refused ${name}: ${error?.stack ?? error}`)
    }
  }
  process.exitCode = failed ? 1 : 0
} finally {
  rmSync(work, { recursive: true, force: true })
}
