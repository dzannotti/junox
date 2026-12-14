# junox

[Play it in the browser](https://dzannotti.github.io/junox/)

A Roland Juno-60 for the browser. The engine is Rust, compiled to WASM, and runs in an AudioWorklet.
The target is one real unit: the one in `research/samples/juno60-hardware`. See `research/README.md` for the circuit and the measurements.

## Run

    ./build.sh
    python3 -m http.server -d web

Open http://localhost:8000.

A push to `master` runs the checks and publishes `web` to GitHub Pages.

## Check

    ./check.sh

This runs the lints and the tests, then compares a native render with a WASM render, byte for byte. The tests compare the engine with hardware recordings, each with a limit.

    mise x -- cargo run --release -p junox-lab
    mise x -- cargo run --release -p junox-lab -- --settle envelope

The first command prints the full comparison table. The second searches again for the panel settings that the recordings do not state, for files with `envelope` in the name.

## Signal path

Each circuit block is a separate file in `crates/engine/src`. Blocks do not call each other; `voice.rs` and `engine.rs` connect them. The highpass filter is only a one-pole filter, so it has no file of its own.

    slider -> knobs -> 8-bit code (patch) -> panel (circuit laws)
    dco -> vcf -> vca      one per voice, with envelope
    sum -> decimator -> hpf -> vca level -> chorus

## Parts

| Path | Content |
|---|---|
| `crates/engine` | The synthesizer. `unit.rs` holds the values of the recorded unit |
| `crates/lab` | Comparison with the recordings |
| `crates/wasm` | C interface for the worklet |
| `web` | Page, panel and worklet. `factory.txt` holds both factory banks, as the bytes of the factory tape |

## History

The 2019 JavaScript version is in the git history, up to commit `f10da74`. The panel design comes from it. The sound engine does not.

## Licence

GPL-3.0, see `LICENSE`. The hardware recordings have their own licences: see `research/samples`.
