# 04 - Measured ground truth from 167 recordings of one Juno-60

Source: https://github.com/pendragon-andyh/Juno60, commit beab865, MIT licence. Recorded in 2015 or before. One unit. Every number here is [MEASURED] by the scripts in `measure/`, unless a label says otherwise.

- All numbers with source file: `measurements.json` (units in the key names).
- Curated listening and test set: `../samples/juno60-hardware/` (45 FLAC files, 40 MB, sample-exact).
- Run again: `python -I measure/run_all.py <path to the Juno60 repo>`. It needs numpy, scipy, soundfile and matplotlib. The run takes about 2 minutes.

**Read this first.** Curve shapes, ratios and fixed corners are good data. Slider positions are not. They were set by hand, and the same nominal position gave very different results:

| Nominal setting | Results in different sessions | Spread |
| --- | --- | --- |
| LFO rate 2.1 | 1.07 Hz, 0.62 Hz | 1.7 : 1 |
| VCF freq 5 | 585, 1065, 1270, about 1550 Hz | 2.6 : 1 |
| VCF freq 2.5 | 61-67 Hz, about 90 Hz | 1.4 : 1 |
| Release 5 | tau 0.303, 0.381, 0.407 s | 1.3 : 1 |
| Sustain 5 | 0.437 to 0.496 of peak | 13 % |

So fit the slider laws from the schematic, then use these points as a check only.

## 0. What to copy into the emulation

| Item | Value | Confidence |
| --- | --- | --- |
| DCO pitch | `clock / N`, clock near 1.893 MHz, integer N (table in section 2) | high |
| Tuning curve | A1 -3.7, A2 -2.6, A4 -1.1, A7 -0.7 cents, against A4 = 440 at that clock | high |
| DCO drift and jitter | one clock for all voices. 860 ppm over all sessions, about 5 ppm in a note. No measurable jitter (about 0.1 us rms in the best files, 40 ms window, at the noise limit) | high |
| Saw | ideal linear ramp with an instant reset. All curvature comes from highpass poles | high |
| AC coupling | two highpass poles at 6.55 Hz, fixed (includes the recording interface) | high for the sum, the split is unknown |
| Levels, peak to peak, saw = 1 | pulse 0.95, sub at 10 = 0.90, sub at 5 = 0.41, noise at 10 = 0.192 RMS, noise at 5 = 0.084 RMS | high for this unit |
| Noise colour | white through one pole at 4.65 kHz | high |
| VCF | four equal poles. Effective ceiling 36.5 kHz | high |
| HPF | one pole: flat, 252, 556, 1178 Hz | high |
| Envelope attack | exponential to 1.75 x peak, cut off at the peak | high |
| Envelope decay, release | exponential to 0. The VCA adds a threshold at 2.0 % and a soft knee | high |
| Chorus | 0.5135 Hz, 0.863 Hz, 9.749 Hz. Triangle in delay. Wet is 2.7 dB louder than dry | high |

## 1. The files

| Property | Result |
| --- | --- |
| Format | 167 files, 44.1 kHz, 24 bit, stereo. Total 1119 s |
| Sample depth | The lowest bit is active in all files. This is real 24-bit data |
| Normalised? | **No.** Peaks run from -66 to -0.7 dBFS and follow the panel setting. Saw level agrees within 0.3 dB between sessions |
| MP3 or low-rate source? | **No.** Harmonics continue to 20.5 kHz, then a steep linear-phase filter. Pre-ringing and post-ringing are symmetrical. This is a normal 44.1 kHz ADC or a good resampler. I cannot tell which |
| Clipping | One file: `VCA=+5.wav` (17724 samples at full scale). `Multinote 4` and `5` peak at -0.7 and -0.95 dBFS but do not clip |
| DC | Below 1e-5 of full scale, except the clipped file. So the chain is AC coupled |
| Interface highpass | Not separable. Synth plus interface together act as two poles at 6.55 Hz |
| Edits | 162 files end in digital silence (DAW padding). Ignore it when you measure noise |
| Left and right, chorus off | Same signal. Gain difference -0.19 to +0.26 dB, constant in a session |
| Volume knob | Constant, except in the unison session. There one voice is about 15 dB lower and the noise floor is 4 dB lower |

