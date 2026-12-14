# Roland Juno-60: how it works, and how to copy it

Research for a browser emulation. Date: 2026-12-13. This page is the summary. The notes hold the component values, equations and evidence.

## 1. What "1:1" can mean

**Bit-identical to the hardware is not possible.** A Juno-60 does not match its own previous take. The master clock is a free-running LC oscillator, the LFO never resets, and the noise is random. An error of 1 cent at 1 kHz destroys a null test in 0.87 s.

| Level | Scope | Test |
|---|---|---|
| A. Exact | Divider integers, divide-by-2 sub, 8-bit pot codes, voice assignment | Integer equality |
| B. Reproducible | Our own render: same build, patch, notes, seed | Same SHA-256 in every browser |
| C. Matched | The analogue path, against recordings of **one named unit** | Tolerances in [note 05, 3.1](notes/05-prior-art-and-fidelity.md) |

Level B proves only that nothing changed. Level C is the one that shows it sounds like a Juno-60.

## 2. Files

| Path | Content |
|---|---|
| [notes/01](notes/01-dco-and-control.md) | Master clock, divider table, saw/pulse/sub/noise, LFO, scanning, voice assignment |
| [notes/02](notes/02-vcf-vca-env.md) | IR3109 filter equations, resonance, VCA, envelope |
| [notes/03](notes/03-hpf-chorus-output.md) | High-pass, patch VCA, BBD chorus and algorithm, output, noise floor |
| [notes/04](notes/04-measurements.md) | Measurements of 167 hardware recordings; data in `measurements.json` |
| [notes/05](notes/05-prior-art-and-fidelity.md) | Other emulations, 2019 junox faults, DSP methods, browser platform, test plan |
| `notes/vcf_model.py`, `notes/resonance_fit.py`, `notes/chorus_model.py`, `notes/measure/` | Models and measurement scripts (Python, numpy, scipy, soundfile) |
| [samples/juno60-hardware](samples/juno60-hardware/README.md) | 45 recordings of one real unit, 24 bit / 44.1 kHz, MIT. **The reference set** |
| [samples/third-party](samples/third-party/SOURCES.md) | 3 CC0 recordings, lossy. Listening only |
| `schematics/` | Crops of each circuit block |
| `sources/` | Juno-60 and Juno-6 service notes, Juno-60 owner's manual. **Copyright Roland** |

Service-notes pages: 3 block diagram, 5 panel A (LFO, PWM, noise, CV mix), 7 panel B (ADC/DAC, chorus LFO), **9 voices**, **11 chorus**, 14-16 circuit text, 22-25 calibration.

## 3. How it comes together

```
 LC master clock ~1.9 MHz  <- bend, LFO, tune      (one clock for all voices)
        |
   x6 voices: 8253 divide-by-N --+-- saw (ramp + reset) --+
                                 |      '-- comparator: pulse/PWM
                                 '-- /2 flip-flop: sub    +--> mix --> VCF --> VCA --.
   one shared noise source -------------------------------'   IR3109   BA662        |
                                                                ^ resonance BA662    |
   one ADSR per voice (IR3R01) --> VCF, VCA, PWM                                     |
                                                                                     v
                                           six-voice sum --> HPF --> patch VCA --+-- dry --> L, R
                                                          4 positions  dB-linear |
                                                                                 '-- 5-pole LPF --> 2 x MN3009 BBD --> 5-pole LPF --> L / R
                                                                                      one LFO, opposite phase per side
```

One key press:

1. The key CPU assigns a voice, writes integer N to its 8253 counter, and sets a charge voltage so that the saw has the same height at each pitch.
2. The counter output resets the saw. The pulse is the saw compared with the PWM voltage. The sub toggles half a cycle after the saw reset. All three stay locked.
3. The mix is AC coupled into four OTA low-pass stages. The resonance amplifier also receives the input (confirmed in the recordings), which limits bass loss to about 7 dB at self-oscillation (14 dB without it).
4. The envelope drives the VCA directly and continuously. It drives the filter and PWM through a multiplexer, so those move in small steps.
5. The VCA is the main saturator. The schematic puts its scale at 1.95 x the saw p-p; the recordings give 2.0 to 2.2 x.
6. All voices add, then pass one high-pass, one level VCA and the chorus. The chorus has no compander, so loud patches clip the wet path and the hiss moves with the LFO.

## 4. Values to build from

