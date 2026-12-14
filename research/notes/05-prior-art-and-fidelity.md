# 05 - Prior art, firmware, fidelity target, DSP method, browser platform

Labels: [SCHEMATIC], [DATASHEET], [MEASURED], [CALC], [SECONDARY], [INFERRED] as in the brief. [CODE repo:file:line] = read in the cloned source.
Component values, divider clock and chorus circuit belong to the other notes. This note does not repeat them.

## 0. Decisions

| Topic | Decision | Main reason |
|---|---|---|
| Target | Match one named unit (the pendragon recordings) inside measured tolerances. Do not promise a null. | Free-running clocks (section 3) |
| Language | One Rust core, `wasm32`, no JS maths in the audio path | One binary runs in browser and in Node tests |
| Oscillator | Integer-divider timing with fractional edge position, 4-point cubic B-spline BLEP, at 4x | -125 dB worst alias below 15 kHz [CALC] |
| VCF | Four OTA stages + resonance OTA, trapezoidal, full implicit solve, Newton 2-3 iterations, f64, 4x | 4x: -181 dB alias, 0.5 dB worst harmonic error. 2x: 2 dB harmonic error [CALC] |
| Chorus | Clocked 256-cell BBD with BLEP output, circuit filters in front and behind | Chorus is in most patches. Filter and delay errors are easy to hear |
| Envelopes | RC states with threshold switch, never reset at note on | IR3R01 is an RC circuit |
| Digital part | Model CPU scan, ADC/DAC codes, gate timing as integers | This part can be exact |
| Tests | Golden hashes for determinism; hardware WAV metrics for fidelity | Two different questions |

## 1. Prior art

### 1.1 Overview

| Project | Licence | Oscillator | VCF | Envelope | Chorus | Known faults |
|---|---|---|---|---|---|---|
| dzannotti/junox 2019 | GPL-3.0 | Naive, integer sample period | Linear-core diode ladder (default) or delayed-feedback Moog | Linear ramps | Reversed linear interpolation, no filters | Section 1.2 |
| pendragon-andyh/junox | GPL-3.0-or-later | 2-point polyBLEP | Linear zero-delay 4-pole ladder | RC-like, fitted to recordings | 1-pole pre/post, linear interpolation | Section 1.3 |
| jpcima/Hera (2021) | GPL-3.0 (parts ISC) | Faust polyBLEP | 4 selectable models | From junox fork | Analog BBD line of the Holters-Parker type | README says it is not accurate; excess self-oscillation |
| Ultramaster KR-106 (2026, v2.5.13) | GPL-3.0 | 4096-point band-limited tables or polyBLEP | 4 TPT stages, 2x/4x, one Newton step per stage | RC for J6/J60 | Filters from ngspice, Hermite delay | Measured on Juno-6 and 106, not on a 60. Many fitted correction curves |
| syi-plugins `juno60vcf` (2026) | **No licence file: all rights reserved** | - (VCF, HPF, VCA, LFO only) | 4 linear 240 pF stages + tanh resonance OTA, safeguarded Newton | Circuit based | - | Best documented Juno-60 circuit work. Some values provisional |
| JohannesKlauss/Syra60 (SOUL, 2021) | None stated | Port of fork | Port of fork | Port | 7237/10644 Hz 1-poles | Same as fork. SOUL is discontinued |
| schollz/juno-60 (SuperCollider, 2025) | None stated | Port of fork | Port of fork | Port | + junologue chorus | Same as fork |
| peterall/junologue-chorus | MIT | - | - | - | Two delay lines, fitted delays, 1-pole filters | I+II runs both choruses in parallel. Hardware does not |
| jpcima/rc-effect-playground | ISC text in LICENSE | - | - | - | BBD line + filters in C++, Faust chorus | Useful reference for BBD code structure |
| karinMusaka/Juno-MFL (Max gen~) | None stated | polyBLEP | TPT, tanh in feedback only | Fitted | pendragon constants | Delayed state estimate in feedback |
| dblodorn/juno60 engine (TypeScript AudioWorklet, 2026) | MIT (engine package) | polyBLEP | ZDF, one tanh at input | pendragon curves | 12 dB/oct pre-filter at 9 kHz (estimate) | Its file marks most VCF and LFO constants as ESTIMATE |
| stevengoldberg/juno106, danilokosky/Websynth-Juno | -, AGPL-3.0 | WebAudio OscillatorNode | BiquadFilterNode | AudioParam ramps | DelayNode | Output depends on the browser. Not a circuit model |
| simozzer/Mz106, parkredding/poor-house-juno, gligli and polykit chorus boards | mixed | - | - | - | - | Juno-106 or hardware clones |

No dedicated Juno voice for VCV Rack or plain Faust was found [SECONDARY GitHub search, medium].

Sources: github.com/{dzannotti/junox, pendragon-andyh/junox, jpcima/Hera, kayrockscreenprinting/ultramaster_kr106, kunstmusik/syi-plugins, JohannesKlauss/Syra60, schollz/juno-60, peterall/junologue-chorus, jpcima/rc-effect-playground, karinMusaka/Juno-MFL, dblodorn/juno60}.

**Licence trap.** junox, its fork, Hera and KR-106 are GPL. Ports without a licence field are still derived from GPL code. A clean implementation must start from the schematic, the MIT recordings, and these notes.

### 1.2 Why the 2019 junox could not sound like the hardware

The table order is the first guess from reading the code [INFERRED]. **Section 1.2.1 has the measured order, and it is different: fault 1 is overrated, fault 2 is the largest.** The sizes are [CALC] from the code.