**Errors in the test plan and file names** (found from the sound):

| Files | Plan says | Recording shows |
| --- | --- | --- |
| `Filter/VCF/LPF=*`, `LPF2.5 Res=*` | Lowest A (110 Hz) | 54.87 Hz. The octave switch stayed at Down |
| `Filter/VCF/KeyT=*` | VCF freq 2.5 | Cutoff 1065 Hz. The slider was near 5 |
| `Envelope/LPF/*`, `Envelope/PWM/*` | Base setting, so VCA = GATE | VCA = ENV. The level follows the ADSR |
| `LFO/PulseWidthModulation/... PWM 5 LFO Mod x` | **DCO** LFO depth 0 to 10 | PWM is at 5, from the LFO, in all five. The width per cycle is equal, but the pitch moves more as x rises. Confirmed with the emulator: 3 % error with DCO LFO 5, 18 % with DCO LFO 0 |
| `LFO/PulseWidthModulation/... PWM man Mod x` | LFO sweeps | PWM slider 0, 2.5, 7.5, 10 in manual mode. The LFO leaks in with up to 1.2 % duty |
| `LFO/Delay/*`, `LFO/Rate/*` | DCO LFO not given | DCO LFO at 10. Delay files use LFO rate 10 |
| `Envelope/LPF/LPF10NegEnv=*` | Two files with freq 5 | Four files: freq 10 and freq 5 |

## 2. DCO

### Pitch and the counter table

Method: phase of the fundamental against time, 40 ms window, straight-line fit. Fit error is below 0.0002 Hz for A4. The absolute value depends on the recorder clock (assume 50 ppm).

In chords all voices share one clock. Six simultaneous notes fit one clock and six integers with an rms error of **0.12 ppm** (next best clock: 38 ppm). So N is certain for those notes. [MEASURED `Multinote 4`, `Multinote 5`]

| Note | MIDI | N | Cents vs ET, A4 = 440 | Note | MIDI | N | Cents |
| --- | --- | --- | --- | --- | --- | --- | --- |
| A1 | 33 | 34491 (+-1) | -3.67 | A4 | 69 | 4305 | -1.11 |
| C2 | 36 | 29006 | -3.83 | B4 | 71 | 3837 | -1.87 |
| D2 | 38 | 25836 | -3.47 | C5 | 72 | 3621 | -1.56 |
| E2 | 40 | 23016 | -3.37 | D5 | 74 | 3225 | -1.05 |
| F2 | 41 | 21721 | -3.12 | E5 | 76 | 2873 | -0.96 |
| G2 | 43 | 19349 | -2.92 | F5 | 77 | 2712 | -1.12 |
| A2 | 45 | 17235 | -2.62 | A5 | 81 | 2152 | -0.71 |
| A3 | 57 | 8613 | -1.71 | A6 | 93 | 1076 | -0.71 |
| C4 | 60 | 7244 | -2.04 | A7 | 105 | 538 | -0.71 |

![tuning](img/dco-tuning.png)

- Cents use the median clock, 1,892,985 Hz. Against A4 = 442 subtract 7.85 cents. The unit was about 9 cents below 442.
- N for A2, C4 and A4 also uses the clock of the neighbouring chord files. The other notes are independent.
- For notes that were not recorded: `f = 0.999485 * ET - 0.1065 Hz` at this clock. Error: 0.61 cents maximum, 0.3 cents typical. Do not use it below A1. The measured error stops growing there (A1 is closer to ET than C2), so use the table in note 01.
- Note 01 quotes cents relative to the unit's own A4. Add 1.11 cents to the values here to compare. The integers are the same.
- The bass is flat by more than 3 cents. Rounding of N cannot cause this (one count at C2 is 0.06 cents). It is in the ROM table.
- A3 has the same N from switch positions Down and Up. So the octave switch selects another table entry, not a divider.

### Stability