| Block | Value | Evidence |
|---|---|---|
| Clock | 1.90281 MHz calibrated (A4 = 442 Hz). Recorded unit: 1.893 MHz | Service notes; measured |
| Divider | Integer table, A4 = 4305. **Not equal temperament**: C2 is 2.7 cents flat of A4 | 18 notes recovered; pitch stretch confirmed by a second method |
| Saw : pulse : sub, p-p | 1 : 0.95 : 0.90 | Measured |
| PWM | 50 to 95 % (about 96 % with envelope) | Schematic, measured |
| LFO | Triangle. PWM gets it pure and undelayed. Pitch gets it rounded: +250 / -197 cents | Schematic, measured |
| Filter | 4 x (240 pF, 68K/560), tanh per stage, oscillates at k = 4.00 | Schematic, simulation; resonance path fitted to recordings |
| Attack | Exponential to 1.75-1.8 x peak, cut at the peak | Measured |
| Decay, release | Exponential to 0; the VCA cuts the last 2 % | Measured |
| HPF | Flat / 235 / 516 / 1098 Hz nominal. Recorded unit: 251 / 554 / 1172 Hz | Schematic, measured |
| Chorus rate | 0.5135 / 0.863 / 9.75 Hz | Schematic, measured |
| Chorus delay | Linear in LFO voltage. 1.45 to about 5.2 ms; I+II: 3.3 +-0.16 ms, in phase | Schematic, measured |
| Wet level | +2.85 dB above dry at low frequency, about -6 dB at 7 kHz | Measured |

Published values that are **wrong** for this synth: HPF 154/339/720 Hz; chorus I+II at 1 Hz (a misprint in the service notes); any MC5534A, 80017A, 8 MHz crystal, software envelope or HPF bass boost (all Juno-106).

## 5. Why the 2019 junox did not match

The order is a judgement, not a listening test. All 16 faults with file and line are in [note 05, 1.2](notes/05-prior-art-and-fidelity.md).

1. Diode-ladder filter in every patch. At a 1 kHz setting it is 3 dB down at 62 Hz; four equal poles give 435 Hz.
2. Chorus interpolation weights are swapped, its rate never changes, and the BBD filters are missing.
3. Linear envelopes.
4. PWM modulation does nothing (wrong property name).
5. Patch import cut half steps and lost the octave switch.
6. Periods rounded to whole samples: up to 29 cents in MIDI 84-95. No anti-aliasing.

## 6. Recommended design

| Part | Choice | Reason |
|---|---|---|
| Core | One Rust to WASM module in an AudioWorklet, f64 filter, no `Math.*` | Same bits in every browser; same code runs in tests |
| Oscillator | Time edges by N / clock at fractional sample positions, 4-point B-spline BLEP, 4x | Worst alias near -125 dB |
| Filter | Equations of note 02, implicit trapezoidal solve, 2-3 Newton steps, 4x | 2x leaves about 2 dB error near cutoff |
| Chorus | Event-based BBD of note 03, 8.2 | Follows the hardware wet response within about 0.4 dB to 6 kHz |
| Envelope | RC states that keep their voltage on retrigger | Same as the circuit |

CPU: the six filters take about 24 % of one Ryzen 9700X core in native C at 4x. The complete engine in WASM (six voices and chorus) takes about 15 % of real time on this computer.

Build order, each step with a pass test against `samples/juno60-hardware`:

1. Offline render and comparison harness -> finds a known 1 cent and 0.5 dB error.
2. DCO -> harmonics within 1 dB, pitch within 1 cent.
3. HPF and chorus -> delay track within 100 us, wet response within 1 dB.
4. Envelope and VCA -> level within 1 dB rms to -50 dB.
5. VCF -> the `resonance-*` files within 1 dB on harmonics 1-7, except harmonic 2. Still the part with the weakest data.
6. Voice assignment, worklet, speed, then UI.

## 7. What we do not know

| Gap | Effect | How to close it |
|---|---|---|
| **Resonance at audio-band cutoffs.** The circuit is confirmed at one cutoff (65 Hz): 0.6 dB error up to slider 7.5. Tuning and level of free self-oscillation are not recorded | Whistling and bass patches with high resonance | Self-oscillation sweep; noise through the filter at resonance 0-10 |
| **Cutoff slider law.** The circuit law gives 169 Hz at 2.5; recordings give 61-90 Hz. Sliders were set by hand, with up to 2.6 : 1 spread | Patches open too far or not enough | Cutoff at every half step |
| **Divider table.** 18 notes measured, the rest interpolated | Below about 1 cent | Record every key, or read an owned CPU chip |
| Range switch of factory bank B | 56 patches can play in the wrong octave | The bank B chart, or a recording with known keys |
| Voice stealing; counter restart on a stolen voice | Attack phase | Seven-note test |
| Multiplexer period, about 0.8 ms (medium-low confidence) | Fast filter attacks | Oscilloscope |
| BBD input level | How much the chorus clips | Probe one pin |
| Spread between units | All data is from one Juno-60 | A second unit |

No public listing of the firmware was found. The full recording list is in [note 05, 8.3](notes/05-prior-art-and-fidelity.md). With one hour on a real Juno-60, record factory patches (two takes), self-oscillation, chorus, cutoff steps and envelopes.

## 8. Licences

- `samples/juno60-hardware`: MIT, keep `LICENSE.md`. `samples/third-party`: CC0.
- `sources/` and `schematics/`: copyright Roland. Keep them out of a public repository.
- junox, its fork, Hera and KR-106 are GPL. Build from these notes, not from their code.
