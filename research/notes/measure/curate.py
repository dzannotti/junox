import os
import shutil
import sys

import numpy as np
import soundfile as sf

FILES = [
    ("dco/saw-a1-55hz.flac", "DCO/Sawtooth/Juno 60 Saw8veDwnLoA.wav", "Saw, octave switch Down", "A1, 2 s", "Ideal saw shape, coupling-capacitor curve, tuning of the lowest A", "54.890 Hz, -3.5 cents; pp 0.353; two 6.55 Hz highpass poles"),
    ("dco/saw-a4-440hz.flac", "DCO/Sawtooth/Juno 60 Saw8veMidMidA.wav", "Saw", "A4, 2 s", "Reference saw level and full-open bandwidth", "439.751 Hz; pp 0.360; four poles near 36.6 kHz (-4.5 dB at 20 kHz)"),
    ("dco/saw-a7-3520hz.flac", "DCO/Sawtooth/Juno 60 Saw8veUpHiA.wav", "Saw, octave switch Up", "A7, 2 s", "Top note, alias check, level tracking", "3518.73 Hz, -0.6 cents; pp 0.350"),
    ("dco/pulse-a4-pwm-0.flac", "DCO/PWM/Juno 60 PWMMod0.wav", "Pulse, PWM manual 0", "A4, 2 s", "Widest pulse is not exactly 50 %", "low part 50.4 %; pp 0.342"),
    ("dco/pulse-a4-pwm-5.flac", "DCO/PWM/Juno 60 PWMMod5.wav", "Pulse, PWM manual 5", "A4, 2 s", "PWM slider law", "low part 30.7 %"),
    ("dco/pulse-a4-pwm-10.flac", "DCO/PWM/Juno 60 PWMMod10.wav", "Pulse, PWM manual 10", "A4, 2 s", "Narrowest pulse still sounds", "low part 5.2 %"),
    ("dco/sub-a4-level-10.flac", "DCO/Sub/Juno 60 Sub=10.wav", "Sub 10 only", "A4, 2 s", "Sub is a 50 % square one octave down", "219.858 Hz; pp 0.325 (-0.9 dB re saw)"),
    ("dco/noise-level-10.flac", "DCO/Noise/Juno 60 Noise=10.wav", "Noise 10 only", "A4, 2 s", "Noise level and colour", "RMS 0.0692; one pole at 4.65 kHz"),
    ("dco/mix-pulse-saw-a4.flac", "DCO/Mixdown/Juno 60 Pse+Saw.wav", "Pulse + saw", "A4, 2 s", "Phase relation and soft compression", "pulse falls at the saw reset; soft compression, tanh scale 0.75 FS"),
    ("dco/mix-pulse-saw-sub10-a4.flac", "DCO/Mixdown/Juno 60 P+S+Sub=10.wav", "Pulse + saw + sub 10", "A4, 2 s", "Sub toggles at mid-cycle, summing nonlinearity", "sub edges at 0.4985 T; tanh scale about 0.75 FS"),
    ("vca/level-slider-minus-5.flac", "DCO/Mixdown/Juno 60 VCA=-5.wav", "Pulse + saw, VCA level -5", "A4, 2 s", "VCA level range", "-9.2 dB re slider 0"),
    ("hpf/position-0-a2.flac", "Filter/HPF/Juno 60 HPF=0 LowA.wav", "Saw, HPF 0", "A2, 2 s", "Reference for the HPF set", "flat; passband -9.10 dB"),
    ("hpf/position-1-a2.flac", "Filter/HPF/Juno 60 HPF=1 LowA.wav", "Saw, HPF 1", "A2, 2 s", "HPF corner", "one pole, 251 Hz"),
    ("hpf/position-2-a2.flac", "Filter/HPF/Juno 60 HPF=2 LowA.wav", "Saw, HPF 2", "A2, 2 s", "HPF corner", "one pole, 555 Hz"),
    ("hpf/position-3-a2.flac", "Filter/HPF/Juno 60 HPF=3 LowA.wav", "Saw, HPF 3", "A2, 2 s", "HPF corner", "one pole, 1176 Hz"),
    ("vcf/cutoff-2-5-a1.flac", "Filter/VCF/Juno 60 LPF=2.5.wav", "Saw, VCF freq 2.5, octave Down", "A1 (not A2), 2 s", "Low cutoff", "pole 61-67 Hz"),
    ("vcf/cutoff-5-a1.flac", "Filter/VCF/Juno 60 LPF=5.wav", "Saw, VCF freq 5, octave Down", "A1 (not A2), 2 s", "4-pole slope over 60 dB", "pole 1270 Hz; fit error 0.3 dB"),
    ("vcf/cutoff-7-5-a1.flac", "Filter/VCF/Juno 60 LPF=7.5.wav", "Saw, VCF freq 7.5, octave Down", "A1 (not A2), 2 s", "Cutoff in the audio band top", "pole 15.4 kHz"),
    ("vcf/resonance-5-cutoff-2-5-a1.flac", "Filter/VCF/Juno 60 LPF2.5 Res=5.wav", "Saw, freq 2.5, res 5, octave Down", "A1 (not A2), 2 s", "Resonance law", "k about 2.0; fundamental -19.1 dB"),
    ("vcf/resonance-7-5-cutoff-2-5-a1.flac", "Filter/VCF/Juno 60 LPF2.5 Res=7.5.wav", "Saw, freq 2.5, res 7.5, octave Down", "A1 (not A2), 2 s", "Resonance with saturation", "k about 3.7; fundamental -12.9 dB"),
    ("vcf/resonance-10-cutoff-2-5-a1.flac", "Filter/VCF/Juno 60 LPF2.5 Res=10.wav", "Saw, freq 2.5, res 10, octave Down", "A1 (not A2), 2 s", "Oscillation level limit, locked to the note", "k about 4.5; fundamental -11.2 dB, H3 -47.5 dB"),
    ("vcf/key-follow-10-a2.flac", "Filter/VCF/Juno 60 KeyT=10 LowA.wav", "Saw, freq about 5, KYBD 10", "A2, 2 s", "Key follow", "pole 443 Hz"),
    ("vcf/key-follow-10-a6.flac", "Filter/VCF/Juno 60 KeyT=10 HiA.wav", "Saw, freq about 5, KYBD 10", "A6, 2 s", "Key follow, upper end", "pole 6490 Hz; 0.97 oct/oct overall"),
    ("vcf/lfo-depth-5.flac", "LFO/FilterModulation/Juno 60 Filter Freq=5 LFO Mod 5 .wav", "Pulse, freq 5, VCF LFO 5", "A4, 2 s", "LFO to cutoff", "231-1446 Hz, 2.6 octaves"),
    ("vcf/envelope-positive-10.flac", "Envelope/LPF/Juno 60 LPF2.5Env=10.wav", "Pulse, freq 2.5, ENV +10, ADSR 5, VCA env", "A4, 4 s", "Envelope to cutoff, cutoff ceiling", "11.9 octaves for a full envelope; ceiling 36.5 kHz"),
    ("vcf/envelope-negative-5.flac", "Envelope/LPF/Juno 60 LPF10NegEnv=5.wav", "Pulse, freq 10, ENV -5, ADSR 5, VCA env", "A4, 4 s", "Inverted envelope", "-3.5 octaves for a full envelope"),
    ("envelope/attack-0-decay-5-sustain-5.flac", "Envelope/Attack/Juno 60 Attk=0.wav", "Pulse, A0 D5 S5 R5, VCA env", "A4, 4 s", "Fastest attack", "tau 0.5 ms"),
    ("envelope/attack-10.flac", "Envelope/Attack/Juno 60 Attk=10.wav", "Pulse, A10 D5 S5 R5, VCA env", "A4, 4 s", "Attack shape", "target 1.76 x peak, tau 3.86 s, 3.25 s to peak"),
    ("envelope/decay-7-5-sustain-0.flac", "Envelope/Decay/Juno 60 Sus0Dcy=7.5.wav", "Pulse, A5 D7.5 S0 R5, VCA env", "A4, 8 s", "Decay shape and VCA tail", "tau 1.38 s; -60 dB after 5.4 s"),
    ("envelope/release-0-sustain-10.flac", "Envelope/Release/Juno 60 Sus10DRel=0.wav", "Pulse, A5 D5 S10 R0, VCA env", "A4, 3 s", "Fastest release", "tau 0.58 ms"),
    ("envelope/release-5-sustain-10.flac", "Envelope/Release/Juno 60 Sus10Rel=5.wav", "Pulse, A5 D5 S10 R5, VCA env", "A4, 3 s", "Release shape", "tau 0.303 s; -60 dB after 1.18 s"),
    ("envelope/release-10-sustain-10.flac", "Envelope/Release/Juno 60 Sus10Rel=10.wav", "Pulse, A5 D5 S10 R10, VCA env", "A4, 3 s", "Longest release", "tau 5.36 s; -60 dB after 20.8 s"),
    ("lfo/rate-2-5-dco-depth-10.flac", "LFO/Rate/Juno 60 LFO mod Rate 2.5.wav", "Pulse, LFO rate 2.5, DCO LFO 10", "A4, 2 s", "Vibrato depth and shape", "0.845 Hz; +253/-197 cents"),
    ("lfo/rate-10-dco-depth-10.flac", "LFO/Rate/Juno 60 LFO mod Rate 10.wav", "Pulse, LFO rate 10, DCO LFO 10", "A4, 2 s", "Fastest LFO", "22.1 Hz"),
    ("lfo/delay-10.flac", "LFO/Delay/Juno 60 LFO Delay 10.wav", "Pulse, LFO rate 10, delay 10, DCO LFO 10", "A4, 5 s", "Delay is hold + linear ramp", "hold 2.50 s, ramp 1.32 s"),
    ("lfo/pwm-lfo-depth-5.flac", "LFO/PulseWidthModulation/Juno 60LFO rate=2.1 PWM 5 LFO Mod 5.wav", "Pulse, PWM switch LFO, PWM 5", "A4, 2 s", "LFO is a triangle; PWM sweep range", "50.0 % to 31.2 %; 0.62 Hz"),
    ("lfo/pwm-envelope-10.flac", "Envelope/PWM/Juno 60 PWM=10.wav", "Pulse, PWM switch ENV, PWM 10, ADSR 5, VCA env", "A4, 4 s", "PWM by envelope", "low part = 0.50 - 0.46 x envelope; narrowest 4.0 %"),
    ("chorus/saw-a2-off.flac", "Chorus/Juno 60 SawChorus0.wav", "Saw, chorus off", "A2, 4 s", "Dry reference", "109.784 Hz"),
    ("chorus/saw-a2-chorus-1.flac", "Chorus/Juno 60 SawChorus1.wav", "Saw, chorus I", "A2, 4 s", "Delay sweep, wet level, wet bandwidth", "0.513 Hz; 1.60-5.26 ms L, 1.62-5.51 ms R; wet +2.7 dB"),
    ("chorus/saw-a2-chorus-2.flac", "Chorus/Juno 60 SawChorus2.wav", "Saw, chorus II", "A2, 4 s", "Same sweep, faster", "0.863 Hz; same delays"),
    ("chorus/saw-a2-chorus-1-2.flac", "Chorus/Juno 60 SawChorus1+2.wav", "Saw, chorus I + II", "A2, 4 s", "Small in-phase sweep", "9.749 Hz; 3.32-3.62 ms L, 3.40-3.71 ms R"),
    ("voices/five-note-chords.flac", "Controllers/VoiceAllocation/Juno 60 Multinote 5.wav", "Pulse, R10, VCA env", "C2 D2 E2 F2 G2, then F2 B4 C5 D5 E5 F5", "DCO counter table, voice reuse", "clock 1892748 Hz, counts 21721 3837 3621 3225 2873 2712"),
    ("voices/same-key-twice.flac", "Controllers/VoiceAllocation/Juno 60 Multinote 1.wav", "Pulse, R10, VCA env", "A2 twice", "Same key uses the same voice, no phase reset", "phase step below 0.002 cycle; level rises from the release tail with no dip"),
    ("voices/unison-saw-a2.flac", "Unison/Saw LoA.wav", "Saw, service unison mode", "A2, 2 s", "Voice spread", "six resets over 685 us; 0.46 dB level spread"),
    ("modulation/bender-dco-10-left.flac", "Controllers/PitchBend/Juno 60 DCO Bend 10 Left.wav", "Pulse, DCO bend 10, bender left", "A4, 2 s", "Bender range", "-749 cents (right: +758)"),
]