| Quantity | Value |
| --- | --- |
| Clock, all single-note files | 1,892,062 to 1,893,699 Hz (860 ppm, 1.5 cents) |
| Trend | The baseline files have the highest clock. The chorus-off files have the lowest |
| Clock by octave switch, Down / Mid / Up | 1,893,200 / 1,893,136 / 1,893,068 Hz (35 ppm per step) [small, cause unknown] |
| Drift inside a 2 s note | about 5 ppm |
| Phase wander, 40 ms window | 0.10 us rms in the best A4 files. This is the noise limit, so real jitter is lower |

Do not add random pitch jitter per voice. Add slow common drift of 1 cent or less, or nothing.

### Waveforms

![saw chain](img/saw-chain-response.png)

I divided every harmonic of nine saw files by an ideal saw. The remainder is the same smooth curve for all notes from 55 to 3520 Hz. Fit: gain, two highpass poles at 6.55 Hz, four equal poles at 36.6 kHz. With the pole fitted per file (36.0 to 37.4 kHz) the error is **at most 0.03 dB and 0.15 degrees rms**. With one common pole at 36.6 kHz (the plot) it reaches 0.2 dB at 20 kHz.

| Property | Value |
| --- | --- |
| Saw shape | Rises slowly, falls fast, in the recording. Linear within 1 % |
| Saw reset | Not resolved. It is shorter than about 5 us |
| Saw level against pitch | 0.349 to 0.361 p-p (0.28 dB) from A1 to A7 |
| Pulse | Falls at the saw reset (within 0.1 us). Rises when the saw passes the PWM threshold |
| Pulse low time, PWM 0 / 2.5 / 5 / 7.5 / 10 | 50.4 / 45.0 / 30.7 / 17.4 / 5.2 % |
| Low time at PWM 0 against pitch | 50.3 % (55-220 Hz), 50.4 % (440), 50.8-51.1 % (880), 52.4 % (1760). This equals a fixed lag of some microseconds |
| Sub | 50.0 % square at f/2. It toggles at 49.85 % of the saw period, not at the saw reset |
| Sub polarity | Either polarity occurs, because the flip-flop state is free |

### Levels and mixing

| Source | p-p (full scale = +-1) | dB re saw |
| --- | --- | --- |
| Saw | 0.360 | 0 |
| Pulse, 50 % | 0.342 | -0.45 |
| Pulse, PWM 10 | 0.324 | -0.92 |
| Sub 10 / sub 5 | 0.325 / 0.148 | -0.88 / -7.7 |
| Noise 10 / noise 5 | 0.0692 / 0.0303 RMS | (RMS) noise 10 is 3.5 dB below the saw RMS |

![mixdown](img/dco-mixdown.png)

The sum is not linear. The waveform of pulse + saw + sub fits a linear sum through `y = g*S*tanh((x + o)/S)`, with S = 0.71 to 0.79 (full-scale units), so S is about 2.1 times the saw p-p. The error is -37 to -39 dB. At the peaks of pulse + saw + sub 10 the compression is about 1 dB [CALC from the fit]. The small offset (o = 0.06 to 0.11) makes even harmonics. These files alone cannot show if the VCF or the VCA does this. The circuit points to the VCA: note 02 gives a VCA scale of 0.0517/0.0068 = 7.6 V at V4, which is 1.95 times the saw p-p (3.9 V) [CALC].

In the mix with sub 5 the sub was 2 dB lower than in the solo file. This is another hand-set slider.

**VCA level slider:** -9.2 dB at -5 and +10.3 dB at +5, relative to 0. The +5 file clips, so I used only samples below 0.85.

**Noise source:** flat to 1 kHz, one pole at 4.65 kHz (fit error 0.37 dB). Kurtosis 2.90 to 2.98, so close to Gaussian. The README says 5 kHz, which is near.

![noise](img/noise-source.png)

## 3. LFO

| Rate slider | Rate | Set |
| --- | --- | --- |
| 0 | Below about 0.1 Hz. Only a slow slope is visible in 2.2 s | Rate |
| "2.1" | 1.071 Hz / 0.621 Hz | Pitch / PWM |
| 2.5 | 0.845 Hz | Rate |
| 5 | 3.416 Hz | Rate |
| 7.5 | 11.64 Hz | Rate |
| 10 | 22.10 Hz (21.94 in the delay set) | Rate |

