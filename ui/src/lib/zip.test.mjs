import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crc32, zipBytes, zipEntry } from "./zip.ts";

test("crc32 is the zip one", () => {
  assert.equal(crc32(new TextEncoder().encode("123456789")), 0xcbf43926);
});

test("two files stored: their headers, the directory and the end say so", () => {
  const a = new Uint8Array([1, 2, 3]);
  const z = zipBytes([{ name: "hit 01.wav", data: a }, { name: "hit 02.wav", data: "RIFF" }]);
  const v = new DataView(z.buffer);
  assert.equal(v.getUint32(0, true), 0x04034b50);
  assert.equal(v.getUint16(8, true), 0, "stored, not compressed");
  assert.equal(v.getUint32(18, true), 3);
  const end = z.length - 22;
  assert.equal(v.getUint32(end, true), 0x06054b50);
  assert.equal(v.getUint16(end + 10, true), 2);
  const dir = v.getUint32(end + 16, true);
  assert.equal(v.getUint32(dir, true), 0x02014b50);
  assert.equal(v.getUint32(end + 12, true), z.length - 22 - dir);
});

test("unzip reads it back, when there is one", (t) => {
  try {
    execFileSync("unzip", ["-v"], { stdio: "ignore" });
  } catch {
    t.skip("no unzip here");
    return;
  }
  const dir = mkdtempSync(join(tmpdir(), "zip-"));
  try {
    writeFileSync(join(dir, "x.zip"), zipBytes([{ name: "a.txt", data: "one" }, { name: "b.txt", data: "two" }]));
    execFileSync("unzip", ["-q", "x.zip"], { cwd: dir });
    assert.equal(readFileSync(join(dir, "a.txt"), "utf8"), "one");
    assert.equal(readFileSync(join(dir, "b.txt"), "utf8"), "two");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a file stored in a zip is read back by its name; one not there is null", () => {
  const wav = new Uint8Array([82, 73, 70, 70, 9, 8, 7]);
  const z = zipBytes([{ name: "manifest.json", data: "{}" }, { name: "preview.wav", data: wav }]);
  assert.deepEqual([...zipEntry(z, "preview.wav")], [...wav]);
  assert.equal(new TextDecoder().decode(zipEntry(z, "manifest.json")), "{}");
  assert.equal(zipEntry(z, "audio/none.wav"), null);
  assert.equal(zipEntry(new Uint8Array([1, 2, 3]), "preview.wav"), null);
});
