import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from scipy.optimize import least_squares

repo, out, img = args()
plt = plots()
F0 = 439.7
D, R, A = "Envelope/Decay/Juno 60 ", "Envelope/Release/Juno 60 ", "Envelope/Attack/Juno 60 "
PEAK = 0.2135


def gain_curve(rel, periods=2):
    x, sr = load(repo, rel)
    return envelope(x, sr, F0, periods=periods) / PEAK, sr


def vca(control, threshold, knee):
    return knee * np.logaddexp(0, (control - threshold) / knee)


attacks = []
fig, ax = plt.subplots(figsize=(8, 4))
for rel in wavs(repo, "Envelope/Attack/*.wav") + wavs(repo, "Envelope/Decay/*.wav") + wavs(repo, "Envelope/Release/*.wav"):
    if "Attk10" in rel or "Attk=0" in rel:
        continue
    e, sr = gain_curve(rel, 1 if "2.5" in rel and "Attk" in rel else 2)
    e = e / np.percentile(e, 99.99)
    t = np.arange(len(e)) / sr
    on = np.flatnonzero(e > 0.004)[0]
    top = on + np.argmax(e[on : on + int(4 * sr)] > 0.993)
    m = np.arange(on, top)
    m = m[(e[m] > 0.04) & (e[m] < 0.98)]
    m = m[:: max(1, len(m) // 2000)]
    best = min((least_squares(lambda p: p[0] * (1 - np.exp(-(t[m] - p[1]) / p[2])) - e[m], [T, t[on], (top - on) / sr * q]) for T in (1.3, 2.5) for q in (0.5, 2)), key=lambda o: o.cost)
    target, start, tau = best.x
    rise = -tau * np.log(1 - 1 / target)
    attacks.append(dict(file=rel, target_over_peak=target, tau_s=tau, time_to_peak_s=rise, rms=float(np.std(best.fun))))
    print(attacks[-1])
    if "Attk=10" in rel:
        ax.plot(t[on:top:200] - start, e[on:top:200], color=BLUE, lw=4, alpha=0.4, label="measured, slider 10")
        g = np.linspace(0, rise, 200)
        ax.plot(g, target * (1 - np.exp(-g / tau)), color=ORANGE, label=f"{target:.2f} (1 - exp(-t / {tau:.2f} s))")
        ax.plot(g, (1 - np.exp(-g / rise)) / 0.632, color=AQUA, lw=1, ls="--", label="README formula")
ax.set(xlabel="s", ylabel="VCA gain / peak", title="Attack: exponential to 1.75 x peak, cut off at the peak")
ax.legend(loc="lower right")
fig.savefig(os.path.join(img, "envelope-attack.png"))
plt.close(fig)

JOBS = [
    (D + "Sus0Dcy=2.5", "decay", 2.5, None), (D + "Sus0Dcy=5", "decay", 5, None), (D + "Sus0Dcy=7.5", "decay", 7.5, None), (D + "Sus0Dcy=10", "decay", 10, 22.4),
    (R + "Sus10DRel=2.5", "release", 2.5, 4.7), (R + "Sus10Rel=5", "release", 5, 5.3), (R + "Sus10Rel=7.5", "release", 7.5, 5.3), (R + "Sus10Rel=10", "release", 10, 5.6),
    (R + "Sus5Rel=5", "release", 5, 4.3), (R + "Sus5Rel=10", "release", 10, 4.9), (R + "Sus5Re10Attk10", "release", 10, None), (D + "Sus5Dcy=0", "release", 5, 7.9), (A + "Attk=0", "release", 5, 5.9)]
falls, shown = [], []
for rel, kind, slider, mark in JOBS:
    e, sr = gain_curve(rel + ".wav")
    t = np.arange(len(e)) / sr
    last = len(e) - int(0.6 * sr)
    if mark is None:
        first = np.argmax(e) + int(0.012 * sr)
    elif kind == "decay":
        first, last = np.argmax(e) + int(0.012 * sr), int(mark * sr)
    else:
        j = int(mark * sr)
        first = j + np.flatnonzero(e[j:] < 0.985 * np.median(e[j - int(0.1 * sr) : j]))[0]
    low = np.flatnonzero(e[first:last] < 4e-4)
    stop = first + (low[0] if len(low) else last - first)
    m = np.linspace(first, stop - 1, min(3000, stop - first)).astype(int)
    tt = t[m] - t[first]

    def curve(p, u=tt):
        return vca((p[0] + p[2]) * np.exp(-u / p[1]), p[2], p[3])

    def res(p):
        return np.r_[np.log(e[m] / curve(p)), 3 * (e[m] - curve(p)) / e[first]]

    o = min((least_squares(res, [e[first], tt[-1] * q, 0.03, 0.005], bounds=([0, 1e-4, 0, 1e-5], [2, 60, 1, 0.2])) for q in (0.1, 0.25, 0.5)), key=lambda o: o.cost)
    start, tau, threshold, knee = o.x
    err = float(np.std(o.fun[: len(m)]) * 8.686)

    def crossing(level):
        i = np.flatnonzero(e[first:stop] < level * e[first])
        return float(i[0] / sr) if len(i) else None

    falls.append(dict(file=rel + ".wav", segment=kind, slider=slider, start_gain=float(e[first]), tau_s=tau, vca_threshold=threshold, vca_knee=knee, fit_rms_db=err,
                      to_minus_20_db_s=crossing(0.1), to_minus_40_db_s=crossing(0.01), to_minus_60_db_s=crossing(0.001)))
    print(falls[-1])
    if rel.endswith(("Sus10Rel=10", "Sus10Rel=7.5", "Sus0Dcy=5")):
        shown.append((rel, tt / tau, e[m], curve(o.x)))
fig, ax = plt.subplots(figsize=(8, 4.5))
for (rel, u, meas, mod), color in zip(shown, SERIES):
    ax.plot(u, db(meas), color=color, lw=4, alpha=0.4, label=os.path.basename(rel).replace("Juno 60 ", ""))
    ax.plot(u, db(mod), color="#191919", lw=0.8)
ax.plot([], [], color="#191919", lw=0.8, label="fit")
ax.set(xlabel="time / tau", ylabel="VCA gain dB", title="Decay and release: exponential control, VCA threshold near 2 %, soft knee")
ax.legend()
fig.savefig(os.path.join(img, "envelope-fall.png"))
plt.close(fig)

fast = []


def carrier_ratio(rel, f0, where):
    x, sr = load(repo, rel)
    e = smooth_rms(x, int(0.003 * sr))
    on, off = np.flatnonzero(e > 0.3 * e.max())[[0, -1]]
    ref = {"start": slice(on + int(0.05 * sr), on + int(0.2 * sr)), "end": slice(off - int(0.2 * sr), off - int(0.015 * sr)),
           "decay": slice(off - int(0.15 * sr), off - int(0.015 * sr))}[where]
    f, _, _ = pitch(x[ref], sr, f0)
    c = harmonics(x[ref], sr, f, int(18000 / f))
    k = np.arange(1, len(c) + 1)
    mid = on if where == "start" else off
    s = np.arange(mid - int(0.03 * sr), mid + int(0.03 * sr))
    w = (c[:, None] * np.exp(2j * np.pi * np.outer(k, (s - ref.start) / sr * f))).sum(0).real
    good = np.abs(w) > 0.6 * np.abs(w).max()
    return (s[good] - mid) / sr, (x[s] / w)[good]


for rel, f0, where in (("DCO/PWM/Juno 60 8veMidHiA.wav", 1759.43, "start"), ("DCO/PWM/Juno 60 8veUpMidA.wav", 879.68, "start"), (A + "Attk=0.wav", 439.8, "start"),
                       ("DCO/PWM/Juno 60 8veMidHiA.wav", 1759.43, "end"), ("DCO/PWM/Juno 60 8veUpMidA.wav", 879.68, "end"),
                       (R + "Sus10DRel=0.wav", 439.71, "end"), (R + "Sus5Rel=0.wav", 439.67, "end"), (D + "Sus0Dcy=0.wav", 439.78, "decay")):
    t, g = carrier_ratio(rel, f0, where)
    if where == "start":
        def res(p):
            return np.where(t > p[0], p[2] * (1 - np.exp(-np.maximum(t - p[0], 0) / p[1])), 0) - g
    else:
        def res(p):
            return np.where(t > p[0], (p[2] + p[3]) * np.exp(-np.maximum(t - p[0], 0) / p[1]) - p[3], p[2]).clip(0) - g
    best = min((least_squares(res, [t0, tau, 1, 0.05], loss="soft_l1", f_scale=0.05, x_scale=[1e-3, 1e-3, 0.1, 0.05]) for t0 in np.linspace(-0.008, 0.002, 11) for tau in (3e-4, 1e-3, 2e-3)), key=lambda o: o.cost)
    t0, tau, top, off = best.x
    row = dict(file=rel, edge=where, tau_ms=tau * 1e3, offset=float(off) if where != "start" else None, rms=float(np.std(res(best.x))))
    row["time_10_to_90_ms" if where == "start" else "time_to_silence_ms"] = float(tau * np.log(9) * 1e3 if where == "start" else tau * np.log((top + abs(off)) / abs(off)) * 1e3)
    fast.append(row)
    print(row)

PLATEAU = {A + "Attk=0": 5.8, A + "Attk=2.5": 5.8, A + "Attk=5": 6.4, A + "Attk=7.5": 6.4, D + "Sus5Dcy=0": 7.9, D + "Sus5Dcy=5": 7.9, R + "Sus5Rel=0": 4.9, R + "Sus5Rel=5": 4.3,
           R + "Sus5Rel=10": 4.9, R + "Sus10DRel=0": 4.9, R + "Sus10DRel=2.5": 4.6, R + "Sus10Rel=5": 5.3, R + "Sus10Rel=7.5": 5.3, R + "Sus10Rel=10": 5.6}
levels = []
for rel, t1 in PLATEAU.items():
    e, sr = gain_curve(rel + ".wav")
    levels.append(dict(file=rel + ".wav", sustain_over_peak=float(np.median(e[int((t1 - 0.3) * sr) : int(t1 * sr)]) / np.percentile(e, 99.99))))
    print(levels[-1])

save(out, "envelope", dict(
    notes="Gain is the amplitude of the 440 Hz fundamental, 1.0 = envelope peak. Model: control v falls exponentially to 0; gain = knee*ln(1+exp((v-threshold)/knee)). All times come from one hand-set slider position each.",
    attack=attacks, fall=falls, fast_edges=fast, sustain=levels,
    readme_errors=["The decay table in Envelope/Decay/README.md is a copy of the release table (all 8 values are equal).",
                   "The tables call the time to silence the duration; it depends on the start level and the VCA threshold, so use tau instead."]))