| # | Fault | Where | Size |
|---|---|---|---|
| 1 | **Wrong filter topology.** All 48 patches select a diode ladder. The Juno-60 has four equal buffered OTA poles. | patches.js (`type`), voice.js:68-71, diodeladder.js | At fc = 1 kHz: -3 dB at 62 Hz, -24 dB at 606 Hz. Four equal poles: 435 Hz and 1727 Hz. Resonance peak at 0.66 fc. Passband loss about 25 dB at high resonance |
| 2 | Cutoff law jumps. The result is scaled by 18000/fs, then clips to 1 above Nyquist. | params.js:71-77, voice.js:56,105 | fc = 0.41 x nominal, then 9 kHz jumps to 18 kHz |
| 3 | **Chorus interpolation weights are reversed.** | chorus.js:27 | Error against an ideal moving delay: -21.7 dB at 1 kHz, -9.3 dB at 4 kHz, -1.8 dB at 8 kHz. Correct linear: -62, -38, -25 dB |
| 4 | Chorus rate never changes. Code sets `lfo.frequency`; the class needs `setRate`. | junox.js:23,123; lfo.js:16-19 | Both modes run at 0.99 Hz, not 0.51 and 0.86 Hz |
| 5 | Chorus range and colour. No BBD filters. No I+II mode. | chorus.js:43; params.js:91-96 | Sweep 1.66 ms. Fork's hardware fit is about 3.6 ms |
| 6 | **Linear envelopes**, restarted from 0 in a new Voice object. | envelope.js:30-43; junox.js:38-58 | Release at t/T = 0.25: -2.5 dB. RC that reaches -40 dB at T: -10 dB. Clicks at retrigger |
| 7 | **PWM modulation is dead.** The patch holds `pwmMod`; the code reads `dco.lfoMod`, gets undefined, then NaN. | voice.js:89; dco.js:32 | 5 LFO-PWM and 3 ENV-PWM factory patches are static. ENV PWM does not exist |
| 8 | Patch data damaged on import: `parseInt` cuts half steps, range fixed at 8', VCA level squeezed, bank 7 dropped. | patches/Juno60.js | 136 of 840 slider cells cut. 16 "U" and 6 "D" patches play in the wrong octave |
| 9 | Bass boost and hard clip at HPF 0, before the chorus. The Juno-60 is flat there. | junox.js:96-98; params.js:59-60 | Extra lows around 75 Hz. Chords clip |
| 10 | DCO period rounded to whole samples | dco.js:28 | Table below |
| 11 | Sub period rounded on its own. A hardware flip-flop is always locked. | dco.js:30 | 42 of 85 notes (24-108) are not at 2N. Note 73: 10.9 cents, 3.5 Hz beat |
| 12 | Naive edges | dco.js:41-49 | A static integer period folds aliases onto harmonics: +0.8 dB at 10 kHz, +3.9 dB at Nyquist. PWM edges step by whole samples |
| 13 | No distortion model. One tanh at the input, one after the HPF (wrong place). | diodeladder.js; hpf.js:29 | No OTA behaviour at resonance |
| 14 | Separate unseeded noise per voice. Hardware has one source. | dco.js:50-51 | Six voices add +7.8 dB, not +15.6 dB. Not repeatable |
| 15 | Velocity scales VCA; LFO delay fade uses `max` and not `min`; steal takes voice 0 | voice.js:73; lfo.js:42; junox.js:57-58 | Wrong playing behaviour |
| 16 | Missing argument gives a NaN cutoff until the next tick. New voices get 1/4 of the Moog resonance. | voice.js:126; voice.js:51 vs 127 | Small with the default filter |

The hard-coded 44100 in synth.worklet.js:20 is **not** a pitch bug: audio.js:4,24-26 creates the context at 44100. It only adds an OS/browser resampler on 48 kHz devices.

**Pitch error in cents from `round(fs/f)`** (maximum / RMS over the octave) [CALC]: `1200*log2((fs/round(fs/f))/f)`, f = 440*2^((m-69)/12)

| MIDI | 44.1 kHz | 48 kHz |
|---|---|---|
| 24-35 | 1.0 / 0.6 | 1.1 / 0.6 |
| 36-47 | 1.9 / 0.9 | 1.4 / 0.9 |
| 48-59 | 4.0 / 2.6 | 3.4 / 1.8 |
| 60-71 | 7.7 / 4.4 | 6.4 / 4.2 |
| 72-83 | 13.7 / 7.6 | 16.4 / 9.0 |
| 84-95 | 29.3 / 19.3 | 23.3 / 16.8 |
| 96-107 | 64.0 / 28.2 | 54.4 / 30.4 |
| 108 | 74.8 | 71.9 |

Vibrato also moves in steps: 34 cents at N = 50, 68 at N = 25, 139 at N = 12.
Rounding is correct in the hardware too, but at the MHz DCO clock: maximum error = 866/N cents [CALC]. At N = 2000 that is 0.43 cents. The 2019 code rounded to the audio clock.

#### 1.2.1 Measured: the 2019 engine against recordings

The 2019 DSP code ran offline without changes (`measure/junox2019`). `fixes.mjs` replaces one faulty part at a time.

**Factory patches** (34 usable bank A recordings, method of note 06, same notes for each engine; a different unit, MP3):

| Engine | Median partial error | Partial rms |
|---|---|---|
| 2019 as shipped | 5.4 dB | 8.7 dB |
| only cutoff law fixed | 4.4 | 8.3 |
| only filter topology fixed | 5.8 | 8.9 |
| topology and cutoff law | 4.4 | 6.7 |
| only chorus fixed | 4.9 | 8.5 |
| only envelopes fixed | 5.1 | 8.1 |
| only oscillator mix fixed | 5.1 | 8.4 |
| only PWM / HPF / pitch fixed | 5.4 / 5.4 / 5.3 | 8.3 / 8.4 / 8.7 |
| only patch data fixed | 6.0 | 8.6 |
| all nine fixed | 2.9 | 4.9 |
| new engine | 2.3 | 3.7 |
| wrong patch, new engine (note 06) | 8.3 | 13.1 |

