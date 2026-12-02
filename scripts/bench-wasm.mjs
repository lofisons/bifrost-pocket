// Times the budget's load as WebAssembly, the way the app runs it: a kit and
// eight instrument tracks, 48 kHz, blocks of 128.
//   node scripts/bench-wasm.mjs        (builds it first)
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";

execSync("cargo build -q --release -p mjolnir-bench --target wasm32-unknown-unknown", { stdio: "inherit" });
const bytes = readFileSync("target/wasm32-unknown-unknown/release/mjolnir_bench.wasm");
const { instance } = await WebAssembly.instantiate(bytes, {});
const { bench_setup, bench_block } = instance.exports;
const budget = 128 / 48000;
for (const tracks of [1, 8]) {
  bench_setup(tracks);
  bench_block(200);
  const blocks = 3000;
  const t = performance.now();
  bench_block(blocks);
  const per = (performance.now() - t) / 1000 / blocks;
  console.log(`wasm: kit + ${tracks} instrument track(s): ${(per * 1e6).toFixed(1)} µs a block = ${((per / budget) * 100).toFixed(1)} % of the callback's time`);
}
console.log(`module: ${(bytes.length / 1e6).toFixed(1)} MB`);