Rate error is below 0.5 %. Slider error is much larger.

![LFO shapes](img/lfo-shapes.png)

- **The LFO core is a true triangle.** PWM harmonics 3 and 5: 0.11 and 0.039 of the fundamental. Theory: 0.111 and 0.040.
- **The pitch modulation is rounded.** Harmonics 3 and 5: 0.070 and 0.013. So the DCO modulation path bends the triangle. Do not feed a plain triangle to the pitch.
- The vibrato is not symmetrical:

| DCO LFO slider | Up | Down | Period ratio |
| --- | --- | --- | --- |
| 10 | +250 to +254 cents | -197 cents | 0.865 to 1.121 |
| 5 | +106 cents | -83 cents | 0.941 to 1.049 |

The swing is nearly symmetrical in **period**, not in cents.

**LFO delay** is a silent hold and then a linear fade-in:

![LFO delay](img/lfo-delay.png)

| Delay slider | Hold | Ramp | Full depth at | README (hold, ramp) |
| --- | --- | --- | --- | --- |
| 2.5 | 0.05 s | 0.07 s | 0.11 s | 0.064, 0.053 |
| 5 | 0.40 s | 0.22 s | 0.62 s | 0.85, 0.188 **(hold is wrong)** |
| 7.5 | 1.03 s | 0.55 s | 1.59 s | 1.2, 0.348 |
| 10 | 2.50 s | 1.32 s | 3.83 s | 2.786, 1 |

Uncertainty +-0.03 s. The hold is 1.8 to 1.9 times the ramp at sliders 5 to 10.

**PWM by LFO:** low time moves from 50.0 % to 31.2 % with PWM slider 5. The manual setting 5 gives 30.7 %. So the LFO moves between 50 % and the manual position. **PWM by envelope** is linear: `low = 0.50 - 0.46 * env` at slider 10 (narrowest 3.8 to 4.0 %), `0.50 - 0.21 * env` at slider 5. Fit error is below 0.7 % duty. [`Envelope/PWM/*`]

## 4. Envelope and VCA

### Attack

![attack](img/envelope-attack.png)

`gain(t) = T * (1 - exp(-t/tau))`, stop at 1, then decay. T = 1.75 (range 1.71 to 1.78 over 19 files; rms error 0.002). The file A = 2.5 gives 1.57, but its attack is only 34 ms, so I do not trust that one. Time to peak = 0.847 * tau for T = 1.75.

| Slider | tau | Time to peak | README |
| --- | --- | --- | --- |
| 0 | 0.5 ms | about 1-2 ms | 1 ms |
| 2.5 | 33 ms | 34 ms | 30 ms |
| 5 | 0.254 to 0.290 s | 0.214 to 0.248 s | 0.24 s |
| 7.5 | 0.778 s | 0.650 s | 0.65 s |
| 10 | 3.86 s | 3.25 s | 3.25 s |

The README table is good. Its formula `(1-exp(-x))/0.632` has T = 1.58, so it is up to 2 % of full level too high. The book formula in the same file is up to 8 % too high.

### Decay and release

![fall](img/envelope-fall.png)

The control voltage falls exponentially to zero. The VCA does not pass the last 2 %. One model fits everything from 0 to -68 dB with 0.15 to 0.31 dB rms error:

```
v(t)  = v0 * exp(-t/tau)
gain  = s * ln(1 + exp((v - th)/s)),   th = 0.020 (0.016..0.022),  s = 0.0025 (0.0021..0.0032)
```

| Slider | Decay tau | Release tau | Time from full level to -60 dB |
| --- | --- | --- | --- |
| 0 | 0.59 ms | 0.58 ms | 2 to 4 ms (limit of the method) |
| 2.5 | 29.8 ms | 29.6 ms | 0.12 s |
| 5 | 0.307 s | 0.303 (0.303 to 0.407) s | 1.2 s |
| 7.5 | 1.38 s | 1.01 s | 5.4 s decay, 3.9 s release |
| 10 | 5.39 s | 5.36 (5.10 to 5.36) s | 20.8 s |

