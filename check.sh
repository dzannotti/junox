#!/bin/sh
set -e
cd "$(dirname "$0")"
mise x -- cargo fmt --check
mise x -- cargo clippy --workspace --all-targets -- -D warnings
mise x -- cargo test --workspace
./build.sh
mkdir -p out
mise x -- cargo run --release -p junox-wasm --bin play_score -- 37 < web/score.txt > out/native.f32
node web/check.mjs web/junox.wasm web/score.txt > out/wasm.f32
cmp out/native.f32 out/wasm.f32
echo "native and WASM renders are identical"
