# 06 - Factory patches: tape decode and full-patch comparison

## 1. Tape format

Decoded from the factory cassette audio (https://sunshine-jones.com/roland-factory-data-cassettes/) with `measure/factory_tape.py`.

- FSK, about 340 baud. A mark bit is 7 cycles near 2370 Hz, a space bit is 4 cycles near 1340 Hz.
- Word: 1 start bit (space), 8 data bits (LSB first), 2 stop bits.
- Bank: one header word (128), then 64 records of 18 bytes: record number, 16 data bytes, checksum. The sum of the 18 bytes is 0 modulo 256. All 128 records pass.
- Records 0-55 are patches. The 16 bytes are VCF ENV, VCF LFO, KYBD, VCA LEVEL, A, R, D, S, FREQ, NOISE, SUB, RES, PWM, LFO RATE, DCO LFO, LFO DELAY (inverted).
- Records 56-63 hold two switch bytes for each patch.

| Byte | Bits |
|---|---|
| 1 | 0: ENV polarity negative. 1-2: PWM source (0 LFO, 1 manual, 2 ENV). 3-4: HPF (0 = panel 1, 1 = panel 0, 2, 3). 5: VCA ENV. 7: LFO trigger manual |
| 2 | 0: chorus I. 1: pulse. 2: saw. 3: sub. 4: chorus II. 5: chorus off |

The tape does not store the range. Bank A ranges come from the owner's manual. **Bank B ranges are unknown and set to 8'.** Searched without result: the 2019 junox (all branches; its early patch file is Juno-106 data), its fork, KR-106 (also defaults to 8'), the owner's manual and the vintagesynth.com thread. Two gearspace threads could not be read. LFO trigger manual is decoded, but the engine does not have it yet.

## 2. Full-patch comparison

Reference: 66 recordings of factory patches from https://www.synthmania.com/juno-60.htm (MP3, a different Juno-60, no licence stated; local use only, in `research/references`). No engine value was fitted to these files.

`measure/factory_compare.py` takes the first chord of each recording, searches for the keys (36-96, equal level, at most 6), and compares the long-window FFT of both signals partial by partial up to 10 kHz, after one common gain. Both channels are averaged to mono first.

A recording is usable if the keys explain more than 70 % of its energy, it has 10 or more partials and the tuning search converges: 38 of 64 (2 more are too short).

| Usable recordings | Median partial error | Partial rms |
|---|---|---|
| Correct patch | 2.3 dB | 3.7 dB |
| Wrong patch, same key search (3 for each recording) | 8.3 dB | 13.1 dB |

- The correct patch is nearer than all three wrong patches in 34 of 38.
- The keys are chosen to fit, so these errors are somewhat optimistic. The wrong-patch row shows how much the search alone can hide.
- Common error by octave (median): -0.9, -2.2, -0.3, -1.8, -0.1, -0.2, +0.1, +1.6 dB from 60 Hz to 7.7 kHz. There is no large common tilt. The small deficit at 120 and 480 Hz and the excess above 7 kHz are not explained: unit, recording chain, MP3 and engine are all possible.
- Worst usable rows, not explained: Harmonica, Clavichord 1 and 2, Organ 1, Space Sound 2, Bass 2.
- Patches that are mostly noise or self-oscillation do not have partials at the key harmonics, so this method cannot judge them. They need a track of the ringing pitch over time.

Other results:

- Chorus state: 65 of 66 agree with the tape. B36 uses I+II, where both channels sweep together, so equal channels are correct.
- **Bug found:** patches with no oscillator and no noise were silent, because the filter started from exact zero. Fixed with thermal noise, and the filter of an idle voice now continues to ring.
- **Suspect: VCF ENV depth.** Trumpet and Brass are too bright at high harmonics in the new engine. In a test variant, VCF ENV 8.5 (printed chart) instead of 9.1 (tape) lowers the Trumpet error from 1.8 to 0.1 dB and Brass from 1.4 to 0.2 dB. That is about 0.8 octave of peak cutoff. Either that unit has less depth, or the engine has too much. The target-unit recordings must decide.
- Short decays (code 130) are about 1.3 to 2 times slower on that unit than on our target unit. This is unit spread. The engine follows the target unit.

## 3. Laws confirmed by the tape

- The loaded-pot calculation for A, D and R gives the factory bytes within 16 codes of 255 (about half a slider step), without fitting.
- LFO rate: `f = 22.1 * 0.18 * ln(1 + exp((V - 0.735) / 0.18)) / 4.265`. It hits the five measured rates within 0.4 %, and the codes agree with the tape at sliders 3 to 5.

## 4. Do not use

The audio in the bonedo.de "Roland Juno-60 Test" is the Roland Cloud plug-in, not hardware.