- Decay and release follow the same law. The difference at 7.5 is a slider error.
- Silence comes near 4 tau, because the threshold cuts the tail. A plain exponential rings on too long.
- Sustain 10 gives 0.970 of the attack peak (5 files, 0.9699 to 0.9717). So there is a small step down after each attack, also at full sustain.
- Release during attack starts at once from the present level. [`Sus5Re10Attk10.wav`]
- Two sessions show a slightly different threshold (0.017 and 0.022). This can be another voice.

**README errors:**

| README | Fact |
| --- | --- |
| The decay table | It is a copy of the release table. All 8 values and the slope table are equal. Decay 7.5 was really 5.4 s, not 4.45 s |
| "Duration" | Not a property of the slider. It depends on the start level and the VCA threshold. Use tau |
| `exp(-3.5x) - exp(-3.5)` fit | It reaches zero at a fixed time. The real tail follows the model above |
| HPF corners | See section 6 |

### Gate mode

| Edge | Fit | Time |
| --- | --- | --- |
| Rise | tau 0.95 to 1.02 ms | 2.1 to 2.2 ms (10-90 %) |
| Fall | tau 2.5 to 2.7 ms to a target of -0.11, stop at 0 | silent after 5.9 to 6.3 ms |

These edges are soft. They have a different shape from the ADSR at 0 (tau 0.58 ms).

## 5. VCF

`H = 1 / ((1 + s/wp)^4 + k)`. `fp` is the corner of each pole. At k = 0 the level is -12 dB at fp and -3 dB at 0.435 fp.

![VCF response](img/vcf-response.png)

| File | Note | fp | -3 dB point | Error rms |
| --- | --- | --- | --- | --- |
| LPF=0 | 54.87 Hz | 12 Hz (from one harmonic, medium) | 5 Hz | - |
| LPF=2.5 | 54.87 | 61 to 67 Hz | 28 Hz | 1.1 dB |
| LPF=5 | 54.87 | 1270 Hz | 552 Hz | 0.29 dB |
| LPF=7.5 | 54.87 | 15,360 Hz | 6.7 kHz | 0.16 dB |
| LPF=10 | 54.87 | 37,300 Hz | 16 kHz | 0.02 dB |

- The slope is 24 dB/octave for more than 60 dB. Four equal poles are sufficient. Free feedback gives k = 0.00 to 0.09 at resonance 0.
- **Ceiling.** The cutoff stops at about 36.5 kHz with the slider at 10, and also with the envelope fully up. The extrapolated control value was 78 to 94 kHz. Use a limiter on the control.
- The 36.5 kHz is an *effective* value. It includes fixed lowpass poles after the VCF and in the interface. The real VCF ceiling is higher (note 02 finds about 70 kHz from the circuit). For sound it makes no difference: copy -1.25 dB at 10 kHz and -4.5 dB at 20 kHz once, not twice.

### Key follow

| KYBD | A2 | A4 | A6 |
| --- | --- | --- | --- |
| 0 | 1065 Hz | 1071 Hz | 1060 Hz |
| 10 | 443 Hz | 1747 Hz | 6486 Hz |

- Slope at 10: 0.99 octave per octave (A2 to A4) and 0.95 (A4 to A6). So it is a little below 1:1.
- Neutral note: MIDI 60.4, so C4.
- Slider 2.5 / 5 / 7.5 gives 0.29 / 0.46 / 0.77 of full depth. This is linear within the hand-setting error.

### Resonance

Only one series exists, and its cutoff (about 61 Hz) is next to the note (54.87 Hz). This is the worst case for analysis. The values come from a fit of a 4-stage tanh ladder to five files at the same time (rms error 6 dB over 30 harmonics; the fundamentals fit to 3 dB). Confidence: low to medium.

| Res | Feedback k (+-0.4) | Fundamental | H3 |
| --- | --- | --- | --- |
| 0 | 0.1 | -28.9 dBFS | -64.5 |
| 2.5 | 0.7 | -26.7 | -63.6 |
| 5 | 2.0 | -19.1 | -64.6 |
| 7.5 | 3.7 | -12.9 | -55.1 |
| 10 | 4.5 | -11.2 | -47.5 |

