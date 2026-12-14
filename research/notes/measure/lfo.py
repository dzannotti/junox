import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *

repo, out, img = args()
plt = plots()
REF = 439.6


def fit_series(t, y, rates, orders=5):
    def solve(v):
        B = np.c_[np.ones(len(t)), *[g(2 * np.pi * v * j * t) for j in range(1, orders + 1) for g in (np.cos, np.sin)]]
        s = np.linalg.lstsq(B, y, rcond=None)[0]
        return np.std(y - B @ s), s

    v = rates[np.argmin([solve(r)[0] for r in rates])]
    fine = np.linspace(v * 0.98, v * 1.02, 161)
    v = fine[np.argmin([solve(r)[0] for r in fine])]
    s = solve(v)[1]
    a = [float(np.hypot(s[2 * j - 1], s[2 * j])) for j in range(1, orders + 1)]
    return float(v), float(s[0]), a


def pitch_track(rel):
    x, sr = load(repo, rel)
    a, b = note_region(x, sr)
    width = 0.01 if re.search("Rate 10|Rate 7|Delay", rel) else 0.02
    t, f, _ = inst_freq(x, sr, REF, 1, width=width)
    keep = (t > a / sr + 0.03) & (t < b / sr - 0.03)
    return t[keep] - a / sr, f[keep]


RATE_HINT = {"Rate 2.5": 0.85, "Rate 5": 3.4, "Rate 7.5": 11.6, "Rate 10": 22, "Delay": 21.9, "DCOmod": 1.07}
pitch_rows, tracks = [], {}
for rel in wavs(repo, "LFO/Rate/*.wav") + wavs(repo, "LFO/Pitch*/*.wav"):
    t, f = pitch_track(rel)
    c = cents(f, REF)
    tracks[rel] = (t, c)
    if re.search("Rate 0|DCOmod 0", rel):
        slope = np.polyfit(t, c, 1)[0]
        pitch_rows.append(dict(file=rel, rate_hz=None, first_cents=float(np.median(c[:50])), last_cents=float(np.median(c[-50:])), slope_cents_per_s=float(slope)))
        print(pitch_rows[-1])
        continue
    hint = next(v for k, v in RATE_HINT.items() if k in rel)
    rate, mean, a = fit_series(t, c, np.linspace(0.85, 1.15, 121) * hint)
    hi, lo = np.percentile(c, [99.7, 0.3])
    pitch_rows.append(dict(file=rel, rate_hz=rate, mean_cents=mean, max_cents=hi, min_cents=lo, half_range_cents=(hi - lo) / 2,
                           fundamental_cents=a[0], harmonic_ratios_1_to_5=[v / a[0] for v in a],
                           period_ratio_min=2 ** (-hi / 1200), period_ratio_max=2 ** (-lo / 1200)))
    print(pitch_rows[-1])

delay_rows = []
fig, ax = plt.subplots(figsize=(9, 4))
for rel, color in zip(("2.5", "5", "7.5", "10"), SERIES):
    rel = f"LFO/Delay/Juno 60 LFO Delay {rel}.wav"
    t, f = pitch_track(rel)
    c = cents(f, REF)
    rate, _, _ = fit_series(t[-1200:], c[-1200:], np.linspace(20, 24, 161))
    n = int(1000 / rate)
    depth = np.array([np.ptp(c[i : i + n]) for i in range(0, len(c) - n, 2)])
    td = t[: len(c) - n : 2] + n / 2000
    full = np.median(depth[-200:])
    end = np.argmax(depth > 0.97 * full)
    use = (depth > 0.15 * full) & (depth < 0.85 * full) & (np.arange(len(depth)) <= end)
    slope, icpt = np.polyfit(td[use], depth[use] / full, 1)
    start, stop = -icpt / slope, (1 - icpt) / slope
    residual = float(np.std(depth[use] / full - slope * td[use] - icpt))
    blur = n / 1000
    delay_rows.append(dict(file=rel, rate_hz=rate, silent_hold_s=start, ramp_s=stop - start, full_depth_at_s=stop, linear_fit_rms=residual, time_resolution_s=blur))
    print(delay_rows[-1])
    ax.plot(td, depth / full, color=color, label=f"slider {rel.split()[-1][:-4]}: hold {start:.2f} s, ramp {stop - start:.2f} s")
