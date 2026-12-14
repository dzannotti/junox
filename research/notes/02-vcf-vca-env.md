# 02 - Juno-60 VCF, resonance, VCA, envelope and their CVs

Sources and labels
- [SCHEMATIC p.N]: Juno-60 service notes, 10 Apr 1983. [SCHEMATIC J6 p.N]: Juno-6 service notes. The voice circuit is the same; used where the Juno-60 scan is not clear.
- [MEASURED x]: my analysis of `pendragon-andyh/Juno60` recordings (one unit, 44.1 kHz, sliders set by hand). `x` is the file. Slider position error can be 0.5 unit.
- [CALC]: derived here. VT = 25.85 mV, 2VT = 51.7 mV. BA662 mirror ratio M = 0.9.
- [AS3109]: https://electricdruid.net/wp-content/uploads/2025/05/AS3109.pdf (modern IR3109 clone, not the original part)
- [AS662D]: https://alfatriode.lv/eng/sc/AS662D.pdf (BA662-type clone)
- [MW]: modwiggler thread 126397, probe of a real IR3109 [SECONDARY https://web.archive.org/web/20220214125612/https://www.modwiggler.com/forum/viewtopic.php?t=126397]
- `s` = slider position 0...10. Confidence is high unless noted.
- No Juno-106 values are used. The 106 uses the 80017A module and software envelopes.

## 1. Values to implement

| Item | Value | Basis |
|---|---|---|
| Filter | 4 inverting OTA-C stages, tanh in each, stage 1 pole 4.5 % lower | CALC from p.9 |
| Passband gain, X to V4 | 6.8 at res 0 | CALC |
| Gain with resonance | (6.8 + 2.093 k)/(1 + k), -7.0 dB at k = 4 | CALC |
| Self-oscillation onset | k = 4.00, slider about 9.3 | CALC + simulation |
| k at slider 10 | 4.33 (trimmed for 4 Vp-p) | simulation |
| Resonance slider law | k = 0.489 (s - 1.16), 0 below s = 1.16 | CALC |
| Cutoff slider | f_osc(s) = 248 Hz * 2^(1.36 (s - 3)) | CALC, anchored p.24 |
| Cutoff ceiling | about 70 kHz | MW + CALC, medium |
| VCF scale | 0.48 V/oct at IC20 output | SCHEMATIC p.5 + CALC |
| ENV at depth 10, sustain 10 | 10.8 oct, compressive (tanh) | CALC, medium |
| LFO at depth 10 | 6.6 oct p-p (5.9 measured) | SCHEMATIC p.24 text, MEASURED |
| KYBD at 10 | 1.00 oct/oct, pivot C4 | SCHEMATIC p.24, MEASURED |
| VCA law | linear in current, about 0.6 V dead zone | CALC |
| Attack | exponential to 1.8 x peak, then stops at peak | MEASURED |
| Decay, release | exponential to 0 (not below) with a small rate increase at high level | MEASURED |
| Gate mode | attack tau 0.84 ms; release tau 2.6 ms, silent at 5.9 ms | CALC, MEASURED |

## 2. Component values for one voice [SCHEMATIC p.9]

Crops: `schematics/vcf-vca-voice-channel-p9.png`, `vcf-filter-core-p9.png`, `vcf-filter-core-juno6-p9.png`, `vca-ba662-control-p9.png`, `env-ir3r01-p9.png`.

### Mixer, node N

| Source | Path to N |
|---|---|
| Saw (TP3, 12 Vp-p, 0 to -12 V) | R37 15K, node with TR3 mute, R24 68K |
| Pulse | R28 39K, TR2 shunt, D2, R25 56K |
| Sub | TR4, R30 33K pull-up from SUB CV, D1, R22 47K |
| Noise | R21 39K |
| Load | R23 10K to GND |

N goes through C5 10 uF NP to node X.

### VCF: IR3109 and BA662

| Function | Part | Value |
|---|---|---|
| X to IN1 | R14 | 10K (first digit faint on the Juno-60 scan; clear on [SCHEMATIC J6 p.9]) |
| Each input to GND | R6, R9, R18, R15 | 560 |
| Feedback, each stage | R7, R10, R17, R12 | 68K |
| Stage to stage | R8, R11, R16 | 68K |
| Pole caps | C1, C2, C4, C3 | 240 pF J |
| OUT4 to BA662 pin 2 (-) | R3 / R1 | 100K / 1.5K |
| X to BA662 pin 3 (+) | R5 / R2 | 47K / 1.5K |
| BA662 pin 6 | direct to IN1 | current output |
| BA662 bias | VR1 + R4 to TR1 emitter (common base) | 10K + 15K |
| CV to pin 9 | VR3 (WIDTH) + R20 | 5K + 12K |
| Pin 9 to GND | R19 posistor | 560 |
| FREQ trim | VR2 100K (+/-15 V), R13 | 680K |

### VCA: second BA662

| Function | Part | Value |
|---|---|---|
| OUT4 to pin 2 | C8, R38, VR4 (GAIN) | 1 uF NP, 56K, 20K |
| Pins 2, 3 to GND | R40, R39 | 470, 470 |
| Offset trim | R41 from VR5 (+/-15 V) | 4.7M, range +/-1.5 mV |
| Load | R42 | 47K, then buffer, then TP4 |
| Voice sum | R50 27K into IC23, R369 2.7K, C112 47 pF | gain -0.1 per voice. R369 was 3.3K, changed on the sheet |
| Env to bias | R43 + R44 into TR6 emitter (common base) | 10K + 27K |
| Gate to bias | R47 5.6K, C9 0.22 uF, R45 12K | see section 7 |
| Small idle bias | R62 to +5 V | 680K |

The panel VCA LEVEL slider is not in the voice. It drives a uPC1252H2 on the chorus board after the HPF [SCHEMATIC p.11]. It cannot change per-voice saturation.

### Envelope: IR3R01

C11 0.047 uF (pin 10 to GND), R55 27K (pin 11 to 12), R51/52/53 22K to A/D/R, R54 4.7K to S, pin 7 at +7.5 V. Common pin 6: posistor R58 1.2K to GND, R59 560K to -15 V, R60 1M from VR6 ("attack time 3 s").
Pinout: [SCHEMATIC J6 p.6], `env-ir3r01-pinout-juno6-p6.png`.

## 3. Signal level budget [CALC]

| Point | One pulse 50 % | One saw | All sources at maximum |
|---|---|---|---|
| X | 0.57 Vp-p | 0.57 Vp-p | about 1.7 Vp-p |
| Step at first OTA pair (x 0.0526) | 30 mV | 30 mV | 89 mV |
| Step / 2VT | 0.58 | 0.58 | 1.7 |
| V4, filter open | 3.86 Vp-p | 3.9 Vp-p | 11.6 Vp-p |
| VCA input pair (x 0.0068) | +/-13 mV | +/-13 mV | +/-40 mV |
| VCA drive / 2VT, peak | 0.26 | 0.26 | 0.77 |
| VCA peak compression | 2 % | 2 % | 16 % |
| TP4, full envelope | 4 Vp-p (trimmed) | about 4 Vp-p | about 10 Vp-p |

Saturation:
- **Filter OTAs.** At low frequency the feedback makes the differential voltage near zero. They saturate only on edges and at resonance. The result is slew limiting.
- **VCA.** It has no feedback. It is the main static saturator. It is soft with one waveform and clear with all of them.
- V4 limit is about +/-10 V [AS3109]. Normal signals do not reach it. V1 can reach it at k > 5.

Simulation, 110 Hz saw, k = 0, residue compared with the linear filter:

| Input at X | fc 200 Hz | fc 2 kHz |
|---|---|---|
| 0.57 Vp-p | -35 dB | -43 dB |
| 1.7 Vp-p | -17 dB | -25 dB |

High-pass corners: C5 about 1.2 Hz, C8 about 2.4 Hz.

Calibration check: pulse 50 % must give 4 Vp-p at TP4 [SCHEMATIC p.23]. The model needs R38 + VR4 = 68.2K. The trimmer range is 56K to 76K. The level budget agrees with the factory procedure.

## 4. Filter ODE

### IR3109 facts

| Fact | Value | Source |
|---|---|---|
| Stage | one undegenerated pair, current mirror, PMOS buffer | [AS3109], [SCHEMATIC J6 p.6] |
| gm range | 1 uS to 10 mS | [SCHEMATIC J6 p.6] |
| Control law | -19 mV/oct typical (-17.5 to -20.5) | [AS3109] |
| | 20.8 mV/oct | [MW] |
| Frequency at Vc = 0 | 250 Hz with 240 pF, 68K | [AS3109] |
| Tail current at Vc = 0 | 3 uA (gives 312 Hz) | [MW] + CALC |
| Maximum tail current | about 700 uA (gives 73 kHz) | [MW] + CALC |
| Offset | below +/-3 mV | [SCHEMATIC J6 p.6] |

I use 19 mV/oct. The difference has no effect after the VR2 and VR3 trims.

### Equations (V, A, s)

```
C   = 240e-12
Ir  = 0.9 * Ires * tanh((0.030928*Vx - 0.014778*V4) / 0.0517)
e1  = 526.2 * (Vx/10e3 + V1/68e3 + Ir)
e2  = 0.0081016 * (V1 + V2)
e3  = 0.0081016 * (V2 + V3)
e4  = 0.0081016 * (V3 + V4)
dVn/dt = -(Ib/C) * tanh(en / 0.0517)      n = 1..4
Ib  = fp * 2*pi*C*0.0517 / 0.0081016      fp = small-signal pole, stages 2-4
k   = 1004.9 * 0.9 * Ires / 0.0517
Ires = max(0, 0.5*s - 0.58) / 17.87e3
```

Normalised form for DSP: use un = en/0.0517 and g = 2*pi*fp. Stage 1 pole is 0.955 fp.

BA662 facts: gm 8500 uS and peak output 450 uA at 500 uA bias give M = 0.9 [AS662D]. Five separate results agree with 0.9: VCA level, ENV to 30 kHz, KYBD unity, resonance onset, and gate level. Confidence: medium-high.

### Resonance

- `gain_DC = (6.8 + 2.093 k) / (1 + k)`. The BA662 also gets the input signal. This gives partial bass compensation.

| k | With this circuit | Without compensation |
|---|---|---|
| 1 | -3.7 dB | -6.0 dB |
| 2 | -5.4 dB | -9.5 dB |
| 3 | -6.4 dB | -12.0 dB |
| 4 | -7.0 dB | -14.0 dB |

- The compensation comes from the circuit. [SECONDARY https://electricdruid.net/?p=97905] describes the same input boost. **The recordings confirm it** [MEASURED, `resonance_fit.py`]. See "Joint resonance fit" below. An earlier fit that gave each file its own cutoff could not separate the two cases.
- The input path adds no resonance current when Vx*2.093 = V4. The BA662 also clips the input boost. Keep both signals in one tanh.

### Joint resonance fit

The path raises harmonics far above the cutoff by (1 + 0.308 k). Without the path they stay constant. One model of this circuit was fitted to the `LPF2.5 Res=*` files together, with one cutoff for all files. Error over harmonics 1-7:

| Test | No input path | Schematic path | Path strength fitted (schematic = 1) |
|---|---|---|---|
| Res 0, 2.5, 5 | 1.30 dB | **0.24 dB** | 1.11 +-0.06 |
| Res 0 to 7.5 | 2.16 dB | **0.56 dB** | 0.91 +-0.05 |
| Res 0 to 10 | 3.44 dB | **0.94 dB** | 1.05 +-0.08 |
| Res 0 to 5, cutoff free in each file | 0.72 dB | **0.21 dB** | - |
| Res 7.5 blind (only k fitted) | 3.87 dB | **1.07 dB** | - |

- The +- values are fit errors only. Model errors are larger: use 1.0 +-0.1.
- Fitted k at slider 0 / 2.5 / 5 / 7.5: 0 (fixed) / 0.4 / 1.8 / 3.2. The slider law above gives 0 / 0.66 / 1.88 / 3.10. It agrees within the slider error.
- Slider 10: k is between 3.7 and 4.4. These files cannot show if this unit oscillates without an input.
- Harmonic 2 stays 2 to 3 dB wrong at Res 7.5 and 10. OTA offsets up to 3 mV at the resonance amplifier do not correct it. Cause unknown.
- Limits: one unit, one voice, one note, one cutoff (65 Hz). The bass loss itself is calculated from the confirmed path, not heard directly.

### Simulation results

Script: `research/notes/vcf_model.py` (RK4, 192 kHz, pole at 248 Hz, no input, slider 10).

| VR1 | k | V4 Vp-p | TP4 Vp-p | f_osc | THD at V4 |
|---|---|---|---|---|---|
| 0 | 5.15 | 7.14 | 7.04 | 198 Hz | 1.1 % |
| 2K | 4.55 | 4.99 | 5.10 | 218 Hz | 0.6 % |
| 3K | 4.30 | 3.69 | 3.83 | 229 Hz | 0.35 % |
| 4K | 4.07 | 0.62 | 0.65 | 246 Hz | 0 |
| 5K | 3.87 | 0 | 0 | none | - |

- Linear theory gives onset at k = 4.002 and 0.989 fp. The simulation agrees.
- The factory target, a 4 Vp-p sine [SCHEMATIC p.24], needs VR1 = 2.9K. This is in the 0 to 10K range.
- **The oscillation frequency falls when amplitude rises.** At 4 Vp-p it is about 0.92 fp. The factory tunes the sine to 248 Hz, so the small-signal pole is then about **270 Hz**. Use `fp(s) = 270 * 2^(1.36 (s - 3))`. This shift is a model prediction. No recording here tests it.

Comparison with real audio, 55 Hz saw, LPF about 2. Harmonics 1 to 5 in dB relative to the open filter. Pole frequency and slider position were **fitted separately for each file**, so this is a check of shape, not a blind test:

| File | Measured | Model | Fit | rms |
|---|---|---|---|---|
| Res=2.5 | -7.5 -23.1 -34.9 -43.5 -50.9 | -7.5 -22.8 -34.6 -43.4 -50.7 | 65 Hz, s 1.95 | 0.2 dB |
| Res=5 | 0.1 -21.5 -35.9 -42.3 -49.4 | -0.2 -21.1 -36.0 -42.1 -49.5 | 65 Hz, s 4.75 | 0.3 dB |
| Res=7.5 | 6.3 -28.1 -26.4 -43.8 -53.5 | 6.0 -27.2 -25.5 -43.2 -53.5 | 65 Hz, s 7.75 | 0.6 dB |
| Res=10 | 8.0 -25.6 -18.8 -40.5 -44.5 | 7.4 -30.6 -19.3 -44.0 -45.5 | 64 Hz, s 10 | 2.8 dB |

At Res=10 the oscillation locks to the saw. The model is 5 dB low on harmonic 2. Even harmonics point to OTA offsets, which the ODE does not have [INFERRED]. Not tested.

## 5. VCF control voltage

### Path

Panel CVs go to the summing amp IC20 on Panel A, to the CPU-board demultiplexer IC47, to a hold cap and a TL082 per voice, then to VR3 + R20 and pin 9. Crop: `vcf-cv-mix-p5.png`, `vcf-cv-demux-env-mux-p9.png`.

IC20 is inverting, Rf = R122 33K. More negative means higher cutoff. Output range is marked +3 V to -11 V [SCHEMATIC p.5].

**Scale conflict.** p.5 says 0.48 V/oct. p.9 says 0.3 V/oct at TP-VCFCVIN. I believe 0.48. With 19 mV/oct at pin 9, 0.3 V/oct needs 8.3K in series, and the circuit can only give 12K to 17K. 0.48 needs 13.6K.

### Sum, in octaves

`oct = cutoff + ENV + LFO + KYBD + BEND + PEDAL`, then `fp = 270 Hz * 2^oct`, limited to about 70 kHz.

Depth law for ENV, LFO and KYBD (common-base transistor): `d(s) = max(0, 0.5 s - 0.58) / 4.42`.

| Input | Summing parts [SCHEMATIC p.5] | Contribution |
|---|---|---|
| Cutoff | R20 3.3K + R125 22K | 1.36 (s - 3). Full travel 13.6 oct |
| 248 Hz trim | R120 120K + VR5 50K to -15 V | offset only |
| ENV + | BA662, 75K / 470, bias R135 12K + VR12 10K | 10.8 d tanh(0.1205 Venv) / 0.709 |
| ENV - | 18K + 18K / 470 on the other input | same size, sign reversed, about 4 % larger |
| LFO | BA662, 270K / 470, bias R124 15K + VR8 10K | +/-3.3 d at 16 Vp-p. tanh effect is small |
| KYBD | BA662, 120K / 470, bias R136 7.5K + VR10 5K | d * (note - C4) / 12 |
| Bender | R127 150K | 0.22 V/V = 0.46 oct per volt |
| Pedal | R126 68K, 0 to 5 V, 3 V with no plug | 1.01 oct per volt. The 3 V rest value is inside the 248 Hz trim |

Notes
- Venv is 0 to 7.35 V. Sustain 5 (3.68 V) gives 0.59 of full depth, not 0.5, because of the tanh.
- ENV polarity is a 4066 switch (IC22b). It does not invert the CV. It selects a stronger opposite input.
- Bender drive: buffer gain 1 + 120K/39K = 4.08, then the VCF slider VR5 50KB [SCHEMATIC p.13]. I infer about +/-10 V at full bend from the measured -4.5 oct. Confidence: medium.

**LFO conflict.** p.24 asks for 6 Vp-p at TP-VCF CV IN. It also says the frequency moves between 40-50 Hz and 4-5 kHz. 6 Vp-p is 12.5 oct; the frequency text is 6.6 oct (3.2 Vp-p). The circuit can give only 2.6 to 4.35 Vp-p. I believe the frequency text. Recording: 5.9 oct p-p, and short-time analysis lowers the peaks.

### Check against recordings

| Control | Setting | Measured | Formula |
|---|---|---|---|
| Cutoff | 0 / 5 / 7.5 | 12 / 1320 / 18500 Hz | 16 / 1780 / 18800 Hz |
| Cutoff | "2.5" | 64 Hz | 169 Hz. Slider was probably near 2 (105 Hz) or lower |
| KYBD | 2.5 / 5 / 7.5 / 10 | 29 / 47 / 78 / 100 % | 15 / 43 / 72 / 100 % |
| LFO p-p | 2.5 / 5 / 7.5 / 10 | 0.69 / 2.46 / 4.53 / 5.9 oct | 1.0 / 2.9 / 4.7 / 6.6 oct |
| ENV, sustain 5 | 5 / 10 | 2.1 / 6 oct | 2.8 / 6.4 oct |
| Factory ENV | depth 10, S 10, FREQ 0 | 30 kHz [SCHEMATIC p.24] | 28 kHz (trim sets this) |

The low-depth points disagree in different directions (KYBD above, LFO and ENV below). Slider position is the likely cause [INFERRED]. The "2.5" cutoff error is 1.4 oct. This is larger than my 0.5 unit estimate, so treat the low cutoff range as not confirmed.

### Quantising and smoothing

| CV | Process |
|---|---|
| Pots | 8-bit, 5.0 V reference. Panel CPU loop 7.2 ms, 16 outputs in about 750 us [SCHEMATIC p.5-7] |
| Cutoff | 0.053 oct per step, RC about 15 ms |
| LFO depth | RC about 7 ms |
| ENV and KYBD depth, sustain | RC about 10 ms |
| RES, A, D, R | **no RC. Steps are 7.2 ms apart** |
| Per-voice VCF CV | 0.0047 uF hold, charge time below 1 us. It is a staircase |
| Keyboard CV | 7-bit DAC, 5/128 V per semitone (0.469 V/oct) |

The envelope is analogue, but the VCF receives it through the 6-way multiplexer (IC32, IC47). The VCA receives it directly. The frame rate is **not known**. PWM edges share this kind of multiplexing. Their timing has only a weak component near 2.3 ms, which is not a reliable result.

## 6. VCA

Bias current from the envelope voltage, solved for V = Venv:
```
Venv = VBE(I) + 37e3 * (I - (5 - VBE)/680e3)       VBE = VT*ln(I/1e-14)
Vtp4 = 47e3 * 0.9 * I * tanh(0.0068 * V4 / 0.0517)      V4 after C8, sign ignored
```
Full envelope: I = 189 uA.

| Venv (V) | 7.35 | 4 | 2 | 1 | 0.5 | 0.3 | 0.2 | 0.1 |
|---|---|---|---|---|---|---|---|---|
| Gain (dB) | 0 | -5.6 | -12.4 | -20.1 | -30 | -41.7 | -58 | -87 |

- The law is **linear** (current control). It is not a dB-linear VCA. The last 0.6 V closes it faster than an exponential. This makes the end of a release short and clean.
- VCA LEVEL: not in this block (section 2).
- Offset thump: 1 mV of input offset gives 155 mV at TP4 at full envelope (4 Vp-p is full signal). The factory trims VR5 for minimum gate pulse. Residual offset after trim is not known. Use a small per-voice value, for example 0.1 to 0.3 mV [INFERRED]. The thump follows the envelope and then passes the HPF.
- Leakage with the envelope at 0: the bias is zero, so the VCA is off. Control leakage is -100 dBm typical [AS662D]. Residual noise comes from later stages [INFERRED].

## 7. Gate mode

Select: VCA ENV line at 7.5 V = gate, 15 V = envelope [SCHEMATIC p.5, p.9, p.16]. TR8 shunts the envelope. TR7 charges C9.

| | Computed | Measured |
|---|---|---|
| Attack | tau = (5.6K ll 12K) * 0.22 uF = 0.84 ms | README: 3 ms total |
| Release tau | 12K * 0.22 uF = 2.64 ms | 2.52 to 2.72 ms (4 files) |
| Time to silence | 4.1 ms | 5.9 to 6.2 ms. README: 6 ms |
| Level | 194 uA, equal to envelope at sustain 10 | not checked |

Use: `g = max(0, 1.11 * exp(-t / 2.6 ms) - 0.11)`. The computed drain constant is 0.27, not 0.11. I believe the recording. The cause of the difference is not known.

## 8. Envelope (IR3R01)

No IR3R01 data sheet was found. The external parts match a CEM3310-type circuit: one cap, Rx = 27K, exponential rate control. CEM3310 law: tau = Rx Cx exp(-Vc/VT) [SECONDARY https://git.redump.net/mame/plain/src/devices/sound/cem3310.cpp].

### Time law

Slider CV. A, D and R pots have 18K from wiper to +5 V. A also has 1.8K at the bottom [SCHEMATIC p.7], `env-adsr-sliders-p7.png`:
```
x  = s/10
Rt = (1-x)*50K ll 18K
Rb = x*50K            (attack: + 1.8K)
Vc = 5 * Rb / (Rb + Rt)
tau = tau10 * exp(-2.0 * (5 - Vc))
```
The slope 2.0 per volt comes from 1.2K/23.2K divided by VT [CALC]. The recordings give 1.94 (attack) and 2.09 (decay, release).

| s | Vc attack | tau attack | Attack time | Vc D/R | tau D/R |
|---|---|---|---|---|---|
| 0 | 0.60 V | 0.6 ms | 0.5 ms | 0 V | 0.2 ms |
| 2.5 | 2.70 | 39 ms | 32 ms | 2.53 | 38 ms |
| 5 | 3.60 | 233 ms | 192 ms | 3.53 | 277 ms |
| 7.5 | 4.21 | 795 ms | 656 ms | 4.18 | 1.02 s |
| 10 | 5.00 | 3.86 s | 3.19 s | 5.00 | 5.3 s |

| Measured | 0 | 2.5 | 5 | 7.5 | 10 |
|---|---|---|---|---|---|
| Attack, 1 % to 98.5 % | 2.3 ms (limit of method) | 31.8 ms | 200 ms | 614 ms | 3.12 s |
| tau decay | - | 29 ms | 304 ms | 1.36 s | 5.3 s |
| tau release | - | 30 ms | 305 ms | 1.00 s | 5.3 s |

### Curves

```
attack:   dv/dt = (1.8 - v) / tauA          until v = 1, then decay
decay:    dv/dt = -(v - S) / tauD           simple form
release:  dv/dt = -v / tauR                 simple form
better:   dv/dt = -(v / T) * (1 + 0.57 v)   T = 1.4 * tau, v = V/7.4
Venv = 7.4 * v, then the VCA law of section 6
```
- Attack curvature: the asymptote is 1.77 to 1.83 x peak (rms error below 0.2 %). Attack time is tau * ln(1.8/0.8) = 0.81 tau.
- The "better" form fits decay to zero and release with rms 0.001; the simple form gives 0.005. It is a fit, not a circuit derivation. For decay to a sustain above zero I did not test it.
- The README gives an asymptote of 1.58 and a decay of exp(-3.5x) minus a constant. I believe 1.8, because it fits the raw files. The README constant is the effect of the VCA dead zone.

### Agreement with the specification

| Spec | Model |
|---|---|
| A 1 ms to 3 s | 0.5 ms to 3.2 s. VR6 sets 3 s |
| D/R 2 ms to 12 s | 12 s is about the time to -20 dB (measured 11.3 s). Time to silence is 19.6 s (README 19.8 s) |

### Gate behaviour

- **Release during attack:** release starts at once from the present level. [MEASURED `Envelope/Release/Juno 60 Sus5Re10Attk10.wav`]: the rise stops at about 0.28 of full level, then falls with a tau near 4.8 s.
- **Retrigger:** attack starts from the present capacitor voltage, with no reset to zero [INFERRED from the one-capacitor circuit; medium]. The upstream README links a Retrigger page, but it is not in the repository.
- Gate is separate for each voice. C10 0.0033 uF makes the trigger pulse. Pin 15 stays at about 10 V.
- The ADSR sliders are common to all voices and act at once, also during a stage.
- Voice spread: the timing capacitor is one part per voice. Tolerance was not read. +/-5 % is a reasonable start [INFERRED].

## 9. DSP notes

- Minimum 2x oversampling; 4x for high resonance [INFERRED]. The tail current gives poles up to 70 kHz. Limit fp to a stable value below the oversampled Nyquist.
- Keep five tanh functions (4 stages, resonance) and one in the VCA. Do not add an extra drive stage; the levels in section 3 already give the saturation.
- Run the envelope at audio rate for the VCA. For the VCF, sample and hold it at the multiplexer rate when that rate is known.

## 10. Open questions / needs real hardware

1. Multiplexer frame rate for the VCF CV. Probe IC32 address lines.
2. Frequency shift of the resonance sine with amplitude (predicted -8 %).
3. Resonance at cutoffs in the audio band: k against frequency, and a direct check of the bass loss. The input path itself is confirmed (section 4).
4. Retrigger from a level above zero.
5. Cutoff below slider 3. The one recording there is 1.4 oct from the formula.
6. Depth law below slider 3 for KYBD, LFO and ENV.
7. Bender voltage at the VCF slider.
8. VCA offset after trim, and voice-to-voice spread.
9. IR3R01 internals: exact peak voltage, and the cause of the faster decay at high level.
10. Cause of the gate-mode release being 2 ms longer than computed.
11. Original IR3109 and BA662 data. The values here come from clones and one probe report.
