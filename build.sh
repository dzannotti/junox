#!/bin/sh
set -e
cd "$(dirname "$0")"
mise x -- cargo build --release -p junox-wasm --lib --target wasm32-unknown-unknown
cp target/wasm32-unknown-unknown/release/junox_wasm.wasm web/junox.wasm