ax.set(xlabel="seconds after note start", ylabel="vibrato depth / full depth", title="LFO delay: silent hold, then a linear fade-in")
ax.legend(loc="lower right")
fig.savefig(os.path.join(img, "lfo-delay.png"))
plt.close(fig)

pwm_rows = []
fig, ax = plt.subplots(1, 2, figsize=(12, 3.8))
for rel in wavs(repo, "LFO/Pulse*/*.wav"):
    x, sr = load(repo, rel)
    a, b = note_region(x, sr, 0.02)
    d = low_duty(x[a + int(0.02 * sr) : b - int(0.005 * sr)], sr, REF)
    t, y = d.T
    rate, mean, amp = fit_series(t, y, np.linspace(0.55, 0.7, 61))
    row = dict(file=rel, low_duty_min=float(np.percentile(y, 0.2)), low_duty_max=float(np.percentile(y, 99.8)), low_duty_mean=mean)
    if "man" not in rel:
        row.update(rate_hz=rate, harmonic_ratios_1_to_5=[v / amp[0] for v in amp])
    pwm_rows.append(row)
    print(row)
    if "PWM 5 LFO Mod 5" in rel:
        ax[0].plot(t, y * 100, color=BLUE)
ax[0].set(xlabel="s", ylabel="low part of pulse, % of period", title="PWM by LFO (slider 5): a clean triangle, 50 % to 31 %")
t, c = tracks["LFO/PitchModulation/Juno 60 LFO 2.1 DCOmod 10.wav"]
ax[1].plot(t, c, color=BLUE)
ax[1].set(xlabel="s", ylabel="cents", title="DCO by LFO (slider 10): rounded, not symmetric")
fig.savefig(os.path.join(img, "lfo-shapes.png"))
plt.close(fig)

bend = []
for rel in wavs(repo, "Controllers/PitchBend/*.wav"):
    x, sr = load(repo, rel)
    a, b = steady(x, sr)
    f, _, err = pitch(x[a:b], sr, coarse_f0(x[a:b], sr, 200, 1000))
    bend.append(dict(file=rel, freq_hz=f, fit_error_hz=err))
centre = np.median([r["freq_hz"] for r in bend if "Mid" in r["file"]])
for r in bend:
    r["cents_from_centre"] = cents(r["freq_hz"], centre)
    print(r)

pwm_envelope_rows = []
for rel in wavs(repo, "Envelope/PWM/*.wav"):
    x, sr = load(repo, rel)
    duty = low_duty(x, sr, REF)
    n = int(round(sr / REF))
    blocks = x[: len(x) // n * n].reshape(-1, n)
    swing = np.interp(duty[:, 0], (np.arange(len(blocks)) + 0.5) * n / sr, np.percentile(blocks, 98, 1) - np.percentile(blocks, 2, 1))
    level = swing / swing.max()
    ok = level > 0.15
    slope, rest = np.polyfit(level[ok], duty[ok, 1], 1)
    pwm_envelope_rows.append(dict(file=rel, low_duty_min=float(np.percentile(duty[ok, 1], 0.2)), low_duty_at_zero_envelope=float(rest), low_duty_change_for_full_envelope=float(slope), fit_rms=float(np.std(duty[ok, 1] - slope * level[ok] - rest))))
    print(pwm_envelope_rows[-1])

save(out, "lfo", dict(
    pwm_by_envelope=pwm_envelope_rows,
    notes="Slider 2.1 gave 1.07 Hz in the pitch set and 0.62 Hz in the PWM set: slider positions are not repeatable. Harmonic ratios of an ideal triangle are 1, 0, 0.111, 0, 0.040. Tracking window is 10 ms (rates above 7 Hz) or 20 ms, which lowers harmonics of fast LFO settings.",
    pitch=pitch_rows, delay=delay_rows, pwm=pwm_rows, pitch_bend=bend))