A long-window spectrum does not see envelope shape, clicks or chorus movement. It underrates faults 3, 4 and 6.

**Filter notes of the target unit**, best cutoff and resonance searched for the 2019 engine: 2.1 dB (cutoff 7.5), 2.3 (5), 5.5 (2.5), 1.4 to 3.7 (resonance). With the nominal sliders the same notes are 10 to 28 dB off. So the diode ladder can come near the shape; the slider laws put it in the wrong place.

**Laws** (2019 / hardware): decay to -20 dB 0.13/0.07, 0.94/0.71, 4.2/3.2, 15.7/12.4 s at sliders 2.5, 5, 7.5, 10. Attack to peak 0.06/0.03, 0.25/0.22, 0.92/0.66, 3.25/3.27 s. The chorus LFO runs at 1 Hz in both modes.

Fault 17, not in the table: `noteToFrequency` uses 81 for A 440 and `MIDIController` sends the key as it is, so a MIDI keyboard plays one octave low.

### 1.3 pendragon-andyh/junox fork

Main DSP work: June-August 2020. The November 2026 commits (0.3.1-0.3.3) change tooling, steal the quietest voice, and fix an envelope phase bug. They do not change the sound.

| Improved | Value [CODE src/junox] |
|---|---|
| Factory calibration tuning | A = 442 Hz (dco.js:18-20). The recorded unit itself sounds at 439.75 Hz (notes 01, 04) |
| polyBLEP; sub derived from main phase; PWM updates at wrap (dco.js:44) | - |
| Pulse droop from AC coupling | x0.998 per sample (dco.js:61,68). Depends on sample rate |
| Attack points (s) at slider 0, 2.5, 5, 7.5, 10 | .001, .03, .24, .65, 3.25 |
| Decay/release points (s) | .002, .096, .984, 4.449, 19.783 |
| LFO rate points (Hz) | .3, .85, 3.39, 11.49, 22.22 |
| LFO delay (s) / fade (s) | 0, .0639, .85, 1.2, 2.685 / .001, .053, .188, .348, 1.15 |
| Chorus I, II, I+II | .513, .863, 9.75 Hz. I/II delays 1.54-5.15 ms (L), 1.51-5.40 ms (R). I+II 3.22-3.56 / 3.28-3.65 ms |
| Chorus filters | 7237 Hz before, 10644 Hz after, 1-pole each |

Remaining faults: linear filter, so no amplitude control of self-oscillation; sine LFO (junox.js:42); no oversampling; `tanh(3x)` on the voice sum; noise per voice; no 8253 divider; phase reset at note on (dco.js:24); VCF LFO depth multiplied by the amp envelope (voice.js:75); BBD saturation disabled (chorus.js:150); linear-interpolated delay.

HPF table there (140/250/520/1220 Hz): positions 1-3 are near the recorded unit (251/554/1172 Hz, note 03). The circuit gives 235/516/1098 Hz nominal. Position 0 is flat, so 140 Hz there is wrong.

### 1.4 KR-106 and syi: what to learn

KR-106 [CODE], Juno-6 measurements unless marked:
- Self-oscillation level is flat within 0.5 dB from 112 Hz to 14 kHz.
- Inter-voice filter spread is +/-17 cents on one Juno-6.
- Juno-60 cutoff fit: `f = 28*exp(7.262*s)` Hz, s = 0..1. It gives 248 Hz at s = 0.3, the service-note adjustment point.
- BBD noise -48.5 dB and dry noise -67.8 dB against one saw.
- It ships a WASM AudioWorklet (125 kB binary). This proves the platform is sufficient.
- Its CHORUS_SPEC.md is stale against its own code. Trust the code.