- Harmonics 4 to 6 rise by only 1.0 to 2.5 dB when resonance goes from 0 to 5. So the part far above the cutoff stays almost the same. At 10, H4 is 4 dB and H5 is 7 dB higher, which is distortion.
- k passes 4 between 7.5 and 10. The filter then oscillates, but it is locked to the note. No free oscillation line is visible. So the free frequency is not known.
- At res 10 the output sine is 0.55 p-p, 1.5 times the p-p of the open saw. This is the amplitude limit.
- The tanh scale of the fit is 0.6 of full scale. The mix test gave 0.71 to 0.79. Both are near 2 times the saw p-p.
- **Passband loss is not directly visible here.** There are no harmonics below the cutoff. It follows from the circuit, and the circuit's input path is confirmed by the rise of harmonics 4 to 7: see note 02, "Joint resonance fit" (`resonance_fit.py`). That fit also gives better k values than the table above: 0.4 / 1.8 / 3.2 at 2.5 / 5 / 7.5, rms 0.6 dB.

### Modulation

| LFO slider (freq 5) | Cutoff range | Octaves p-p |
| --- | --- | --- |
| 0 | 570-601 Hz (leak) | 0.08 |
| 2.5 | 449-757 Hz | 0.75 |
| 5 | 231-1446 Hz | 2.65 |
| 7.5 | 105-2938 Hz | 4.8 |
| 10 | 57-5181 Hz | 6.5 |

![VCF LFO](img/vcf-lfo.png)

Envelope depth. I fitted log2(cutoff) against the VCA gain in the same file:

| ENV slider | Octaves for a full envelope |
| --- | --- |
| +10 | 11.9, 11.9, 11.9, 12.6 |
| -10 | -12.2 |
| +5 | 5.2 (good file), 2.9 (poor file) |
| -5 | -3.5 |

![VCF envelope](img/vcf-envelope.png)

Bender, VCF depth 10, full left: 36.4 kHz falls to 7.4 kHz. The start value is above the ceiling, so the real depth is at least 2.3 octaves.

### Bender to DCO

| Depth | Left | Right |
| --- | --- | --- |
| 10 | -749 cents | +758 cents |
| 5 | -124 cents | +152 cents |
| 0 | 0.1 | 0.1 |

The depth slider is strongly non-linear (5 gives 17 to 20 % of the range). The fit error is below 0.02 cents.

## 6. HPF

![HPF](img/hpf.png)

| Position | Corner, one pole | Files | README |
| --- | --- | --- | --- |
| 0 | flat | 2 | flat |
| 1 | 251, 253 Hz | 2 | 154 **(wrong)** |
| 2 | 555, 555, 557 Hz | 3 | 339 **(wrong)** |
| 3 | 1176, 1180 Hz | 2 | 720 **(wrong)** |

The fit error is 0.013 to 0.03 dB. The README values come from a calculation. All three are too low by the same factor, 1.63 to 1.64. So the capacitors are right and the resistance is wrong. Passband gain is equal in all positions (within 0.12 dB).

## 7. Chorus

Method: the DCO is strictly periodic. With chorus on, each harmonic is `dry + wet * exp(-j w d(t))`. The vector draws a circle: the centre is dry, the radius is wet, the angle is the delay. A joint least-squares fit over 180 harmonics then separates dry and wet. The remainder is -31 to -32 dB.

![chorus delay](img/chorus-delay.png)

| Mode | Rate | Left delay | Right delay | Shape | L against R |
| --- | --- | --- | --- | --- | --- |
| I | 0.5135 Hz | 1.60 to 5.26 ms | 1.62 to 5.51 ms | sharp triangle, 48.5 % rise (L) | antiphase |
| II | 0.8633 Hz | 1.63 to 5.28 ms | 1.59 to 5.48 ms | same | antiphase |
| I+II | 9.749 Hz | 3.32 to 3.62 ms | 3.40 to 3.71 ms | almost a sine (H3 = 3 %) | **in phase** |

