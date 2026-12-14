# 03. HPF, patch VCA, BBD chorus, output stage, noise floor

Scope: everything after the six-voice sum (CPU board SIG OUT, pin 32). Numbers come from `chorus_model.py` in this directory. Run it with the path of the `pendragon-andyh_Juno60` repo to repeat the comparison with the recordings.

Labels: [SCHEMATIC p.N] = read on the Juno-60 service-notes scan. [J6 p.N] = Juno-6 notes. [CALC], [MEASURED file], [DATASHEET url], [SECONDARY url], [INFERRED]. Confidence is high unless stated.
"Recording unit" = the one Juno-60 in `pendragon-andyh_Juno60` (44.1 kHz, 24 bit, MIT licence).

## 0. Result in one page

Signal order: sum -> HPF (4 positions) -> patch VCA -> split. Dry goes direct to the output mixers. Wet goes through one shared 4th-order lowpass, then two MN3009 lines, each with its own clock and its own output filter. **No compander, no pre-emphasis, no de-emphasis** [SCHEMATIC p.11].

| Item | Value to implement | Basis |
|---|---|---|
| HPF corners | flat / **235 / 516 / 1098 Hz** nominal. Recording unit: 251 / 554 / 1172 Hz. First order | CALC + MEASURED (fit error 0.01 dB) |
| README 154/339/720 Hz | **Wrong.** They use R = 47 k. The real load is 470 k in parallel with 33 k | SCHEMATIC p.11 + MEASURED |
| Patch VCA | dB-linear: gain_dB = -6.54 + 4.36 x CV, CV = 0..5 V | CALC |
| Delay law | **Delay** (not clock frequency) is linear in LFO voltage | SCHEMATIC + MEASURED |
| BBD delay, modes I and II | centre 3.27 / 3.39 ms (ch A / B), depth +-1.825 / +-1.942 ms | MEASURED |
| Rates I / II / I+II | **0.5135 / 0.8633 / 9.749 Hz** | MEASURED, agrees with CALC |
| LFO shape I, II | Sharp triangle. Not rounded. Antiphase between channels | MEASURED (residual 1.6 us) |
| LFO shape I+II | Triangle through a 1.06 Hz RC, so almost a sine. Depth +-0.158 / +-0.163 ms. **In phase**, so mono | SCHEMATIC + MEASURED |
| Wet/dry at LF | **+2.85 dB** (wet is louder than dry) | MEASURED; resistors alone give +1.62 dB |
| Wet path response | 10 poles, + sinc(f/fcp). -3 dB (re. LF) at about 3.8 kHz, -8 dB at 7 kHz, -17 dB at 10 kHz | CALC, matches MEASURED |
| Chorus noise | -75 to -85 dBFS against a -20 dBFS rms dry saw. Rises and falls with the clock. Blue tilt | MEASURED |

Main lesson for an emulation: the wet signal is **much darker** than "a delay line with a 10 kHz lowpass", and it is **louder than the dry signal**. Most clones get both wrong.

## 1. HPF

Crop: `schematics/hpf-vca-p11.png`. Parts [SCHEMATIC p.11]: C47 10 uF NP input coupling, R70 33 k to ground, IC5 HD14051B mux (+5 V, about -7 V from TR17), caps C29/C28/C27 from mux to a common node, R66 470 k to ground, R69 33 k + C31 10 uF NP into the uPC1252H2 input.

- R69 is inked over and can look like "38K". It is 33 k: R78 (the feedback) is 33 k, the NEC test circuit uses 33 k / 33 k, and the measured corners fit 33 k and not 39 k.
- The uPC1252H2 input is a current input (virtual ground) [DATASHEET], so R69 loads the network. R_load = 470k // 33k = 30.83 k.
- The unused mux caps hang on 1 M resistors (R63, R64, R67). Their effect is negligible.

H(s) = s R C / (1 + s R C), R = 30.83 k [CALC]:

| Slider | B A | Path | C | fc nominal | fc MEASURED (LowA, MidA) | README |
|---|---|---|---|---|---|---|
| 0 | 0 1 | direct wire | - | flat (only coupling corners, section 5) | reference | "none" |
| 1 | 0 0 | C29 | 22 nF | 234.6 Hz | 251.0, 251.6 | 154 |
| 2 | 1 0 | C28 | 10 nF | 516.2 Hz | 553.8, 554.7 | 339 |
| 3 | 1 1 | C27 | 4.7 nF | 1098 Hz | 1171.6, 1173.5 | 720 |

[MEASURED] method: harmonic ratio to the HPF=0 file, fit of gain + one first-order corner up to 8 kHz. Rms error 0.002 to 0.008 dB. The filter is exactly first order. The unit is 7 % high on all three positions: a normal component tolerance.