syi `juno60vcf/research` [SECONDARY https://github.com/kunstmusik/syi-plugins]. Formulas are facts; do not copy its text or code:
- `u = x - K*L*tanh((y4 - c*x)/L)`, c = 0.3078. The input also enters the resonance OTA. That is the Roland passband compensation.
- Small signal: `H = (1 + cK)P/(1 + KP)`, P = four poles. Oscillation at K = 4, K max 4.2.
- ENV to VCF goes through a transistor driver. Slider 4 gives 3.91 octaves, not 4.8. Slider 10 gives 12 octaves.
- Alias of a 31.95 kHz self-oscillation residual: 2x -40.5 dBFS; 4x -72.6 dBFS at 44.1 kHz, -125.8 dBFS at 48 kHz.
- Slider loading: pot voltage `u = p/(1 + (50/47)*p*(1-p))`.

### 1.5 Commercial emulations and listening tests

- TAL-U-NO-LX: the developer modelled his own unmodified Juno-60. BLEP oscillators, ZDF filter with non-linear parts, filter 4x oversampled [SECONDARY https://www.amazona.de/vergleichstest-roland-juno-60-vs-tal-u-no-lx-v2-plugin/].
- The same review found saw and sub convincing. Differences: narrow pulses lose bass on hardware, behaviour near self-oscillation, chorus slightly wider on hardware, voice stealing.
- Those four points are a good priority list for our listening tests.
- No null test or controlled ABX test of TAL, Roland Cloud, Arturia, Cherry or Softube was found. Only reviews, forum opinion and vendor video [SECONDARY, medium]. Do not quote "indistinguishable" claims.

### 1.6 Conflicts

| Item | Values | Believe |
|---|---|---|
| Chorus I / II rate | pendragon 0.513 / 0.863 Hz (Juno-60 recordings); service notes 0.5 / 0.83; KR-106 0.393 / 0.797 and Juno-6 notes 0.4 / 0.67 | pendragon, for this unit. The KR-106 values are from a Juno-6 |
| Chorus I+II rate | pendragon 9.75 Hz; service notes print 1 Hz; Juno-6 about 8 Hz | 9.75 Hz. "1 Hz" is probably a misprint for 10 Hz |
| Chorus LFO shape in I+II | Sine or triangle, by author | Resolved in note 03: triangle through a 1.06 Hz RC, so almost a sine, in phase on both channels |
| Slider pots | mpc port: plain linear 50 kB. Factory tape bytes: strongly non-linear A/D/R codes (section 6) | The tape bytes |

## 2. Firmware

| Device | Dump | Disassembly | Location |
|---|---|---|---|
| uPD8049C-238 main CPU (Juno-6, early Juno-60) | **Yes**, 0x800 bytes, CRC 18fa7cc5, SHA-1 eebda5bbe6c3153a5549de1853e69da403811df3 | None found | Metadata: MAME `src/mame/roland/juno6.cpp` (BSD-3, driver marked not working, no sound). Archives that list the file: https://www.alexanderpeppe.com/eprom-bins/ , https://dbwbp.com/index.php/9-misc/37-synth-eprom-dumps |
| uPD8049C-380 (later Juno-60) | None found | None found | - |
| uPD80C49C-028 panel/memory CPU | None found | None found | - |
| Juno-106 ROMs | Yes | Yes | ErroneousBosh/j106roms. **Other model** |

ROM images were not downloaded. Their copyright belongs to Roland.

What MAME documents for the 8049 board: 11 MHz crystal, two 8253 timers selected by P2.4/P2.5, CD4099 latch strobed by P2.7, 8251 USART at 2 MHz with 500 kHz serial clock, keyboard read on port 1. A comment says the same program supports DCB on the Juno-60.

The -238 replacement needs a reset-circuit change, so -238 and -380 are not proven identical [SECONDARY http://notebook.zoeblade.com/UPD8049.html].

Consequence: **no public source gives the divisor table, the KCV table or the voice-assign code.** Two ways to get them:
1. Read a legally owned CPU. Disassemble with an MCS-48 tool. About 2 kB: a few days of work.
2. Measure. Record all 61 keys in three ranges with a counter or a long FFT. Divider integers follow from frequency ratios (section 8, R1).

## 3. What "bit identical" can mean

Two Juno-60 units do not null. The same unit does not null with itself from take to take. Causes:
- The DCO master clock is a free-running LC oscillator. It drifts with temperature and bender voltage.
- LFO, chorus LFO and BBD clock phases at note on are random.
- Noise is random. Component tolerance, trimmer position and age differ.
- The recording ADC has its own clock and filters.

Why a null is a weak metric [CALC], residual `20*log10|1 - g*exp(j*phi)|`:

| Error | Best null |
|---|---|
| 0.1 dB gain | -38.7 dB |
| 0.5 dB gain | -24.5 dB |
| 1 degree phase | -35.2 dB |
| 1 cent pitch at 1 kHz (0.58 Hz) | Gone after 0.87 s (180 degrees) |

So "identical" has three levels:

| Level | Scope | Criterion |
|---|---|---|
| A. Exact | Divider integers, sub = divide by 2, ADC and DAC codes, scan order and period, voice assign, arpeggio order, latch bits, tape patch bytes | Equality, tested with integers |
| B. Deterministic render | Same build, patch, MIDI, seed, sample rate | SHA-256 of f32 PCM equal in Node, Chrome, Firefox, Safari |
| C. Hardware match | Analog path, against recordings of one unit | Tolerances below |

### 3.1 Tolerances for level C

These limits are proposals [INFERRED]. First measure take-to-take spread of the hardware. A limit must not be smaller than that spread.

| Quantity | Metric | Pass | Goal |
|---|---|---|---|
| Pitch relative to unit clock | cents, after one global tuning fit | 1 | 0.2 |
| Harmonic levels, static tone, VCF open | dB per harmonic to 10 kHz | 1.0 | 0.5 |
| Same, 10-16 kHz | dB | 2.0 | 1.0 |
| Pulse duty | percentage points | 0.5 | 0.2 |
| VCF magnitude above -50 dB | dB, noise method | 1.5 | 0.75 |
| VCF cutoff against slider | cents | 100 | 30 |
| Resonance peak height | dB | 1.5 | 0.5 |
| Self-oscillation | cents / dB / THD dB | 50 / 1 / 3 | 20 / 0.5 / 1 |
| Envelope level against time | dB RMS above -50 dB | 1.0 | 0.5 |
| Envelope and LFO times | % | 10 | 3 |
| Chorus delay curve | microseconds RMS | 100 | 30 |
| Chorus rate | % | 2 | 0.5 |
| Noise floor per octave | dB | 3 | 1 |
| Full patch | multi-resolution STFT, log magnitude L1, windows 512/2048/8192 | Not above 1.5 x take-to-take distance | 1.1 x |
| Phase-aligned null, one cycle, no chorus | dB | -25 | -35 |
| Listening | ABX, 16 trials, level-matched 0.1 dB | 12 of 16 correct (p = 0.038) not reached | Same, trained listeners |

Use single-cycle nulls only: estimate f0, resample both to 2048 points per cycle, average cycles, align phase and gain, subtract. This removes clock drift.

### 3.2 Unit-to-unit variation

| Data | Source |
|---|---|
| Filter +/-17 cents across 6 voices, one Juno-6 | [SECONDARY KR-106] |
| VCF +/-5 %, envelope +/-8 %, VCA +/-0.5 dB, pitch +/-3 cents | KR-106 defaults. **Assumed by its author, not measured** |
| Chorus rate 0.39 (Juno-6) to 0.51 Hz (Juno-60) | Different models; not a tolerance |

No published statistics for several Juno-60 units were found. Make per-voice spread a seeded parameter set. Ship the fitted unit as default and zero spread for tests.

## 4. DSP methods

### 4.1 DCO

Model time in DCO clock ticks, not in phase.
- `edge_{n+1} = edge_n + N/F`. N = integer divisor latched at the edge. F = master clock, including bender and LFO modulation.
- Pulse edge: the instant when the ramp crosses the PWM comparator level. Solve it from ramp slope and PWM voltage.
- Sub: toggle at the same edge.
- Each edge has an exact fractional sample position. Add a band-limited step there. For the saw, also correct the finite reset time and slope if the DCO note gives them.

Alias data:

| Method at 44.1 kHz, 1x | Highest saw fundamental with no audible alias |
|---|---|
| 2-point polyBLEP | 2135 Hz |
| Table BLEP, 32 points | 2036 Hz |
| 3-point B-spline | 4591 Hz |
| 4-point cubic B-spline | 7845 Hz |

[SECONDARY https://mac.kaist.ac.kr/pubs/ValimakiPeknenNam-jasa2012.pdf table VIII]

Worst single alias / total alias below 15 kHz, dB relative to the fundamental, 48 kHz base, ideal decimator [CALC]:

| f0 | Method | 1x | 2x | 4x | 8x |
|---|---|---|---|---|---|
| 1046 Hz | naive | -30/-16 | -38/-23 | -45/-29 | -51/-35 |
| 1046 Hz | 2-point polyBLEP | -47/-43 | -69/-63 | -89/-82 | -107/-100 |
| 1046 Hz | 4-point B-spline | -65/-62 | -99/-96 | -133/-129 | -163/-158 |
| 4186 Hz | naive | -18/-10 | -26/-17 | -33/-23 | -39/-29 |
| 4186 Hz | 2-point polyBLEP | -35/-34 | -60/-58 | -80/-77 | -98/-95 |
| 4186 Hz | 4-point B-spline | -52/-52 | -94/-93 | -127/-125 | -157/-155 |

Formula: harmonic amplitude `(1/k)*sinc(k*f0/Fs)^p`, p = 0, 2, 4, folded at Fs.
B-spline droop at 15 kHz: -5.8 dB at 1x, -0.35 dB at 4x. Correct the 4x droop in the decimator.

**Choice: 4-point B-spline BLEP at 4x.** The VCF needs 4x in any case. Naive 8x is not good enough. Wavetables are worse here: they hide divider timing, PWM edges and modulation inside the cycle.

### 4.2 VCF

State equations per stage, `g = tan(pi*fc/Fs)`:
- Generic form for the solver tests below. For the product use the circuit equations in note 02 section 4 (inverting stages, 68K/560 dividers).
- `dy_i/dt = wc*Vs*f((y_{i-1} - y_i)/Vs)`, f = tanh for the OTA, linear if the stage swing is small.
- `y_0 = x - K*L*tanh((y4 - c*x)/L)`.
- Trapezoidal rule gives four coupled equations. The Jacobian is a lower bidiagonal matrix plus one corner element, so one Newton step costs two forward passes. No matrix library.
- Start from the last sample. Stop on residual. Cap at 8 iterations.

The four stages matter only if the stage swing is near the OTA limit. syi treats them as linear, KR-106 as non-linear. Decide from the attenuator values in the VCF note and from recording R6.

Test model: four tanh stages, tanh feedback, 48 kHz, f64, band-limited 2093 Hz saw. A = saw amplitude / OTA scale. Alias = non-harmonic energy below 15 kHz; harmonic error = worst of the first 10 harmonics below 15 kHz against 32x. [CALC]

| fc, K, A | 1x alias / harmonic | 2x | 4x | 8x |
|---|---|---|---|---|
| 6 kHz, 3.5, 0.3 | -58 dB / 10.7 dB | -140 / 2.1 | below -290 / 0.49 | 0.11 |
| 6 kHz, 3.5, 1.0 | -43 / 11.4 | -91 / 2.2 | -186 / 0.50 | 0.12 |
| 12 kHz, 3.8, 1.0 | -41 / 5.5 | -86 / 1.3 | -181 / 0.34 | 0.08 |

The harmonic error is bilinear frequency warping, not aliasing. This is the real reason for 4x.

Peak solver error against a converged solution:

| Case | 1 iteration | 2 | 3 |
|---|---|---|---|
| 2x, fc 12 kHz, K 3.8, A 1 | -10 dB | -74 | -167 |
| 4x, fc 12 kHz, K 3.8, A 1 | -36 dB | -106 | -245 |
| 4x, fc 6 kHz, K 3.5, A 1 | -51 dB | -149 | -296 |

**Choice: 4x, two Newton iterations minimum, three for margin.** Use a fixed count if you want SIMD across voices. Limits: these cases use constant fc and driven input. Self-oscillation above 15 kHz needs 8x or a cutoff limit (syi numbers, section 1.4).

ADAA: not recommended here. It reduces alias of a static non-linearity, but the solver at 4x is already below the noise, and ADAA adds delay inside the loop. [INFERRED]
References: Huovilainen DAFx-04 https://www.dafx.de/paper-archive/2004/P_061.PDF ; IR3109 analysis https://electricdruid.net/roland-filter-designs-with-the-ir3109-or-as3109/ . The DAFx server did not answer during this work; that paper was not re-read.

### 4.3 Chorus BBD

| Method | Note |
|---|---|
| Interpolated delay | Cheapest. No clock alias, no sample-and-hold droop. Good first version with Hermite or better |
| Holters-Parker, DAFx-18 | Clocked cells, analog filters as modal sums evaluated between samples. Not free of alias |
| BLEP BBD, DAFx-25 | Adds BLEP at each clock edge of the output staircase |

DAFx-25 results at 44.1 kHz, 4096 stages, signal to alias [SECONDARY https://dafx25.dii.univpm.it/wp-content/uploads/2025/09/DAFx25_paper_29.pdf]:

| BBD clock | Trivial | BLEP | BLEP + Lagrange input |
|---|---|---|---|
| 10 kHz | 16.9 dB | 19.1 dB (48.0 dB without the alias that the real chip also has) | 19.1 dB |
| 50 kHz | 30.9 | 67.1 | 82.5 |
| 90 kHz | 36.0 | (+27.8 dB) | no gain |

For the MN3009, delay = 256/(2*fclk): 1.54-5.15 ms is 83-25 kHz [CALC]. At the long end the clock is close to the audio band, so real clock alias exists.
**Choice:** the event-based method of note 03 section 8.2 (128 stored values, filters evaluated exactly at each clock tick). It needs no BLEP and no Lagrange input, and it is checked against the recordings. Integrate the clock frequency over time. Do not set delay directly: delay is the time the sample needs to travel, so a delay read from the present clock value is wrong under modulation.

### 4.4 Envelope, LFO, control path

- Envelope: `v += (target - v)*(1 - exp(-dt/tau))`. Attack target is above the switch threshold. Switch to decay when v crosses the threshold. Compute the crossing time inside the sample.
- Keep the capacitor voltage at retrigger. Keep it when the voice is reassigned.
- LFO: integrate the triangle core as a circuit. Apply the service-note rates as checks.
- CPU-driven CVs (KCV, sample-and-hold pots): update at the real scan time, then apply the hold RC. Do not smooth with invented constants.
- Analog CVs (ENV, LFO to VCF and PWM): evaluate at base rate at least, interpolate linearly to 4x. `tan` and `exp2` per sample: use a polynomial, about 1e-7 relative error.

### 4.5 Decimator and denormals

- One 4x half-band chain after the VCA sum, shared by all voices. Passband to 20 kHz, stopband at least -100 dB. Linear-phase FIR is fine for fixtures. Minimum-phase IIR gives lower latency.
- WASM has no flush-to-zero mode [INFERRED from the numerics spec]. Denormals cost nothing on the test CPU (Ryzen 9700X, f64 multiply-add loop, 17 ms both cases [MEASURED]). Older CPUs can be 10-100 times slower [INFERRED]. The circuit noise source solves it. Also add a 1e-20 bias in test mode.

## 5. Browser platform

| Fact | Consequence |
|---|---|
| Render quantum is 128 frames by default. `renderSizeHint` is experimental. [SECONDARY https://developer.mozilla.org/en-US/docs/Web/API/AudioContext/AudioContext] | Budget at 48 kHz: 2.67 ms. Core must accept any block size |
| The browser must resample if the context rate is not the device rate [SECONDARY https://webaudio.github.io/web-audio-api/] | Do not force 44100. Use the device rate and compute coefficients from it |
| SharedArrayBuffer needs cross-origin isolation (COOP + COEP headers) [SECONDARY MDN SharedArrayBuffer] | Avoid it. `MessagePort` is enough for notes and sliders. Timestamp events |
| WASM f32/f64 + - * / sqrt are exact IEEE-754, round to nearest even [SECONDARY https://webassembly.github.io/spec/core/exec/numerics.html] | Same binary gives the same bits, except NaN sign and payload |
| Relaxed SIMD results depend on the implementation, including `relaxed_madd` [SECONDARY https://github.com/WebAssembly/relaxed-simd/blob/main/proposals/relaxed-simd/Overview.md] | Do not use it. Plain 128-bit SIMD is deterministic |
| ECMAScript allows approximate `Math.sin`, `Math.tanh`. Firefox results differed by platform [SECONDARY https://bugzilla.mozilla.org/show_bug.cgi?id=531915] | No imported `Math.*`. Compile sin, exp, tan, tanh into the module |

### 5.1 Language

| Option | For | Against |
|---|---|---|
| **Rust (chosen)** | No implicit fused multiply-add, pure-Rust `libm`, small `no_std` module, native tests from the same code | Toolchain to install |
| C++ / Emscripten | Most DSP references; KR-106 uses it | Runtime glue; check `-ffp-contract=off` and never `-ffast-math` |
| Zig | Small output | Young ecosystem |
| AssemblyScript | Familiar to JS developers | Weaker optimiser, few DSP libraries |

The reasons are [INFERRED]. Any of the four can give the same sound.

### 5.2 CPU estimate

Six voices, VCF solver only, 48 kHz, scalar f64, one core of a Ryzen 7 9700X [MEASURED with a scratch benchmark]:

| Oversampling / Newton | Native C, libm tanh | JS, `Math.tanh` | JS, rational tanh |
|---|---|---|---|
| 2x / 2 | 14 % | 21 % | 11 % |
| 4x / 1 | 17 % | 30 % | 14 % |
| 4x / 2 | 24 % | 43 % | 21 % |
| 8x / 2 | 46 % | 85 % | 42 % |

- WASM itself was not measured: no WASM toolchain on this machine. Expect about the native number, +10-30 % [INFERRED].
- tanh cost dominates. A polynomial tanh plus two-lane f64 SIMD should give 4x / 2 at 8-12 % of this core [INFERRED].
- A laptop three times slower then uses 25-35 %. That fits. 8x does not fit on weak devices.
- If the stages are linear (syi model), only one scalar unknown remains. The cost falls by about four times [INFERRED].
- Use f64 in the filter. f32 rounding noise in four poles at low cutoff is a risk and the saving is small.

### 5.3 Bit-reproducible renders

1. One committed `.wasm` with a pinned compiler. Compare hashes of renders from that binary.
2. No clock, no `Math.random`. One seeded integer PRNG for noise and tolerance.
3. All start phases come from the seed. Real mode randomises the seed at start.
4. Events are applied at an explicit sample index. Output must not depend on block size: test 1, 64, 128 and 4096.
5. No NaN. Canonicalise before hashing and fail the test if one appears.
6. Hash f32 PCM from the core directly. Do not hash speaker output or a file made by the browser encoder.
7. Native and WASM hashes can differ. Keep one golden set, made by WASM in Node.

## 6. Factory patches

**Origin.** `patches/Juno60.csv` is the "Sample Sounds" chart in the owner's manual (printed p. 24-28): 7 banks of 8 patches. Sliders are 0-10 in half steps, HPF 0-3, VCA level -5..+5, transpose D/N/U, polarity N/I, PWM source L/M/E, VCA E/G. I read the scan.
- The fork's CSV agrees with the manual in every row that I checked (53 of 56 by eye; 28, 48, 68 only against tape bytes).
- Transpose is not stored in memory or on tape. Bank 7 uses self-oscillation and the manual tells the user to retune FREQ.

**Errors in the 2019 CSV against the manual:** 33 PWM 9 -> 8; 35 and 36 resonance 4 -> 3; 54 sub on -> off; 63 VCA +1 -> -1; noise of 71-78 is 10, 0, 2, 0, 2, 2, 10, 0; 78 VCF LFO 2 -> 0; range column missing.

**A better source: the factory tape.** KR-106 ships decoded bytes for both banks (`tools/juno60_group1.csv`, `juno60_group2.csv`, GPL repository). Format: https://wolfeffect.wordpress.com/juno-60-tape-format-reverse-engineered/ . Audio: https://sunshine-jones.com/roland-factory-data-cassettes/ (no licence stated, link only). The syi decoder reports 64 valid checksums.

Tape byte (median) for each manual slider value [CALC from group 1]:

| Control | Slider -> byte |
|---|---|
| Sub, noise, PWM | About 25.5 per unit (5 -> 130) |
| VCF ENV, RES, KYBD | 1 -> 8..14, 3 -> 70, 5 -> 128 |
| VCF FREQ | 1 -> 8, 2 -> 36, 3 -> 72, 4 -> 99, 5 -> 128, 6 -> 147, 7 -> 177, 8 -> 217 |
| LFO rate | 0 -> 24, 3 -> 50, 4 -> 60, 5 -> 75, 6 -> 96 |
| LFO delay (inverted) | 0 -> 255, 2 -> 149, 4 -> 93, 6 -> 58, 8 -> 22, 9 -> 7 |
| Attack | 0 -> 31, 1 -> 51, 2 -> 120, 3 -> 141, 4 -> 162, 6 -> 195, 10 -> 255 |
| Decay | 0 -> 0, 1 -> 24, 2 -> 99, 3 -> 135, 4 -> 159, 5 -> 180, 6 -> 192, 7 -> 207, 8 -> 225, 10 -> 255 |
| Sustain | 2 -> 33, 5 -> 128, 8 -> 217 |
| Release | 1 -> 21, 2 -> 101, 3 -> 139, 4 -> 155, 5 -> 179, 6 -> 192, 8 -> 234, 10 -> 255 |
| VCA level | -3 -> 51, -2 -> 72, -1 -> 97, 0 -> 121, +1 -> 152, +2 -> 179, +3 -> 223, +4 -> 231, +5 -> 255 |

- Bytes are ADC readings of the pot voltage. They include pot taper and loading. They are control voltage, not slider travel.
- Store patches as bytes. Drive the synth from `byte/255 * Vref`. Use the table only for slider display.
- Manual and tape agree on polarity, VCA mode, LFO trigger, saw, pulse and sub for all patches. They differ on PWM source for 53 and 56 (tape: ENV) and on HPF for 72 and 74.
- HPF codes 0 and 1 are swapped on tape (code 1 = panel 0). KR-106 reads code 1 as a bass boost. That is doubtful for a Juno-60: position 0 is flat.

## 7. Other recordings

Downloaded to `research/samples/third-party/` (CC0, details in SOURCES.md): JUNO-60_Manual_PWM.ogg, JUNO-60_PWM_Strings.ogg, JUNO-60_Resonance_Sweep.ogg. Good for listening, not for fitting.

Links only:

| Source | Licence | Quality | Unit |
|---|---|---|---|
| https://freesound.org/people/voxlab/sounds/719538/ | CC0, login | 192 kHz / 24 bit, 10.5 s, RME Babyface Pro. **Best file for DCO noise bandwidth** | Juno-6 |
| https://freesound.org/people/voxlab/sounds/835193/ | CC0, login | 48 kHz / 24 bit noise, 31 s | Juno-6 |
| https://freesound.org/people/voxlab/sounds/721556/ | CC0, login | 48 kHz / 24 bit, 18 s release | Juno-6 |
| https://freesound.org/people/jessepash/sounds/167147/ | CC0, login | 48 kHz / 24 bit, 13.5 s | Juno-60 |
| https://github.com/publicsamples/Roland-Juno-6 | Unlicense | 19 patches. Repository has MP3 demos and SFZ, WAV hosted elsewhere | Juno-6 |
| https://www.synthmania.com/juno-60.htm | None stated | All factory patches, about 128 kb/s MP3 | Juno-60 |
| amazona.de review above | None stated | 320 kb/s MP3, A/B pairs with TAL, filter, sub, chorus | Juno-60 |
| https://www.youtube.com/watch?v=-hpDNlpjxZ8 "the 56 classic factory patches" | - | Lossy. Not checked by ear | Juno-60 by title |
| https://www.youtube.com/watch?v=u-RsUZV5XpY "reset to factory patches" | - | Lossy. Not checked by ear | Juno-60 by title |

Beware: many "Juno-60 presets" videos are the JU-06A or Roland Cloud.

## 8. Verification

### 8.1 Three test sets

| Set | Question | Data | Runs |
|---|---|---|---|
| Unit | Is each block equal to its circuit? | Analytic: RC curves, pole positions, divider integers, solver against 32x reference | Every commit |
| Golden | Did the sound change without intent? | SHA-256 of about 60 short renders, block-size test | Every commit. Update needs a listening note |
| Hardware | Is it like a Juno-60? | 167 MIT recordings (44.1 kHz, 24 bit, stereo) + new ones | Nightly, with a report |

A golden hash never shows that the sound is right. Do not count it as fidelity evidence.

### 8.2 Hardware harness

1. One manifest row per WAV: file, patch bytes, notes, gate times, known faults. Take settings from file name, folder README and `TestPlan/Juno60_ToneTestPlan.xlsx`.
2. Render at 44.1 kHz through the offline core.
3. Align: onset by envelope threshold, then cross-correlation. Fit **one** gain and **one** master tuning for the full set, not for each file. A fit per file hides errors.
4. Free nuisance phases (LFO, chorus) are searched, and the found value is reported.
5. Metric by file class: harmonics, envelope, delay track, MRSTFT (section 3.1).
6. Fit on part of the files. Keep about 25 % unseen. Report both.
7. Output one table: file, metric, value, limit, pass. Add spectrogram pairs for failures.

### 8.3 New recordings that close the biggest gaps

The pendragon set has one unit, coarse slider steps (0, 2.5, 5, 7.5, 10), one 44.1 kHz rate, and few combinations.

Method: 96 kHz / 24 bit, 192 kHz for R2 and R5. DC-coupled input if possible. No effects, fixed gain, peak near -12 dBFS. Warm up 30 minutes. Record a 1 kHz reference tone and the loopback response. Note serial number, CPU type (-238 or -380), service history. Photograph the panel. Base patch: saw, VCF 10, RES 0, ENV/LFO/KYBD 0, HPF 0, VCA gate, level 0, chorus off.

| ID | Recording | Closes | Priority |
|---|---|---|---|
| R1 | All 61 keys, 16'/8'/4', 4 s each, bender centred, then the first key again | Divider table, clock drift, KCV steps | 1 |
| R2 | C2, C4, C6: saw; square; sub alone; noise alone 30 s (192 kHz) | Waveshape, edge time, noise spectrum, mixer levels | 1 |
| R3 | Noise alone, RES 0, FREQ 0-10 in steps of 0.5, 10 s each | Cutoff law, pole count and match | 1 |
| R4 | Noise alone, FREQ 5, RES 0-10 in steps of 1 | K law, passband compensation | 1 |
| R5 | RES 10, no source, FREQ 3-10 in steps of 0.5; same with KYBD 10 on all C keys | Self-oscillation pitch, level, limit, tracking, HF roll-off | 1 |
| R6 | Saw C2, FREQ 5, RES 0/5/8/10, one key, then the same key with 1, 2, 3 sources on | **Are the OTA stages non-linear at real level?** | 1 |
| R7 | One key six times, all other keys released, for R3 (FREQ 5), R5 (FREQ 6) and ENV A5 D5 S5 R5 | Spread between the six voices | 1 |
| R8 | Chorus I, II, I+II with VCF and VCA open: a steady 4 kHz self-oscillation sine for 60 s. If a probe point at the chorus input is available, add 1 ms clicks at 20 Hz | Delay against time, LFO shape, L/R phase | 1 |
| R9 | Chorus modes: noise for 60 s, then silence for 60 s; self-oscillation 1 kHz at VCA level -5, 0, +5 | Wet filters, wet/dry gain, hiss, BBD distortion | 1 |
| R10 | ENV on a self-oscillating VCF and on the VCA: A, D, R at every whole slider step, S = 0, 5, 10 | ADSR law, attack threshold, ENV-to-VCF law | 1 |
| R11 | ENV to VCF 0-10 in steps of 1, both polarities, fixed A0 D8 S0 | ENV driver non-linearity | 2 |
| R12 | Retrigger during attack and release; gate of 5, 10, 20, 50 ms | Capacitor memory, scan delay, jitter | 2 |
| R13 | Play keys 1-8 in order, release in mixed order, repeat; also with HOLD | Voice-assign rule and steal rule | 2 |
| R14 | LFO to DCO on C4, rate 0-10 steps of 1; delay 0-10 steps of 1; auto and manual | LFO shape, rate, fade | 2 |
| R15 | PWM manual 0-10 steps of 1; LFO and ENV PWM, depth 10, 60 s | Duty law and limits, zero-width behaviour | 2 |
| R16 | HPF 0-3 with noise; VCA level -5 to +5 steps of 1 | HPF poles, level law | 2 |
| R17 | R2 and one R3 point with 1, 2, 4, 6 keys; unison if possible | Sum-bus distortion, crosstalk | 2 |
| R18 | All 56 factory patches, C3 and a C-E-G chord, 4 s hold + release, **two takes** | Full-patch test and take-to-take spread | 1 |
| R19 | R1 (12 keys), R5, R8, R10 on a **second** unit | Unit spread | 3 |

If only one hour is available: R18, R5, R8, R3, R10.
With an oscilloscope, also probe the DCO master clock, the chorus LFO output and both BBD clocks. These three replace much audio inference.

## 9. Open questions / needs real hardware

1. Divisor table, KCV table and assign code: no public listing (R1, R13, or a legal ROM read).
2. Does -380 firmware differ from -238 in sound or timing?
3. Are the IR3109 stages driven into the non-linear region? Note 02 calculates 30 mV (one waveform) to 89 mV (all sources) at the first pair against 52 mV, so keep the tanh stages. R6 would prove it.
4. Resolved in note 03: chorus I+II is 9.75 Hz, near-sine, in phase.
5. BBD level for a given distortion, and hiss spectrum, on a Juno-60 and not a Juno-6 (R9).
6. Unit-to-unit spread: no data. All published tolerances are assumptions (R7, R19).
7. Take-to-take distance is unknown, so the limits in 3.1 are provisional (R18).
8. WASM performance: not measured. Do it in the first prototype on one slow laptop and one phone.
9. Safari: relaxed-SIMD support and hash equality were not verified. The design does not need relaxed SIMD.
10. Origin of the HPF mismatch between tape and manual for patches 72 and 74.

## 10. Method note

Sources were cloned and read. No downloaded code was run. Benchmarks and tables marked [CALC]/[MEASURED] come from scratch scripts written for this note. They are not part of the project.