- The delays include the wet filters. Subtract about 0.10 to 0.14 ms for the pure BBD delay. Uncertainty of the centre: +-0.05 ms. Uncertainty of the swing: +-0.01 ms.
- **Delay is linear in the LFO voltage.** A clock that is linear in voltage would give a curve. The measured curvature is below 1 %.
- I and II have the same depth. Only the rate changes. The README is correct on rates and delays. The service-notes label "1 Hz" for I+II is wrong.
- Dry level does not change when the chorus goes on (below 0.02 dB).
- Wet level at low frequency: +2.80 dB (L) and +2.65 dB (R) against dry. The polarity is the same as dry.

![wet response](img/chorus-wet-response.png)

| Hz | 500 | 1k | 2k | 3k | 4k | 5k | 6k | 7k | 8k | 10k | 12k | 14k |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Wet re LF, dB | 0.0 | -0.2 | -0.9 | -2.0 | -3.3 | -4.9 | -6.7 | -8.7 | -11.2 | -18.1 | -27.8 | -38.5 |

-3 dB at 3.76 kHz. A 5-pole fit (0.27 dB rms up to 13 kHz): real pole 2569 Hz, pair 5040 Hz Q 0.934, pair 9107 Hz Q 2.10. This is a compact curve fit, not the circuit. Note 03 gives the circuit poles.

## 8. Voices

| Question | Result |
| --- | --- |
| Detune between voices | None. Same note means same N and same clock, so voices are phase locked |
| Phase between voices, unison mode | Fixed delays, not random. Resets at 0, 180, 289, 397, 506, 685 us (A2) and 0, 108, 217, 326, 484, 593 us (A4). The step is 108.6 us, and one or two steps are 50 to 72 us longer. This looks like the CPU write loop [INFERRED] |
| Level spread between voices | 0.37 to 0.46 dB between loudest and quietest |
| Same key pressed again in the release (one event, `Multinote 1`) | The **same voice** is used again. The saw phase continues (step below 0.002 cycle). The level rises from the release tail with no dip. The counter is not restarted |
| Phase at note start, A4, gate mode | Spread over the full cycle in 38 files. The DCO runs free (medium: the onset time is not exact) |
| Ten notes on six voices | The oldest notes are cut. One note of the first chord (F2) keeps ringing. This agrees with cyclic allocation [INFERRED] |

![unison](img/unison-saw.png)

The same-key result is different from a counter restart on every key press. The restart that unison mode shows happens when the CPU writes a *new* N.

## 9. Noise floor

![noise floor](img/noise-floor.png)

Reference: the saw is 0.36 p-p, so -19.7 dBFS RMS.

| State | 100 Hz-20 kHz, L / R | A-weighted, L / R |
| --- | --- | --- |
| Chorus off | -88.9 / -87.0 dBFS | -90.3 / -90.0 |
| Chorus I | -80.6 / -77.1 | -81.4 / -77.6 |
| Chorus II | -80.2 / -77.2 | -80.9 / -77.8 |
| Chorus I+II | -78.8 / -78.9 | -79.4 / -79.6 |

- Chorus adds 8 to 12 dB of hiss. It has a broad maximum near 7 kHz.
- Mains is 50 Hz. Lines: 50 Hz -103, 100 Hz -110, 150 Hz -106, 250 Hz -104 dBFS (L, chorus off). With chorus on, 100 Hz rises to about -89 dBFS.
- There are steady tones with no key pressed: 1254 Hz (-99 dBFS), 2509, 2176, 10958, 13466 Hz (-103 to -107). They look like CPU scan noise [INFERRED]. There is also bleed from idle DCOs near -108 dBFS (440, 879 Hz).
- With chorus on there is a rumble below 20 Hz at -60 to -75 dBFS before the note. In I+II it is at the LFO rate. It can also be a switching transient.

## 10. Conflicts with the other notes