Position 0 is flat. The bass boost in position 0 exists only in the Juno-106. The Juno-6 has a different, continuous HPF: BA662 OTA + C1 1.2 nF + JFET buffer [J6 p.13]. Do not copy either.

Switch changes are instant (analog mux). The 30 k / 22 nF network settles in less than 1 ms. A click on switching is authentic.

## 2. Patch VCA (VCA LEVEL slider)

uPC1252H2 = dbx-type log/antilog VCA. Control constant **-5.9 mV/dB** (min 5.8, max 6.1) for -30..+30 dB; THD 0.007 % typ. at 0 dB; output noise -94 dBV typ. (10 Hz-20 kHz, 33 k) [DATASHEET https://www.proaudiodesignforum.com/images/pdf/uPC1252H2_VCA.pdf].

Control path [SCHEMATIC p.5, p.11]: slider 0..5.0 V -> 8-bit ADC / memory / DAC -> sample and hold -> R30 1 k + C18 10 uF (smoothing, tau about 9.4 ms with the 15 k load) -> IC7b.

```
V7 = -(39/15) CV + (39/150) 15 = 3.9 - 2.6 CV      [V]
Ec = V7 * 22/(2200+22)                            [V]
gain_dB = Ec / (-0.0059) = -6.54 + 4.36 CV
```

| Slider | CV | Gain CALC |
|---|---|---|
| -5 | 0 V | -6.5 dB |
| 0 | 2.5 V | +4.4 dB |
| +5 | 5.0 V | +15.3 dB |

- Span: 21.8 dB [CALC]. [MEASURED `DCO/Mixdown/Juno 60 VCA=-5/0/+5.wav`]: -5 to 0 = 9.2 dB, 0 to +5 = about 10.2 dB from the waveform slope. The +5 file clips the recorder, so its peaks are not usable. Measured total is about 19.4 dB.
- Conflict: calculation 21.8 dB, measurement 19.4 dB. I trust the circuit for the law (dB-linear). The range error is probably slider end positions or a smaller CV span. Medium confidence in the end values. One 8-bit step is about 0.085 dB.
- R_in = R_out = 33 k, so 0 dB gain means unity voltage gain. C35 22 pF across R78: corner 219 kHz. Ignore it.
- This VCA is clean. The saturation of the chorus comes from the BBD, and VCA LEVEL is **before** the BBD. So VCA LEVEL changes wet distortion and the wet signal-to-noise ratio. The VOLUME pot is after everything and does not.

## 3. Chorus

Crops: `chorus-input-lowpass-p11.png`, `chorus-bbd-wet-path-ch1-p11.png`, `chorus-clock-vco-p11.png`, `chorus-off-mute-p11.png`, `chorus-lfo-p7.png`, `chorus-lfo-juno6-p13.png`.

### 3.1 Chain (both BBD lines are identical)

```
VCA out (IC7a) -+-- dry -- R86/R87 47k ------------------------------.
                |                                                    +--> IC8 summing amp, Rf 100k --> OUT
                '-- SK1 -- SK2 --+-- C6 0.1u - R15 10k/C7 2.2n - MN3009 -- 2x3.3k - 47k//2.2n - SK1' - SK2' - C12 1u - JFET - R89 39k --'
                                 '-- same parts, second MN3009 --> second output
```

### 3.2 Input (anti-alias) lowpass: 5th order

Two unity-gain Sallen-Key sections with PNP emitter followers, R = 22 k everywhere [SCHEMATIC p.11], then R15 10 k / C7 2.2 nF at each BBD input.

SK form: H = 1 / (1 + s (R1+R2) Cgnd + s^2 R1 R2 Cboot Cgnd), f0 = 1/(2 pi R sqrt(Cb Cg)), Q = 0.5 sqrt(Cb/Cg).

| Section | Cboot | Cgnd | f0 | Q |
|---|---|---|---|---|
| SK1 (TR19) | 820 pF | 680 pF | 9688 Hz | 0.549 |
| SK2 (TR18) | 1800 pF | 270 pF | 10377 Hz | 1.291 |
| RC (R15, C7) | | 2.2 nF | 7234 Hz | real pole |

SK1 + SK2 is a 4th-order Butterworth at about 10 kHz (ideal Q 0.541 and 1.307). The web claim "12 dB lowpass" (KVR, quoted in the README) is wrong: it is 24 dB/oct plus a 6 dB/oct pole.

The Juno-6 has the same values [J6 p.13]. The `polykit_juno-chorus-clone` BOM and schematic agree for every wet-path part. The clone differs in its own LFO and uses 10 k (not 100 k) summing feedback, so do not copy its gain.

### 3.3 BBD and clock

- BBD: **MN3009, 256 stages**, VDD = -15 V through R13 10 ohm, VGG = -14 V from the MN3101 [SCHEMATIC p.11].
- Clock driver: **MN3101, used only as a divider and driver.** An external discrete relaxation oscillator drives OX1 (pin 7). Output clock fcp = f_osc / 2 [DATASHEET MN3101 https://www.experimentalistsanonymous.com/diy/Datasheets/MN3101.pdf].
- Delay = N / (2 fcp) = 128 / fcp = **256 x T_osc** [DATASHEET MN3009 https://www.experimentalistsanonymous.com/diy/Datasheets/MN3009.pdf].

Oscillator operation (TR1-TR5) [SCHEMATIC p.11 + CALC]:
1. TR5 is a constant current source: base at 15 x 10/11.8 V, emitter resistor R7 8.2 k. I = (2.288 - 0.62)/8.2 k = 203 uA. It charges C3 = 150 pF. Slope 1.36 V/us.
2. C3 starts near -15 V. When the node reaches about V_LFO (TR3 emitter is driven by the LFO through R4 1 k), TR3 and TR4 switch, OX1 goes high, and OX3 turns on TR2, which discharges C3.
3. So the period is proportional to the threshold voltage:

```
T_osc = C3 (V_LFO + 15 V) / I + t_dead
delay = 256 T_osc                 -> about 0.19 ms per volt
```

**Delay is linear in LFO voltage. Clock frequency is the reciprocal (hyperbolic).** The pitch shift is therefore constant on each triangle slope.

Check: LFO peak +-9.1 to 9.8 V gives +-1.72 to +-1.85 ms [CALC]; measured +-1.825 and +-1.942 ms. The centre needs t_dead of about 1.5 us to agree [INFERRED: switching delay plus stray capacitance].

Measured delay trajectory [MEASURED `Chorus/Juno 60 SawChorus*.wav`]. Method: time of each wet saw edge minus the dry edge, every cycle, then a fit. The filters and the hold add 0.143 ms (found by running the same estimator on the model output), already subtracted in the "BBD" columns.

| Mode | Ch | Edge-to-edge centre | BBD centre | Depth (peak) | BBD min .. max | fcp max .. min | Fit rms |
|---|---|---|---|---|---|---|---|
| I, II | 0 | 3.416 ms | **3.273 ms** | **+-1.825 ms** | 1.45 .. 5.10 ms | 88 .. 25 kHz | 1.6 us (I), 3.3 us (II) |
| I, II | 1 | 3.532 ms | **3.389 ms** | **+-1.942 ms** | 1.45 .. 5.33 ms | 88 .. 24 kHz | 2.2, 3.4 us |
| I+II | 0 | 3.446 ms | 3.303 ms | +-0.158 ms | 3.14 .. 3.46 | 41 .. 37 kHz | 2.7 us |
| I+II | 1 | 3.525 ms | 3.382 ms | +-0.163 ms | 3.22 .. 3.55 | 40 .. 36 kHz | 2.7 us |

- Depth is equal in modes I and II. Only the rate changes.
- The 6 % difference between channels is tolerance. It makes the stereo image slightly asymmetric. Put it in as a fixed unit variation.
- A small curvature exists: subtract 0.010 (ch 0) or 0.012 ms (ch 1) x (1 - u^2), with u = triangle -1..1. Optional.
- README values (1.66 to 5.35 ms, 3.3 to 3.7 ms) are edge-to-edge readings and include the filter delay. They agree.

Pitch deviation of the wet signal [CALC, 4 f A for a triangle, 2 pi f A for the sine]: mode I +-6.5 cents, mode II +-10.9 cents, mode I+II +-16.7 cents (ch 0).

### 3.4 LFO

[SCHEMATIC p.7, panel board B]. IC2a = Schmitt comparator, IC2b = integrator (R8 100 k, C3 0.1 uF), IC1b = buffer, IC1a = inverter/follower, IC3 4066 and transistors select the mode.

```
A  = Vsat R7/R12                       R12 = 47k, R7 = 33k (was 39k)
v  = Vsat (Rx // 100k) / (270k + Rx // 100k)
f  = v / (R8 C3) / (4 A)
```

| Mode | Rx | f CALC, ideal switch | f CALC, 4066 Ron 180 ohm | f MEASURED |
|---|---|---|---|---|
| I | 3.9 k + Ron | 0.488 Hz | 0.510 | **0.5135** |
| II | 6.8 k + 2 Ron | 0.820 Hz | 0.860 | **0.8633** |
| I+II | open | 9.62 Hz | 9.62 | **9.749** |

Conflicting labels, resolved:

| Source | I / II / I+II | Verdict |
|---|---|---|
| Juno-60 notes labels | 0.5 / 0.83 / "1" Hz | First two correct. "1 Hz" is an error for about 10 Hz. The components give 9.6 Hz |
| Juno-6 notes [J6 p.13] | 0.4 / 0.6 (0.67) / 8 Hz (2.5 s, 1.5 s, 124 ms) | Correct for the Juno-6: R121 = 39 k. CALC 0.41 / 0.69 / 8.14 |
| README, measured | 0.513 / 0.863 / 9.75 Hz | Correct for a late Juno-60. My independent fit agrees |

**Two Juno-60 versions exist** [SCHEMATIC p.6 and p.7 notes]. At a serial-number change, R7 went from 39 k to 33 k and R102 270 k was added from +15 V to IC2 pin 3, "to eliminate overmodulation" (too high a clock leaks into the output). Page 6 says SN 265500; page 7 says SN "26550" (a digit is missing). Early units: rates 0.41-0.43 / 0.69-0.73 / 8.1 Hz and 18 % more depth, about +-2.15 ms [CALC]. The recording unit has the 33 k version, as its three rates show.

LFO shape: [MEASURED] a pure triangle with sharp corners. A harmonic-free residual of 1.6 us on a 3.65 ms swing remains. Duty is 48.5-49 %, not exactly 50 %.

Mode I+II [SCHEMATIC p.7]: JFET TR1 opens, so the triangle goes through R6 150 k / C2 1 uF (1.06 Hz). JFET TR2 also opens, so IC1a changes from gain -1 to gain +1. Results:
- amplitude ratio to the slow modes: CALC 0.085 (peak), MEASURED 0.087 and 0.084;
- wave is an integrated triangle (parabolic). Third harmonic measured 3.5 %, theory 1/27 = 3.7 %. A sine is sufficient; add the third harmonic for accuracy;
- both channels get the **same** LFO, so the output is (almost) mono vibrato + dry. The small L-R residual in the recording (-29 to -32 dBFS) is component mismatch.

Run the LFO free. Nothing resets it on key-on or on mode changes [SCHEMATIC p.7]. The integrator state continues when the rate changes.

### 3.5 Which channel is inverted

OUT1 (TP1, IC2 BBD) gets the non-inverted triangle (chorus pin 9). OUT2 (TP2, IC4 BBD) gets the inverted triangle (pin 10) [SCHEMATIC p.7, p.11]. "Inverted" applies to the modulation only. **Audio polarity is the same for dry, wet 1 and wet 2** [SCHEMATIC; MEASURED: dry and wet saw edges fall in the same direction]. Do not implement the Juno chorus as dry + wet / dry - wet.

### 3.6 Wet output filter: 6 elements, 5 poles

MN3009 OUT1 and OUT2 -> 2 x 3.3 k -> node with 47 k to ground and 2.2 nF -> 22 k/22 k/820 p/680 p SK (TR6) -> 22 k/22 k/1800 p/270 p SK (TR7) [SCHEMATIC p.11].

The first RC loads the first SK, so they form one 3rd-order section. With Rb = source resistance into the 2.2 nF node, RL = 47 k, Ca = 2.2 n, R = 22 k, C1 = 820 p, C2 = 680 p:

```
V2 = 1 + s R C2
V1 = V2 + R [ s C2 + s C1 (V2 - 1) ]
Vs = V1 + Rb [ V1/RL + s Ca V1 + (V1 - V2)/R ]
H  = 1 / Vs
```

Value of Rb: the schematic shows only 3.3 k. The recordings need **Rb = 12 k** (11-13 k). The MN3009 outputs are source followers with a high output resistance. The datasheet "Gi-RL" curve implies about 7-8 k, and only one output drives at a time, so 3.3 k + 8 k = about 12 k. [INFERRED from MEASURED + DATASHEET; medium-high confidence.] With 1.65 k instead, the model is 5 dB too bright at 7 kHz.

### 3.7 Poles and residues (ready for the Holters/Parker method)

All-pole, unity DC gain: H(s) = sum r_m / (s - p_m). Units rad/s and 1/s. Complex poles: add the conjugate pair.

Input filter (SK1, SK2, R15/C7):

| p | r |
|---|---|
| -55432.4 +- j 25152.0 | -125921.8 +- j 720.1 |
| -25252.5 +- j 60113.0 | 4339.8 +- j 22058.2 |
| -45454.5 | 243164.0 |

Output filter (3rd-order section with Rb = 12 k, SK2'):

| p | r | Real-pole frequency |
|---|---|---|
| -33818.1 | 140957.8 | 5382 Hz |
| -64565.9 | -292809.3 | 10276 Hz |
| -80691.9 | 148186.0 | 12843 Hz |
| -25252.5 +- j 60113.0 | 1832.7 +- j 17372.3 | |

The DC loss 47/(47+12) is not in this table. Use one total wet gain (3.9) instead.

### 3.8 Response, model against recording

Wet/dry ratio per harmonic, mode I, channel 0 [MEASURED `SawChorus1.wav`]. Least-squares separation of dry and moving wet component. Model = 2.85 dB + poles above + sinc(f/fcp).

| f (Hz) | 220 | 1098 | 2086 | 3074 | 4062 | 5050 | 6038 | 7136 | 8124 | 9112 | 10100 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Measured dB ch 0 | 2.77 | 2.53 | 1.79 | 0.75 | -0.53 | -2.06 | -3.79 | -6.05 | -8.57 | -11.67 | -15.73 |
| Measured dB ch 1 | 2.64 | 2.37 | 1.64 | 0.52 | -0.83 | -2.38 | -4.22 | -6.53 | -9.11 | -12.37 | -16.25 |
| Model dB | 2.84 | 2.54 | 1.79 | 0.68 | -0.67 | -2.18 | -3.83 | -5.89 | -8.17 | -11.17 | -15.13 |

Error: under 0.2 dB to 6 kHz on channel 0, at most 1.2 dB at 10 kHz on channel 1.

### 3.9 Mix resistors

Per output: dry 47 k, wet 39 k (+ JFET on-resistance, some hundred ohm), feedback 100 k [SCHEMATIC p.11].
- dry gain 100/47 = 2.128 (+6.6 dB); wet gain 100/39 = 2.564 (+8.2 dB) before BBD gain.
- resistor ratio wet/dry = 47/39 = 1.205 (+1.62 dB).
- total measured at LF: **+2.85 dB (x 1.39)** on channel 0, about 0.15 dB less on channel 1. The extra 1.2 dB is BBD insertion gain (typ. 0 dB, range -4..+4 dB) [DATASHEET].

### 3.10 Chorus off, mute, switching

[SCHEMATIC p.11] CHORUS OFF line high:
- TR24 pulls the gates of JFETs TR8 and TR16 to -15 V. Wet is disconnected **after** the filters. Dry stays. Both outputs are then identical (mono).
- TR1/TR9 clamp the timing capacitors. The BBD clock **stops**. No clock noise when chorus is off.
- **Dry level does not change** between on and off. So the level rises when chorus is on: in the saw files +3.0 dB rms for I+II (steady), and +1.7 to +5.1 dB for I and II while the sweep passes [MEASURED].

Approximate timing from the RC values [CALC, medium confidence]: off: wet mutes after about 60 ms, clock stops after about 0.25 s. On: the clock starts within about 20 ms, wet unmutes after about 0.11 s. A hard switch of the gate with these delays is sufficient; the gate RC makes no slow fade because TR24 saturates quickly.

TR22/TR23 (2SC2878) short both outputs at power-up and power-down only. Ignore them.

## 4. BBD non-idealities

MN3009 data [DATASHEET MN3009], VDD -15 V, VGG -14 V, RL 100 k. Curves: `schematics/chorus-mn3009-curves.png`.

| Parameter | Datasheet | Use in model |
|---|---|---|
| Insertion gain | 0 dB typ., -4..+4 | In the 2.85 dB total |
| Bandwidth | -3 dB point >= 12 kHz at fcp 40 kHz; "fi <= 14 kHz" | See transfer loss |
| Input swing | >= 1.5 Vrms at THD 2.5 %, 1 kHz | Curve goes vertical at about 2 Vrms |
| THD | 0.3 % typ., 2.5 % max, at 0.78 Vrms | Curve: about 0.4 % from 0.5 to 1 Vrms, 1 % at 1.7 Vrms, then a hard wall |
| DC transfer | Output linear for input about -5.8..-11 V | Clip window about 5.2 Vpp, centre about -8.4 V |
| Noise | 0.2 mVrms max (A, fcp 100 kHz) | S/N 88 dB typ. re. max output |
| Clock range | 10..200 kHz | Juno uses 24..88 kHz: always inside |

**Charge-transfer loss: ignore it.** The wet response was measured in five delay bands. All of the clock-dependent loss is explained by the hold term sinc(f/fcp). A fitted transfer-loss term N eps (1 - cos(2 pi f/fcp)) gives N eps = 0.00 to 0.015 (0.1 dB or less) [MEASURED]. With 256 stages that is expected.

**Hold and the two outputs.** Stages 256 and 257 feed OUT1 and OUT2 on alternate clock phases. The sum is a full-period hold, which gives sinc(f/fcp) and cancels most of the fcp fundamental. Brightness changes a little with the LFO: at 8 kHz the difference between the longest and shortest delay is about 1.4 dB [MEASURED and CALC].

**Aliasing.** Lowest fcp is 24-25 kHz, so Nyquist is 12-12.5 kHz. Input 13-20 kHz folds to 12-5 kHz at -32 to -37 dB relative to LF wet gain [CALC]. A saw harmonic at 15 kHz is already about -43 dB below a 110 Hz fundamental, so the alias is about -75 dB. It is present and inharmonic, but only at the long-delay end of the sweep. An event-based BBD model gives it without extra work.

**Bias and saturation.** VR1/VR2 set the input bias between -6.1 and -10.1 V (15 k / 10 k pot / 12 k from -15 V) [SCHEMATIC p.11, CALC]. Adjustment [SCHEMATIC p.25]: 6 Vpp, 1 kHz into TP8, VCA LEVEL approx. 0, CHORUS I, adjust until top and bottom of the wave at TP1/TP2 are not clipped. TP8 enters the sum amplifier through R370 3.3 k with R369 2.7 k [SCHEMATIC p.9], so SIG OUT is 4.9 Vpp. At nominal +4.4 dB the BBD sees about 8 Vpp, which is more than the 5.2 Vpp window. So the factory setting is symmetric clipping on a hot signal, and **loud patches or chords at high VCA LEVEL do clip the wet path**. With no compander, this is audible and authentic. Dry stays clean.

Suggested waveshaper at the BBD input, in volts around bias [INFERRED from the curves; tune on hardware]:
```
y = x + 0.007 x^2                 (0.4 % second harmonic at 1.1 V peak)
linear to +-2.2 V, quadratic knee, full clip at +-2.65 V
```
Apply it to the sampled values at the clock rate, before the delay. Its harmonics then alias as in the chip and the output filter rounds the corners. Oversampling is not necessary for the physical part.

**DC shift with clock ("LFO thump").** In silence, each channel shows a low-frequency pulse (a lobe of about 50 ms, then an overshoot of opposite sign, peak 4-5e-3 FS against a 0.37 FS pk-pk dry saw) when its delay is at the minimum, and a pulse 8 times smaller at the maximum. I+II shows a 9.75 Hz wave of 1.4e-3 FS [MEASURED, pre-note silence of `SawChorus2` and `SawChorus1+2`]. Cause [INFERRED]: the BBD DC output moves with clock frequency and the two wet coupling capacitors differentiate it. It is mostly below 30 Hz. Optional detail: add an offset term that depends on fcp before the output filter.

## 5. Coupling corners (all of them, after the sum)

| Where | Parts | Corner | Path |
|---|---|---|---|
| Into the HPF mux | C47 10 uF, 33k//470k//33k | 1.0 Hz | dry + wet |
| HPF position 1-3 | section 1 | 235 / 516 / 1098 Hz | dry + wet |
| Into the VCA | C31 10 uF, 33 k | 0.48 Hz | dry + wet |
| Into the BBD | C6 0.1 uF, 100 k + bias network | **14.6 Hz** | wet only |
| After the wet filter | C12 1 uF, 22k//39k | **11.3 Hz** | wet only |
| Output | C40/C43 10 uF, 1.5 k + volume pot and loads | 1.4-1.8 Hz | dry + wet |
| Phones | C3/C4 47 uF, 220 ohm + load | 13.4 Hz at 32 ohm | phones only |

The dry path tilt of a low saw from this part of the circuit is small: three corners near 1 Hz. The strong curvature of the saw in the recordings comes from before the sum (other notes) or from the recorder. The wet path has two more corners, so wet bass leads in phase by about 13 degrees at 110 Hz and 26 degrees at 55 Hz [CALC]. Measured wet phase at 110 Hz is +0.23 rad = 13 degrees. Include these corners: they shape the LF comb effect.

## 6. Output stage

[SCHEMATIC p.11, p.13, p.10]. Crops `out-mixer-mute-p11.png`, `out-volume-p13.png`, `out-jack-board-p10.png`.

- IC8 TA75558S summing amp on +-15 V (its positive supply through emitter follower TR20, about +14 V). No filter in the feedback. Expect clipping near +-12.5 V [INFERRED].
- 10 uF -> 1.5 k -> VOLUME, dual 10 k **linear (B)**. At maximum the loads (41.3 k ladder, 102 k phones) give -1.6 dB. At other positions the light loading bends the linear law only a little.
- LEVEL switch, 33 k / 6.8 k / 1.5 k ladder: H 0 dB, M -13.9 dB, L -28.8 dB [CALC]. Specification: 0 / -15 / -30 dBm [SCHEMATIC p.1].
- Then 3.3 k series and 1 nF to ground [CALC]: about 33 kHz at H (volume at maximum), but **16 kHz at M**, because the ladder adds 6.6 k of source resistance. L is about 34 kHz. Cable capacitance lowers all three. Model H as default and ignore this pole.
- No de-emphasis. No output transformer. No balanced output.
- Jacks: OUT1 -> JK1 "MONO", OUT2 -> JK2 "STEREO". The switch contacts cross-connect. With **one** plug inserted, both 3.3 k resistors feed it: mono = (OUT1 + OUT2)/2 = dry + average of both wets. With two plugs, the channels are separate.
- Consequence: mono output with chorus I/II has both delay sweeps at once. It is not the same as one stereo channel. Offer this as an option.
- Phones: M5218L, gain 1 + 39/15 = 3.6 (+11.1 dB) per channel, 2.2 k / 100 k input, 220 ohm series. Takes its signal after VOLUME and before the LEVEL switch.

## 7. Noise floor

[MEASURED, silence before the note. Reference: dry saw, one voice, -20.0 dBFS rms, 0.37 FS pk-pk]

| State | Total, 20 Hz-20 kHz | Character |
|---|---|---|
| Chorus off | -88 dBFS, hum and digital lines included | 50 Hz harmonics (100, 150 Hz), digital lines (1.2 kHz and up). Broadband about -134 dBFS/Hz, at or near the recorder floor |
| Chorus I / II, above 400 Hz | swings **-85 dBFS (min delay) to -75.5 dBFS (max delay)** | Triangular swell at the LFO rate, **antiphase between L and R** |
| Chorus I+II, above 400 Hz | steady about -79 dBFS | No audible swell |

- L and R noise is uncorrelated (r < 0.09). Use two independent generators.
- Spectrum at the output, I+II (dBFS/Hz): 500 Hz -123.3, 1.5 k -122.2, 3 k -119.5, 5 k -117.3, 6 k -116.7 (peak), 8 k -117.2, 10 k -119.2, 12 k -123.0.
- With the output filter removed, the BBD noise is flat to about 1 kHz and then rises: -123 (500 Hz), -120.5 (2 k), -115.7 (4 k), -112.6 (6 k), -110.9 (8 k), -109.3 (10 k) dBFS/Hz.
- Model: at each clock tick add n = a w[k] + b (w2[k] - w2[k-1]) to the BBD output value, before the output filter (w, w2 white). The difference term gives the 4 b^2 sin^2(pi f/fcp) tilt of charge-transfer noise [INFERRED form, fits the rise to about 1.5 dB from 4 to 10 kHz]. Fit a and b to the table above. Because the noise is made at the clock rate, part of the swell appears by itself. Check the remaining swell against the 9.5 dB measured value.
- Signal to noise for one voice: 55 to 65 dB with chorus on, 68 dB off. Chorus hiss is clearly audible on the real unit; it belongs in the model with a level control.
- VCA noise (-94 dBV) is far below BBD noise.

## 8. How to model the BBD

### 8.1 Literature

- **Raffel and Smith, DAFx-10** [https://colinraffel.com/publications/dafx2010practical.pdf, read]. Delay = N/(2 fcp). Model the filters from the component values as IIR filters. The most accurate delay is a fixed-length line written and read at the clock rate, with interpolation. Frequency-dependent insertion loss can go into the filters. Noise is added at the line. They estimate THD = 1.01^(N/1024) - 1 (about 0.25 % for 256 stages) that does not depend much on level. They also say filters and compander have little effect in short-delay choruses. **For the Juno that advice is wrong**: the filters take 8 dB at 7 kHz.
- **Holters and Parker, DAFx-18** [https://dafx.de/paper-archive/details/KbFTgvcTMmHQ2bHZvOUekw]. The server did not answer, so I did not read the full text. Abstract only (through search). The algorithm below is my own derivation of the same idea, and I checked it numerically.
- **Gabrielli, D'Angelo, Squartini, DAFx-25** [https://dafx25.dii.univpm.it/wp-content/uploads/2025/09/DAFx25_paper_29.pdf, read in part]. Separates aliasing made by the chip (keep) from aliasing made by the simulation (remove). They apply polyBLEP to the steps of the BBD output. The method in 8.2 makes this unnecessary when the output filter is included, because each step is already filtered in continuous time.

### 8.2 Event-based algorithm with exact filters

Idea: the BBD sees the input only at clock instants and changes its output only at clock instants. Between them, the analog filters evolve as sums of exponentials. So evaluate the filters exactly at the fractional clock time. No interpolation, no resampling.

T = 1/fs. Store 128 values (N/2): one value moves two stages per clock period. Poles p_m, residues r_m as in 3.7.

```
per audio sample n, input u[n]:
  x_m = exp(p_m T) x_m + T r_m u[n]            input filter states (impulse invariant)
  y_m = exp(q_m T) y_m                         output filter states
  while t_tick < (n+1) T:
      d      = t_tick - n T                    0 <= d < T
      new    = cells[i]
      cells[i] = shape( sum_m Re{ x_m exp(p_m d) } )      sample the filtered input
      i      = (i+1) mod 128
      step   = new + noise - held ;  held += step
      y_m   += step (s_m/q_m) exp(q_m (T - d))            q_m, s_m = output poles, residues
      t_tick += delay(t_tick) / 128                       delay(t) = centre + depth * lfo(t)
  out[n+1] = held + sum_m Re{ y_m }                       H_out(0) = 1
```

Notes:
- Sum conjugate pairs, or keep one pole of the pair and double its real part. That leaves 3 input and 4 output states per line.
- The delay increment uses the **instantaneous** period. The true delay is then the sum of 128 past periods, as in the chip. The sharp pitch change at the triangle corners becomes smooth over one delay time by itself.
- Cost: 0.5 to 2 ticks per sample at 44.1-48 kHz. Replace exp(p d) with a recurrence (d grows by the tick spacing) or a small table.
- The impulse-invariant input filter lets content near fs/2 fold a little at 44.1 kHz. The 5th-order input filter keeps this low. At 88.2/96 kHz it is not an issue. Run at the voice rate if the voices are oversampled.
- The input pole set is shared: compute SK1, SK2, RC once, then sample it twice (one tick stream per line).
- The wet coupling corners (14.6 and 11.3 Hz) are ordinary one-pole highpass filters. Put them before and after this block.

Check [CALC, `chorus_model.py`]: at a static 3.4 ms, simulated and analytic gains agree to 0.01 dB at 1, 5 and 8 kHz. End-to-end check: the dry recording `SawChorus0` through this model with a triangle LFO, then the same edge tracker, returns centre 3.433 ms, depth 1.83 ms, 0.513 Hz, rms error 2 us. The real recording gives 3.416 ms, 1.825 ms, 0.5135 Hz, 1.6 us.

A cheaper version (fractional delay line with 10-pole IIR, no events) has the same main sound, but loses clock-rate noise swell, aliasing and the hold-related brightness change.

### 8.3 Parameter block

```
hpf_fc      = [none, 234.6, 516.2, 1098.2]   # or x1.07 for the recording unit
vca_gain_dB = -6.54 + 21.8 * slider01
rate        = {I: 0.5135, II: 0.8633, I+II: 9.749}        # early units: about 0.42 / 0.71 / 8.1
centre_ms   = [3.273, 3.389]
depth_ms    = {I,II: [+1.825, -1.942], I+II: [+0.158, +0.163]}   # I, II triangle; I+II sine + third harmonic
dry_gain    = 1.0 ; wet_gain = 1.39 (ch0), 1.37 (ch1)    # relative; absolute dry 2.128
wet_hp      = [14.6, 11.3] Hz
```
The sign of the two depths relative to the physical jacks is from the schematic. Which file channel is which jack is unknown.

## 9. Conflicts

| Topic | A | B | I believe |
|---|---|---|---|
| HPF corners | README 154/339/720 | Schematic 235/516/1098, recordings 251/554/1172 | Schematic and recordings |
| I+II rate | p.7 label "1 Hz" | 9.62 CALC, 9.749 measured | 9.75 Hz |
| Juno-6 rates used for the Juno-60 | 0.4 / 0.67 / 8 | 0.51 / 0.86 / 9.75 | Each is correct for its own hardware. Early Juno-60 units probably behave like the Juno-6 |
| Filter order | KVR "12 dB lowpass" | 4th-order SK + RC before, 5 poles after | Schematic |
| "Non-linearity" of the delayed saw (README) | distortion | lowpass filtering gives the rounded edge | Filtering |
| Right channel "inverted" (README) | - | LFO inverted, audio not | Schematic + recording |
| VCA span | 21.8 dB CALC | 19.4 dB measured | Law certain, end values open |
| Wet source resistance | 3.3 k on paper | 12 k from recordings | 12 k including the MN3009 output |

## 10. Open questions / needs real hardware

1. Absolute level at the BBD input for one voice and for six voices. This sets how much the wet path clips. Probe IC2 pin 3 at VCA LEVEL -5, 0, +5.
2. BBD saturation curve in circuit: 1 kHz sine at TP8, 1 to 10 Vpp, record TP1.
3. Wet source resistance (12 k is a fit on one unit, two channels). Measure DC output change of the MN3009 with a second load.
4. VCA LEVEL end points: slider CV at chorus pin 14, and gain at both ends without recorder clipping.
5. Delay range and rates of an early unit (R7 = 39 k), to confirm the 18 % deeper sweep.
6. Noise against clock frequency: long silent recording in each mode at 96 kHz. This also shows the clock residue at 24-88 kHz, which a 44.1 kHz file cannot.
7. Chorus on/off transient: record the switch to verify the 60 ms / 110 ms timing.
8. Noise floor with chorus off is possibly limited by the recorder used.
9. Full text of Holters and Parker (DAFx-18): compare with section 8.2 when the server is available.
10. Which WAV channel is OUT1.
