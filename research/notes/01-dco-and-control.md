# 01 - DCO, waveforms, LFO and digital control path (Juno-60)

Labels: [SCHEMATIC p.N] = JUNO-60 service notes page N. [J6 p.N] = JUNO-6 service notes. [MEASURED file] = WAV in the `pendragon-andyh/Juno60` repository (MIT licence, one Juno-60, 44.1 kHz). [DATASHEET], [CALC], [SECONDARY], [INFERRED] as in the brief. Confidence is high unless stated.
Crops are in `research/schematics/`, which is not in the repository because the pages are copyright Roland.

## 0. What to build (short version)

1. One master clock for all six voices: `fclk(t) = 1.90281 MHz * 2^(cents(t)/1200)`. `cents` = TUNE + bend + LFO. This is continuous and analogue. All voices move together. No digital steps.
2. Each voice divides `fclk` by an integer N from a ROM table (section 2). 16'/8'/4' selects a different N.
3. Each voice: linear saw, reset on one 8253 edge. Pulse = saw against a PWM voltage. Sub = flip-flop on the opposite 8253 edge.
4. Mix levels at maximum, peak to peak: saw : pulse : sub = 1.06 : 1 : 0.95 (measured).
5. One LFO, one LFO-delay, one noise source for all voices. LFO never resets. Pitch LFO is a rounded triangle (tanh). PWM LFO is a pure triangle and is **not** delayed.
6. Panel pots are 8 bit, refreshed every ~7 ms. Most have an RC of 7 to 15 ms after the S/H. Voice CVs have no smoothing.

## 1. Master oscillator

Crops: `dco-master-osc.png`, `dco-bender-sum.png`, `dco-juno6-master-osc.png`.

| Item | Value | Source |
|---|---|---|
| Type | LC, varicap D18 (KV1226), L1 37 uH, TR59-61 amplifier, TR62/D19 AGC, TR63 buffer to both 8253s | [SCHEMATIC p.9] |
| Centre | 1902810 Hz (gives A4 = 442 Hz with N = 4305) | [SCHEMATIC p.14] |
| Total swing | +/-1050 cents, "1 MHz to 3.5 MHz" | [SCHEMATIC p.14], [J6 p.4] |
| Sources | BENDER +/-700 c, LFO +/-300 c, TUNE +/-50 c | [SCHEMATIC p.14] |
| Tank C at centre | about 189 pF | [CALC] 1/((2*pi*f)^2 * L) |
| Varicap bias TP2 | +7.70 V on the 60; +7.2 V on the 6 | [SCHEMATIC p.9, p.22]; [J6 p.9] |
| CV smoothing | R398 10K * C117 0.01 uF = 0.1 ms; then (R399 100K + 10K) * 0.01 uF = 1.1 ms, fc about 145 Hz | [CALC] |

Note: +/-1050 cents from 1.9 MHz is 1.04 to 3.49 MHz [CALC], so the manual's numbers agree.

**Pitch law.** The circuit aims at pitch linear in cents against CV, not linear in Hz. The calibration is symmetrical in cents: +7 and -7 semitones both hit 442 Hz [SCHEMATIC p.22]. The varicap supplies the approximately exponential law. D16 with R397 22K / R396 680K is a one-break linearizer: above about +0.1 V of CV (the pitch-down side) the slope drops to 21.3/31.3 = 0.68 [SCHEMATIC p.9] [CALC]. The Juno-6 change table says these parts "balance Bender control voltage" [J6 p.8].

**The residual error is audible and worth a model** [MEASURED DCO/, LFO/PitchModulation, LFO/Rate]:

| Source, slider | Up (cents) | Down (cents) | Down/up |
|---|---|---|---|
| Bender, DCO sens 10 | +758 | -749 | 0.99 |
| Bender, DCO sens 5 | +152 | -124 | 0.82 |
| LFO, DCO slider 10 | +245 to +252 | -192 to -198 | 0.79 |
| LFO, DCO slider 5 | +106 | -84 | 0.79 |

- This unit is at +250/-196 for the LFO, not the +/-300 of the specification. Trimmers VR2 (gain) and VR3 (offset) set this. Some of the asymmetry can be a VR3 offset, not the varicap. The bender has the same asymmetry at sens 5, so the varicap/D16 law explains most of it. [INFERRED, medium]
- Suggested law: compute `u` = ideal cents. For u >= 0 use u. For u < 0 use `u * (0.79 + 0.20*smoothstep(250, 750, |u|))`. Fits the table to within about 3 % for full and half settings. [INFERRED, medium]

**Summing node** [SCHEMATIC p.13]: LFO R5 47K, bend R6 22K, TUNE R7 47K, into R4 1K to a virtual ground with R2 20K feedback. The same node drives the saw-level antilog (R385 12K, section 3). Depth pots: DCO bend VR4 10K(A) audio taper (measured 17 to 20 % at mid travel), VCF bend VR5 50K(B) linear. The bender has no dead zone in the circuit; it has a centre tap to ground.