| Item | Here | Other note | I believe |
| --- | --- | --- | --- |
| HPF corners | 251 / 555 / 1178 Hz | README 154 / 339 / 720 Hz. Note 03: 235 / 516 / 1098 Hz nominal from the circuit, and 251 / 554 / 1172 Hz measured | This unit: the measured values. A nominal unit: the circuit values. The README used the wrong resistance |
| VCF ceiling | 36.5 kHz effective | Note 02: about 70 kHz in the VCF | Both. Here the fixed output poles are included. Do not apply both |
| VCF freq 2.5 | 61 to 67 Hz, and 90 Hz from the envelope files | Note 02 law: 169 Hz | Open. The slider error can cause it, but three files are all lower than the law |
| DCO clock | 1.893 MHz | Note 01: 1.90281 MHz when calibrated | Both. This unit was 9 cents flat |
| Attack target | 1.75 x peak | Note 02: 1.8 | Inside the method error. The circuit value is fine |
| Gate attack tau | 0.95 to 1.02 ms | Note 02: 0.84 ms [CALC] | The measurement is an upper limit, because it uses a window of some periods |
| LFO delay 5, hold | 0.40 s | README: 0.85 s | 0.40 s. Note 01 agrees |
| Chorus delay centre | 3.43 / 3.56 ms with filters | Note 03: 3.27 / 3.39 ms BBD only | Both. The difference is the filter delay |
| Wet level | +2.80 / +2.65 dB | Note 03: +2.85 / +2.70 dB | Same within 0.05 dB |

## 11. Uncertainty

| Quantity | Estimate | Basis |
| --- | --- | --- |
| Frequency ratios in one file | 0.2 ppm | chord fit |
| Absolute frequency | 50 ppm | recorder clock not known |
| Level ratios in one session | 0.05 dB | repeat files |
| Fixed corners (HPF, coupling, noise pole) | 1 to 2 % | several files agree |
| VCF cutoff, harmonics on both sides | 2 % | model error 0.2 dB |
| VCF cutoff under modulation | 5 %, 20 % below 100 Hz | few harmonics above the noise |
| tau of decay and release | 2 % | fit; about 5 % when you change the fit range |
| Any value against slider number | 20 % to 2.6 : 1 | section "Read this first" |
| This unit against other units | not known | one unit |

## 12. What these recordings can NOT tell us

1. **Slider laws.** There are five hand-set points at most, with large errors.
2. **Resonance**: free oscillation frequency, level against cutoff, and Q at normal cutoffs. All files have the cutoff on the note. Passband loss is only indirect (note 02).
3. Resonance together with key follow. So the oscillation tuning is unknown.
4. VCF behaviour above 20 kHz, and its true ceiling.
5. Saturation: filter against VCA. No file drives the filter at a low cutoff with all sources.
6. Saw reset time, glitches above 20 kHz, and the split between synth and interface highpass.
7. Counter values for 45 of the 61 keys at 8'. The formula in section 2 gives +-0.6 cents.
8. Key-to-sound delay. There is no key signal in the audio.
9. Voice allocation order and stealing rules. The press order in the chords is unknown.
10. LFO in manual trigger mode, LFO phase at note start, and LFO rate at slider 0.
11. Bender travel curve. Only the end stops were recorded.
12. VCF bender range up, because the cutoff was already at its ceiling.
13. Arpeggiator, hold, key transpose, memory steps (DAC stepping), headphone output.
14. Chorus at other input levels: BBD distortion, aliasing and noise against signal. Chorus switching time.
15. Temperature effects, unit-to-unit spread, condition and calibration of this unit. Its tuning was about 9 cents below the 442 Hz factory value.

## Open questions / needs real hardware

| Test | Settings | Solves |
| --- | --- | --- |
| Resonance sweep with noise source | freq 5, res 0, 2, 4, 6, 7, 8, 9, 10, noise 10 only, 20 s each | k law, passband loss, Q |
| Self-oscillation | no sources, res 10, freq in 1-unit steps, KYBD 0 and 10 | cutoff law, oscillation level, key tracking |
| Filter drive | saw, then all sources, freq 4, res 0 and 5, VCA level -5 | VCF against VCA saturation |
| Chromatic scale | one voice, 61 keys, saw | full counter table |
| Slider steps through memory | write patches with known slider values through the tape interface | exact slider laws without hand error |
| LFO | rate 0, 60 s; manual trigger; delay 10 | LFO limits and phase |
| Two notes, same key and new key | saw, two-channel recording with the key contact | latency, counter restart |
