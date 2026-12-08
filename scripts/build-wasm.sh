#!/bin/sh
# Build the engine as WebAssembly and put it where the web app serves it.
set -e
cd "$(dirname "$0")/.."
cargo build --release -p pocket-web --target wasm32-unknown-unknown
cp target/wasm32-unknown-unknown/release/pocket_web.wasm ui/public/pocket.wasm