**Drift** [MEASURED]: A4 = 439.75 to 439.52 Hz over a recording session (0.9 c), clock about 1.8931 MHz. Within one take it moves less than about 100 to 180 ppm (0.3 c). All voices drift together. There is no detune between voices.

## 2. 8253 divider and note table

Crop: `dco-8253.png`. IC55 = voices 1-3, IC54 = voices 4-6. All CLK pins share the master clock. GATE pins are at +5 V. Mode 3 (square wave). [SCHEMATIC p.9, p.21]

`f = fclk / N`. Integer values N were recovered from the recordings. Fits of several simultaneous notes to one common clock gave integers with rms error 0.000 to 0.037 counts. [MEASURED DCO/*, Controllers/VoiceAllocation/Multinote 3, 4, 5]

- **Finding: the ROM table is not plain `round(4305*2^(-n/12))`.** The bass is up to 2.7 cents flat. At N near 30000 a rounding error would be 0.03 c, so this is a property of the table.
- 16'/8'/4' selects another table entry. It does not use an analogue or clock division. The same sounding pitch reached by two range settings gave the same N (A3 = 8613 from two ranges, A5 = 2152 from two ranges). [MEASURED]
- Key transpose also only changes the key number. [INFERRED]
- The 106 has a crystal clock, a prescaler and a different table. Do not use it.

Column S: M = measured, I = interpolated stretch (error probably less than +/-0.5 c), E = extrapolated. Sounding pitch, so keyboard C2-C7 at 8' is rows C2-C7; at 16' subtract 12; at 4' add 12. Hz is at the calibrated clock. "Step" = cents per count.

| Note | MIDI | Hz | N | S | Cents error vs 442 ET | Step (c) |
|---|---|---|---|---|---|---|
| C1 | 24 | 32.80 | 58007 | E | -2.57 | 0.03 |
| C#1 | 25 | 34.75 | 54751 | E | -2.56 | 0.03 |
| D1 | 26 | 36.82 | 51678 | E | -2.56 | 0.03 |
| D#1 | 27 | 39.01 | 48778 | E | -2.57 | 0.04 |
| E1 | 28 | 41.33 | 46040 | E | -2.56 | 0.04 |
| F1 | 29 | 43.79 | 43456 | E | -2.56 | 0.04 |
| F#1 | 30 | 46.39 | 41017 | E | -2.56 | 0.04 |
| G1 | 31 | 49.15 | 38715 | E | -2.57 | 0.04 |
| G#1 | 32 | 52.07 | 36542 | E | -2.56 | 0.05 |
| A1 | 33 | 55.17 | 34491 | M | -2.56 | 0.05 |
| A#1 | 34 | 58.45 | 32556 | I | -2.61 | 0.05 |
| B1 | 35 | 61.92 | 30730 | I | -2.68 | 0.06 |
| C2 | 36 | 65.60 | 29006 | M | -2.72 | 0.06 |
| C#2 | 37 | 69.51 | 27375 | I | -2.53 | 0.06 |
| D2 | 38 | 73.65 | 25836 | M | -2.36 | 0.07 |
| D#2 | 39 | 78.03 | 24385 | I | -2.29 | 0.07 |
| E2 | 40 | 82.67 | 23016 | M | -2.26 | 0.08 |
| F2 | 41 | 87.60 | 21721 | M | -2.01 | 0.08 |
| F#2 | 42 | 92.82 | 20501 | I | -1.93 | 0.08 |
| G2 | 43 | 98.34 | 19349 | M | -1.81 | 0.09 |
| G#2 | 44 | 104.20 | 18261 | I | -1.62 | 0.09 |
| A2 | 45 | 110.40 | 17235 | M | -1.51 | 0.10 |
| A#2 | 46 | 116.97 | 16267 | I | -1.44 | 0.11 |
| B2 | 47 | 123.94 | 15353 | I | -1.32 | 0.11 |
| C3 | 48 | 131.31 | 14491 | I | -1.29 | 0.12 |
| C#3 | 49 | 139.12 | 13677 | I | -1.20 | 0.13 |
| D3 | 50 | 147.40 | 12909 | I | -1.15 | 0.13 |
| D#3 | 51 | 156.17 | 12184 | I | -1.08 | 0.14 |
| E3 | 52 | 165.48 | 11499 | I | -0.91 | 0.15 |
| F3 | 53 | 175.31 | 10854 | I | -0.97 | 0.16 |
| F#3 | 54 | 185.75 | 10244 | I | -0.83 | 0.17 |
| G3 | 55 | 196.79 | 9669 | I | -0.82 | 0.18 |
| G#3 | 56 | 208.50 | 9126 | I | -0.76 | 0.19 |
| A3 | 57 | 220.92 | 8613 | M | -0.60 | 0.20 |
| A#3 | 58 | 234.05 | 8130 | I | -0.69 | 0.21 |
| B3 | 59 | 247.96 | 7674 | I | -0.76 | 0.23 |
| C4 | 60 | 262.67 | 7244 | M | -0.93 | 0.24 |
| C#4 | 61 | 278.31 | 6837 | I | -0.82 | 0.25 |
| D4 | 62 | 294.87 | 6453 | I | -0.75 | 0.27 |
| D#4 | 63 | 312.45 | 6090 | I | -0.51 | 0.28 |
| E4 | 64 | 331.04 | 5748 | I | -0.46 | 0.30 |
| F4 | 65 | 350.75 | 5425 | I | -0.33 | 0.32 |
| F#4 | 66 | 371.64 | 5120 | I | -0.16 | 0.34 |
| G4 | 67 | 393.71 | 4833 | I | -0.29 | 0.36 |
| G#4 | 68 | 417.19 | 4561 | I | -0.00 | 0.38 |
| A4 | 69 | 442.00 | 4305 | M | +0.00 | 0.40 |
| A#4 | 70 | 468.21 | 4064 | I | -0.26 | 0.43 |
| B4 | 71 | 495.91 | 3837 | M | -0.76 | 0.45 |
| C5 | 72 | 525.49 | 3621 | M | -0.45 | 0.48 |
| C#5 | 73 | 556.87 | 3417 | I | -0.06 | 0.51 |
| D5 | 74 | 590.02 | 3225 | M | +0.06 | 0.54 |
| D#5 | 75 | 625.10 | 3044 | I | +0.05 | 0.57 |
| E5 | 76 | 662.31 | 2873 | M | +0.15 | 0.60 |
| F5 | 77 | 701.63 | 2712 | M | -0.01 | 0.64 |
| F#5 | 78 | 743.29 | 2560 | I | -0.16 | 0.68 |
| G5 | 79 | 787.59 | 2416 | I | +0.07 | 0.72 |
| G#5 | 80 | 834.57 | 2280 | I | +0.38 | 0.76 |
| A5 | 81 | 884.21 | 2152 | M | +0.40 | 0.80 |
| A#5 | 82 | 936.88 | 2031 | I | +0.59 | 0.85 |
| B5 | 83 | 992.60 | 1917 | I | +0.60 | 0.90 |
| C6 | 84 | 1051.28 | 1810 | I | +0.03 | 0.96 |
| C#6 | 85 | 1114.06 | 1708 | I | +0.45 | 1.01 |
| D6 | 86 | 1180.40 | 1612 | I | +0.59 | 1.07 |
| D#6 | 87 | 1250.20 | 1522 | I | +0.05 | 1.14 |
| E6 | 88 | 1325.08 | 1436 | I | +0.75 | 1.21 |
| F6 | 89 | 1403.25 | 1356 | I | -0.01 | 1.28 |
| F#6 | 90 | 1486.57 | 1280 | I | -0.16 | 1.35 |
| G6 | 91 | 1575.17 | 1208 | I | +0.07 | 1.43 |
| G#6 | 92 | 1669.13 | 1140 | I | +0.38 | 1.52 |
| A6 | 93 | 1768.41 | 1076 | M | +0.40 | 1.61 |
| A#6 | 94 | 1872.84 | 1016 | I | -0.26 | 1.70 |
| B6 | 95 | 1984.16 | 959 | I | -0.31 | 1.81 |
| C7 | 96 | 2102.55 | 905 | I | +0.03 | 1.91 |
| C#7 | 97 | 2228.11 | 854 | I | +0.45 | 2.03 |
| D7 | 98 | 2360.81 | 806 | I | +0.59 | 2.15 |
| D#7 | 99 | 2500.41 | 761 | I | +0.05 | 2.27 |
| E7 | 100 | 2650.15 | 718 | I | +0.75 | 2.41 |
| F7 | 101 | 2806.50 | 678 | I | -0.01 | 2.55 |
| F#7 | 102 | 2973.14 | 640 | I | -0.16 | 2.71 |
| G7 | 103 | 3150.35 | 604 | I | +0.07 | 2.87 |
| G#7 | 104 | 3338.26 | 570 | I | +0.38 | 3.04 |
| A7 | 105 | 3536.82 | 538 | M | +0.40 | 3.22 |
| A#7 | 106 | 3745.69 | 508 | E | -0.26 | 3.41 |
| B7 | 107 | 3972.46 | 479 | E | +1.50 | 3.61 |
| C8 | 108 | 4209.76 | 452 | E | +1.94 | 3.83 |

Interpolation for I and E rows: `N = round(4305 * 2^(-(100*n + s)/1200))`, n = semitones from A4, s = linear interpolation of the measured error between M rows. [CALC]

**Waveform of the counter.** Period is N clocks: high for N/2 (or (N+1)/2 for odd N), low for the rest. [DATASHEET Intel 8254, mode 3, https://www.andrew.cmu.edu/course/14-712-s20/pintos/specs/8254.pdf; the 8253 itself was not checked, medium]

### Phase at note change

Datasheet rule: a new count without a control word loads at the end of the current half cycle and keeps phase. A control word resets the counter and OUT goes high. [DATASHEET 8254]

| Event | What the recording shows | Source |
|---|---|---|
| Unison test mode, new note | All counters **restart**. Edge offsets between voices change from 0, .109, .287, .396, .502, .611 ms to 0, .174, .282, .391, .501, .660 ms | [MEASURED Unison/MultipleNote-Step2] |
| Unison test mode, same note again | Counters restart too. One half cycle is stretched by 2.95 ms | [MEASURED Unison/MultipleNote-Step1] |
| Normal mode, same note again | **No** restart. Phase continues to within 0.002 cycle. The same voice is used | [MEASURED Multinote 1] |
| Normal mode, voice takes a different note | Not isolated. Assume restart | [INFERRED, medium] |

Consequences:
- On restart: OUT = high at the write time, then first saw reset after N/2 clocks. The saw is not reset at the write itself, unless OUT was low (then the edge is rising and only the sub toggles). [DATASHEET] + [SCHEMATIC p.9]
- **Voice writes are about 109 us apart.** One or two of the five gaps are 157 to 180 us instead. Total spread 0.59 to 0.69 ms. This sets the fixed comb-like phase spread of unison. [MEASURED Unison/*]
- Voices with the same N stay phase locked (no beating). Voices with different N have a phase that depends on the time of the key press relative to the clock. Use a random or time-derived phase, and then keep it.
- Nothing synchronises the phase of the sub flip-flop. Its polarity at note-on is the previous state.

## 3. Saw core

Crop: `dco-waveform-mixer.png`, `dco-antilog-kcv-demux.png`. **All discrete. The Juno-60 and Juno-6 have no MC5534A** (that is the 106). [SCHEMATIC p.9], [J6 p.4, p.9]

| Part | Value | Function |
|---|---|---|
| C12 | 0.1 uF + 1/2 4558 | S/H of charge voltage, per voice |
| R36 | 200K metal film | Charge resistor |
| C7 | 0.001 uF (1 nF) | Integrator capacitor, 1/2 TL082 |
| TR5, R35 | PNP, 2.2K | Reset switch across C7 |
| C6, R34, R33 | 270 pF, 10K, 1K | Differentiator and base resistor |
| Output | 0 V down to -12 V | Falling ramp |

- Reset occurs on the **falling** edge of 8253 OUT. [SCHEMATIC p.9], [J6 p.4 text]
- Reset is exponential, tau = R35*C7 = 2.2 us; done in about 5 to 7 us. At 4.2 kHz that is 2 to 3 % of the period. At A4 it is 0.3 %. [CALC]
- Slope = Vcv / (R36*C7) = Vcv / 200 us. For 12 V: `Vcv = 2.4e-3 * f` (0.079 V at 33 Hz, 1.06 V at 442 Hz, 10.1 V at 4.2 kHz). [CALC]
- Linearity: harmonics follow 1/k within 0.5 to 1 %. No visible curvature from the core. Curvature in recordings comes from later high-pass stages. [MEASURED DCO/*]
- Amplitude: relative 0.353 at 55 and 110 Hz, 0.364 at 220 to 880 Hz (+/-1.5 %). Calibration limit is 12 V +/-1 Vpp on all keys. [MEASURED], [SCHEMATIC p.22]

**Charge law.** 7-bit R-2R DAC (75K/150K, driven by 4049 at +5.0 V): 39 mV per semitone, marked 0.48 V/oct. Then the antilog pair TR56 (2SC1583), giving 1 V/oct equivalent: KCV through R386 10K, clock CV through R385 12K, feedback R387 19K + VR37 5K (WIDTH), R384 68K into posistor R381 1.2K, reference R380 27K, output R378 100K. Then demux IC36. [SCHEMATIC p.9]. The VR37 digit is unclear on the 60 sheet; the Juno-6 sheet reads 5K clearly. [J6 p.9]

- Because the clock CV also feeds the antilog, the slope follows bend and LFO. The compensation is incomplete: 264 c of slope for 300 c of pitch, 618 c for 700 c. The saw amplitude then changes by about -2 % at LFO +300 c, -5 % at bend +700 c, and + the same for downward. [CALC, medium]
- **The calculated sign above is wrong for the recorded unit.** The low part of the pulse is 0.5356 at -749 c, 0.5175 at centre and 0.5047 at +758 c (`Controllers/PitchBend/DCO Bend 10 *`). Without the 11 us comparator lag this is 0.5325 / 0.5127 / 0.4972. With a fixed threshold the ramp amplitude must thus go *down* when the pitch goes down, at 0.078 octave per octave. [MEASURED ratio; the split between ramp and threshold is INFERRED]
- A fixed PWM voltage means pulse width also changes by these small amounts during bend.
- After a note change the new slope arrives at the next KCV slot (under 1 ms, section 7), so the first cycle can have a wrong amplitude. [INFERRED]

## 4. Pulse, sub, noise, mixer

### 4.1 PWM

Crops: `dco-pwm-mode-vca-1.png`, `-2.png`, `dco-pwm-demux-comparator.png`.

Path [SCHEMATIC p.5, p.9]: source selector IC18 -> R115 82K / R117 470 -> BA662 IC19 (gain from slider) -> IC20a (R123 47K) with offset VR6 -> D15 -> demux IC40 -> C13 0.0047 uF per voice -> TL082 comparator against the saw.

| Source | Voltage into IC19 | Note |
|---|---|---|
| MAN | +4.17 V DC | 39K/15K from +15 V |
| LFO | 2.46 V +/-2.40 V triangle | Taken before the delay VCA: pure triangle, no delay, no fade |
| ENV | 0.556 * multiplexed ADSR (peak 7.5 V -> 4.17 V) | Per voice |

Threshold: `Vth = -6 V` (50 %) at slider 0, to `-0.6 V` (95 %) at slider 10. `narrow fraction = |Vth|/12`. Duty = 1 - narrow.

| Slider (MAN) | 0 | 2.5 | 5 | 7.5 | 10 |
|---|---|---|---|---|---|
| Narrow part measured | 0.496 | 0.450 | 0.3065 | 0.174 | 0.0525 |
| Model | 0.50 | 0.43 | 0.306 | 0.178 | 0.05 |

Source: [MEASURED DCO/PWM*]. Model [CALC]: `g = max(0, (5x - 0.59)/(5 - 0.59))`, x = slider 0..1; `Vth = -6 + 5.4*g*s`, s = source voltage / 4.17 V.

- Dead zone at the bottom: slider 0 to about 1.2 of 10 does nothing (Vbe of TR33).
- OTA compression is small: tanh(Vin*470/82470 / 52 mV). 4.17 V gives 0.456 -> 0.427.
- D15 with R394/R393 clamps Vth at about -0.39 V. Maximum duty is about 97 %. The pulse never disappears. [CALC] ENV mode at 10 reached a narrow part of 0.035. [MEASURED Envelope/PWM] This agrees.
- The service notes disagree with themselves: p.14-15 text says -0.5 V = 97 %, p.23 adjustment says 95 %. Both fit the trimmer range. Use 95 % at slider 10 in MAN mode.

### 4.2 Sub

- 4013 divides 8253 OUT by 2. It clocks on the **rising** edge, so it toggles half a period after the saw reset. Crop: `dco-waveform-mixer.png`. [SCHEMATIC p.9], confirmed [MEASURED "Mixdown P+S+Sub=10.wav"]
- TR4 switches the SUB CV line (R30 33K) into D1 + R22 47K. SUB CV = -(68/27)*Vslider = 0 to -12.6 V (`ctl-sub-amp-arp-clock.png`). Level is about linear with a dead zone in the first 4 % of travel (diode D1, model `max(0, 2.52*5x - 0.5)/12.1`).
- Measured: slider 5 = 0.1488, slider 10 = 0.326 (ratio 0.456). Model gives 0.479.

### 4.3 Noise

Crop: `dco-noise.png`. **One generator for all voices** [SCHEMATIC p.5]. TR5 (2SC945 selected) reverse base-emitter noise -> C4 1 uF / R13 4.7K -> BA662 IC25 -> R15 330K parallel C45 100 pF.

- Low-pass: one pole at 4.82 kHz [CALC]. High-pass: 1/(2*pi*4.7K*1u) = 34 Hz, then C5 10 uF/R17 47K = 0.34 Hz [CALC].
- About 5 Vpp at TP23. Level control: BA662 gain from TR6, so linear with the same Vbe dead zone (about 12 %).
- Goes to each voice through R21 39K. Because six voices share it, noise adds coherently (N voices = +20 log N dB), apart from filter differences.

### 4.4 Mixer levels, polarity, phase

Load at mix node: R23 10K parallel (C5 10 uF -> R14 10K + filter input, parallel R5 47K), about 4.64K. Coupling fc about 1.2 Hz. [CALC]

| Source | Drive | Series path | Calculated Vpp | Measured relative pp |
|---|---|---|---|---|
| Saw | 12 V | R37 15K + R24 68K = 83K | 571 mV | 0.364 |
| Pulse | 14.4 V (15 V less diode D2) | R28 39K + R25 56K = 95K | 575 mV | 0.343 |
| Sub at 10 | 12.1 V | R30 33K + R22 47K = 80K | 575 mV | 0.326 |
| Noise at 10 | about 5 Vpp | R21 39K | about 530 mV | not measured |

Use the measured ratios. [MEASURED]. The sources are unipolar negative; C5 removes DC. The diodes cause a load change of about 5 % when pulse or sub conduct, so there is slight intermodulation. Ignore it first. [CALC]

Phase, with phi = 0 at saw reset, polarity at the mix node (the recorded output is inverted):

```
saw(phi)   = -phi * 12 V                      phi in [0,1); steps up to 0 at reset
pulse(phi) = 0           for phi < narrow     narrow = |Vth|/12
           = -15 V line  for phi >= narrow
sub        = toggles between 0 and -level at phi = 0.5
```

- Pulse: the fixed edge is at the saw reset. The moving edge is at the comparator crossing. At 50 % the moving edge coincides with the sub edges.
- Saw and pulse fundamentals add in phase. [MEASURED Mixdown files, `dco-measured-cycles.png`]
- Saw and pulse are hard-switched; no level slider. Switch changes are not de-clicked. [SCHEMATIC p.9]

## 5. LFO

Crops: `ctl-lfo.png`, `ctl-lfo-delay.png`, `ctl-dco-lfo-vca.png`, `ctl-measured-lfo.png`. One analogue LFO. The 106 LFO is software; do not copy it.

Core [SCHEMATIC p.5]: BA662 IC11 -> integrator C34 0.1 uF -> Schmitt trigger. Triangle, 20 Vpp at TP17. Free running. **No reset by any key.**

### 5.1 Rate

| Slider | 0 | 2.5 | 5 | 7.5 | 10 |
|---|---|---|---|---|---|
| Hz measured | below about 0.1, no cycle seen in 2.2 s | 0.845 | 3.42 | 11.64 | 22.0 |

Source: [MEASURED LFO/Rate, LFO/Delay]. Specification: 0.3 to 20 Hz [SCHEMATIC p.1]. Adjustment: 45 ms period at maximum [SCHEMATIC p.24].

- Law: `f = 22*(V - Vbe)/(5 - Vbe)`, exponential when V is near Vbe. V = 0.43 V to 5 V from VR16 50K(A) audio taper with R157 4.7K at the bottom. [CALC]
- For implementation interpolate log(f) between the table points. Use 0.3 Hz at slider 0 to match the specification, or about 0.1 Hz to match this unit. [INFERRED, low]
- Files named "LFO 2.1" give 1.07 Hz (pitch set) and about 0.63 Hz (PWM set). Hand-set positions at the low end are not reliable.

### 5.2 Shape per destination

| Destination | Path | Shape |
|---|---|---|
| PWM | Directly from TP17 | Triangle |
| VCF | IC14 overdriven, then IC21 about linear | `tanh(1.9*tri)/0.956` |
| DCO pitch | IC14, then IC13 | `tanh(0.72*tanh(1.9*tri)/0.956)`, normalise to 1 (0.617) |

tri is -1..1. From input dividers against 2*VT = 52 mV [CALC]. Recordings show a near-sine pitch curve with slightly steeper sides, and a triangular PWM curve. [MEASURED]

### 5.3 Depth

| Destination | Maximum | Slider law |
|---|---|---|
| DCO | 14 Vpp = +/-300 c nominal; +250/-196 c on the measured unit | (5x - Vbe)/(5 - Vbe): slider 5 gives 0.43 of maximum, measured 0.425 |
| VCF | 6 Vpp at the adjustment point [SCHEMATIC p.24]; octave scaling belongs to the filter note | Same OTA law |
| PWM | Duty 50 to 97 % at 10 | Section 4.1 |

### 5.4 Delay

Circuit [SCHEMATIC p.5]: exponential current pair TR16/17 into C35 0.047 uF. The ramp at TP20 goes from -12 V to +7 V in AUTO, and from 0 V to +7 V in MAN. Delay VCA gain is proportional to (V - 0.6 V). So one ramp gives a silent part and then a **linear fade-in**, ratio about 12 : 6.4 = 1.9 : 1.

| Delay slider | 0 | 2.5 | 5 | 7.5 | 10 |
|---|---|---|---|---|---|
| Silent time (s) | 0 | 0.06 | 0.40 | 1.03 | 2.50 |
| Fade time (s) | 0 | 0.05 | 0.21 | 0.55 | 1.32 |

[MEASURED LFO/Delay]: straight-line fit to the pitch-swing envelope. Fit residual 1 % at 7.5 and 10, 3 % at 5. Slider 2.5 has only about +/-0.03 s accuracy.

Conflicts:
- The repository's own notes table gives 0.85 / 0.188 s at slider 5, and 2.786 / 1 s at 10. I believe my reading of the WAVs: the ratio is 1.9 : 1 at 5, 7.5 and 10 and matches the circuit. Their 0.85 s at slider 5 does not fit the recording.
- The specification says 0 to 1.5 s [p.1]. The schematic says 3 s for the complete ramp, 2 s to -1 V [p.5]. The measured unit gives 3.81 s in total.

Triggers:

| Mode | Action |
|---|---|
| AUTO | Rising edge of TOTAL GATE restarts the delay ramp (C35 is discharged through 100 ohm). LFO phase does not change. |
| MAN | Ramp is held at reset until the LFO TRIG button on the bender is pressed. Release removes modulation. No long silent part: fade starts at 0.6 V of the 0 to 7 V ramp. Maximum 3.5 s. |

TOTAL GATE is "ORed 6 gates, issued whenever key(s) has been played after the preceding TOTAL GATE" [J6 p.8]. I read this as: it goes low only when no gate is active, so legato notes do not restart the delay. [INFERRED, medium]

In AUTO with delay 0 the modulation starts within about 5 ms of key-on. [MEASURED]

## 6. Panel scanning (CPU 2, IC14 uPD80C49C-028, Panel B) - Juno-60 only

Crops: `ctl-panelb-dac-adc.png`, `ctl-pot-sh-1..6.png`.

| Item | Value | Source |
|---|---|---|
| ADC | 8 bit successive approximation, 30 us per bit, about 350 us per pot, 16 pots = 5.6 ms | [SCHEMATIC p.16] |
| DAC refresh | All 16 S/H in one burst of about 750 us | [SCHEMATIC p.16] |
| Full loop | 7.2 ms (139 Hz) | [SCHEMATIC p.16] |
| Cross-check | Idle tone at 142 Hz; PWM jitter at 126 to 140 Hz | [MEASURED], supports 7.0 to 7.9 ms |
| Resolution | 5.0 V / 256 = 19.5 mV | [CALC] |
| Edit | A stored value changes only when the pot moves by "a certain amount". Number not given | [SCHEMATIC p.16] |

The Juno-6 has no patch memory: its pots feed the circuits directly, so it has no such steps.

Smoothing after the S/H (C = 0.0047 uF hold, TL062) [SCHEMATIC p.5, p.7]:

| Parameter | RC after S/H | Steps audible? |
|---|---|---|
| VCF FREQ | 3.3K * 4.7 uF = 15.5 ms | Softened |
| VCF ENV, VCF KYBD, VCA LEVEL, SUB, SUSTAIN | 1K * 10 uF = 10 ms | Softened |
| VCF LFO, DCO LFO, NOISE, PWM | 1.5K * 4.7 uF = 7 ms | Partly softened |
| ATTACK, DECAY, RELEASE, RESONANCE, LFO RATE, LFO DELAY | None | Raw 8-bit steps |

All sliders are 50K(B) linear, except LFO RATE 50K(A). HPF and the switches are 14 bits, latched at the end of each loop. Emulation: quantise to 8 bits, hold for 7.2 ms, then one pole with the RC above.

Bender, bender depth, TUNE, VOLUME and ARPEGGIO RATE are not scanned. They are analogue and continuous.

## 7. Key assigner (CPU 1, IC56 uPD8049C-238 or -380, 11 MHz, CPU board)

Crops: `ctl-cpu-pins.png`, `ctl-kcv-dac.png`, `ctl-gate-latch.png`.

Tasks: key scan (8 groups of 8 keys), assignment, arpeggio, 8253 writes, KCV DAC, gates, DCB. [SCHEMATIC p.8, p.14]

**Mux.** P20-22 address these together: gate latch IC50 (4099), KCV demux IC36, PWM demux IC40, VCF CV demux IC47, envelope mux IC32. The timing chart shows 8 slots: CH1-6, total gate, key-transpose LED. [J6 p.8], [SCHEMATIC p.8]

- **Refresh period: about 0.797 ms (1254 Hz), about 100 us per slot.** Evidence: an idle tone at 1254.25 Hz with harmonics in the Multinote recordings, and an independent fit of stepped PWM edges that gave 0.79 ms as one of the two best periods. [MEASURED, INFERRED; confidence medium-low. The second candidate, 0.585 ms, has no idle tone.] No hold longer than 2.3 ms was seen.
- So VCF CV (envelope, LFO, bend, key follow) and PWM CV are **sampled and held per voice at about 1.25 kHz, with no smoothing** (0.0047 uF hold capacitors). This gives faint sidebands and stepped fast attacks. CH1 to CH6 are staggered by about 100 us.
- The VCA envelope does not pass through this mux; it is continuous. [SCHEMATIC p.9; see the envelope note]

**Latency.** The manual gives no scan time. After the 8253 write the amplitude rises within about 5 ms. [MEASURED Unison] Key-to-sound cannot be measured from audio only. Use 1 to 5 ms or zero. [INFERRED, low]

### Voice allocation

| Rule | Source |
|---|---|
| Cyclic: CH1, 2, ... 6, 1. The pointer stays after release, so the first key is not always CH1 | [SCHEMATIC p.14, p.22], [J6 p.15] |
| 7th key while 6 are held steals the first voice | [SCHEMATIC p.14] |
| Five notes, then five others: only one old note continues to ring. This is correct for cyclic | [MEASURED Multinote 5] |
| Same key struck again while its release sounds: same voice, same phase, envelope starts again from the present level | [MEASURED Multinote 1] |

Conflict: the rotary test-mode text says "The above applies to repeated striking on the same key", so the test mode moves to the next voice. The recording of normal mode shows reuse. I believe the recording for normal mode. Two voices with identical N would show two different phases and a step in phase; neither is present.

Not known: whether stealing skips released voices when fewer than six are held. Plain cyclic order is the documented behaviour.

Test modes (hold KEY TRANSPOSE at power-on, select with ARPEGGIO MODE): UP = unison, UP&DOWN = rotary, DOWN = non-rotary (first free channel). [SCHEMATIC p.22]

Firmware -238 has a fault: with transpose L, the lowest C sometimes does not sound. -380 corrects it. [SCHEMATIC p.8]

### Arpeggiator clock

Crop: `ctl-sub-amp-arp-clock.png`. Relaxation oscillator IC26a: C7 0.47 uF, R39 33K + VR15 1M(A), hysteresis R45 100K / R46 47K.

`f = 1 / (1.326 * (33K + Rvr) * 0.47 uF)`, so 48.6 Hz to 1.55 Hz [CALC]. Specification 1.5 to 50 Hz [SCHEMATIC p.1]. This agrees. TR8 holds the oscillator in reset when the arpeggiator is off, so the first step starts at switch-on. External clock jack: one step per pulse, +2.5 V or more.

## 8. Juno-6 against Juno-60

| Item | Juno-6 | Juno-60 |
|---|---|---|
| Master oscillator, 8253, saw, pulse, sub, mixer | Same circuit and text | Same |
| Varicap bias TP2 | 7.2 V | 7.70 V |
| KCV DAC resistors | 49.5K/100K early, 75K/150K from serial 181650 | 75K/150K |
| D16 network | 33K/1M early, 22K/680K later | 22K/680K |
| Panel pots | Analogue, direct | 8 bit, 7.2 ms loop |
| Key CPU | 8049C-238 | 8049C-238 or -380 |

Source: [J6 p.4, p.8, p.9], [SCHEMATIC p.8, p.9].

## 9. Secondary sources

| Source | Use | Check |
|---|---|---|
| Thea Flowers, https://blog.thea.codes/the-design-of-the-juno-dco/ | Confirms PNP reset, falling edge, 0 to -12 V falling saw, 2.2 us RC, variable LC clock with bend and LFO on the 6/60 | Agrees with the schematic |
| Electric Druid, https://electricdruid.net/roland-juno-dcos | **106 only** (8 MHz crystal, range divider, MC5534A, stepped bend). A reader comment confirms 1.902 MHz analogue clock on the 6/60 | Do not use its numbers here. Its "free-running between notes" statement conflicts with the restart measured in unison mode on the 60 |
| Radiomuseum KV1226, https://radiomuseum.org/tubes/tube_kv1226.html | Search abstract: 16 to 620 pF for 1 to 25 V | No C-V curve found |

## 10. Open questions / needs real hardware

1. Exact N for the rows marked I and E. Record every key at 16' and 4' for 5 s, or dump the 8049 ROM (no public dump found).
2. Does a stolen voice in normal mode restart its 8253 counter? Record saw, one held pattern of seven notes.
3. Mux period of the CPU board (0.797 ms or 0.585 ms). Put a scope on P27 of IC56.
4. Key-to-gate latency and scan rate. Needs a scope on a key contact and the gate.
5. Full C-V curve of the KV1226, or pitch against bender voltage at 10 points. The down/up law in section 1 has few points.
6. Pot hysteresis threshold in firmware -028.
7. LFO rate at slider 0 and the taper between 0 and 2.5.
8. Is +250/-196 c normal, or only the VR2/VR3 setting of the recorded unit?
9. TOTAL GATE behaviour with overlapping notes (LFO delay restart on legato).
10. Noise level relative to saw on a recording.