repo, dest = sys.argv[1:3]
rows, total = [], 0
for name, source, panel, note, proves, numbers in FILES:
    src = os.path.join(repo, source)
    info = sf.info(src)
    audio, rate = sf.read(src, dtype="int32", always_2d=True)
    path = os.path.join(dest, name)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    sf.write(path, audio, rate, subtype=info.subtype, format="FLAC")
    back, back_rate = sf.read(path, dtype="int32", always_2d=True)
    if back_rate != rate or not np.array_equal(back, audio) or sf.info(path).subtype != info.subtype:
        raise SystemExit(f"round trip failed: {name}")
    total += os.path.getsize(path)
    rows.append(f"| `{name}` | `{source}` | {panel} | {note} | {proves} | {numbers} |")
shutil.copyfile(os.path.join(repo, "MIT-LICENSE.md"), os.path.join(dest, "LICENSE.md"))
with open(os.path.join(dest, "README.md"), "w") as fh:
    fh.write(f"""# Juno-60 hardware reference set

{len(rows)} recordings of one real Roland Juno-60, {total / 1e6:.1f} MB. Copyright (c) 2015 Andy Harman and Pendragon Software Limited, MIT licence (see `LICENSE.md`). Source: https://github.com/pendragon-andyh/Juno60 at commit beab865.

Format: FLAC, 44.1 kHz, 24 bit, stereo. Each file holds exactly the same samples as the source WAV. `curate.py` compares them after writing.

Base setting, unless the table says otherwise: LFO rate 0, pulse or saw only, PWM 0, sub 0, noise 0, HPF 0, VCF frequency 10, resonance 0, no VCF modulation, VCA = GATE, VCA level 0, chorus off, octave switch middle.

Rules for use:

- Slider positions were set by hand. Do not treat them as exact. Use the measured numbers.
- Levels compare inside one function folder. The recording level is the same in almost all files (saw peak-to-peak near 0.36 of full scale = +-1). The unison files used a lower Volume setting (one voice is about 15 dB lower).
- The `vcf/cutoff-*` and `vcf/resonance-*` files sound at 55 Hz. The test plan says "lowest A" (110 Hz), but the octave switch stayed at Down.
- Files end in digital silence (DAW padding). Ignore the zeros when you measure noise.
- The note starts 0 to 4.1 s after the start of the file.
- Method, uncertainty and limits: `../../notes/04-measurements.md`. All numbers: `../../notes/measurements.json`.

| File | Source file | Panel setting (differences from base) | Note | What it proves | Key measured numbers |
| --- | --- | --- | --- | --- | --- |
""" + "\n".join(rows) + "\n")
print(len(rows), "files,", round(total / 1e6, 1), "MB, all round trips exact")
