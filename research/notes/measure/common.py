import glob
import json
import os
import re
import sys

import numpy as np
import scipy.signal as sig
import soundfile as sf


def db(v):
    return 20 * np.log10(np.maximum(np.abs(v), 1e-12))


def load(repo, rel, channel=None):
    x, sr = sf.read(os.path.join(repo, rel), always_2d=True)
    return (x.mean(1) if channel is None else x[:, channel]), sr


def wavs(repo, pattern="**/*.wav"):
    return sorted(
        os.path.relpath(p, repo)
        for p in glob.glob(os.path.join(repo, pattern), recursive=True)
    )


def smooth_rms(x, win):
    c = np.cumsum(np.concatenate([[0], x * x]))
    r = np.sqrt(np.maximum(c[win:] - c[:-win], 0) / win)
    return np.concatenate([np.full(win // 2, r[0]), r, np.full(len(x) - len(r) - win // 2, r[-1])])


def note_region(x, sr, frac=0.25, win=0.01):
    e = smooth_rms(x, int(win * sr))
    on = np.flatnonzero(e > frac * np.percentile(e, 95))
    return on[0], on[-1]


def steady(x, sr, pre=0.25, post=0.1):
    a, b = note_region(x, sr)
    return a + int(pre * sr), b - int(post * sr)


def coarse_f0(x, sr, lo=25, hi=2000):
    n = 1 << 18
    s = np.abs(np.fft.rfft(x * np.hanning(len(x)), n))
    f = np.fft.rfftfreq(n, 1 / sr)
    best, score = 0, -1
    peaks, _ = sig.find_peaks(s, height=s.max() * 0.03)
    for p in peaks:
        if lo <= f[p] <= hi:
            h = np.arange(1, 9) * f[p]
            h = h[h < sr / 2]
            v = np.interp(h, f, s).sum()
            if f[p] < (best or 1e9) and v > score * 0.9 or v > score * 1.3:
                best, score = f[p], v
    return best


def refine_f0(x, sr, f0, harmonic=1, hop=0.01, width=0.04):
    t = np.arange(len(x)) / sr
    z = x * np.exp(-2j * np.pi * f0 * harmonic * t)
    w = np.hanning(int(width * sr))
    w /= w.sum()
    b = sig.fftconvolve(z, w, "valid")[:: int(hop * sr)]
    tb = (np.arange(len(b)) * int(hop * sr) + len(w) / 2) / sr
    ph = np.unwrap(np.angle(b))
    c, cov = np.polyfit(tb, ph, 1, cov=True) if len(tb) > 4 else (np.polyfit(tb, ph, 1), np.eye(2))
    res = ph - np.polyval(c, tb)
    f = f0 + c[0] / (2 * np.pi * harmonic)
    return f, res / (2 * np.pi * harmonic * f0), np.sqrt(cov[0, 0]) / (2 * np.pi * harmonic), tb, np.abs(b)


def pitch(x, sr, f0=None):
    f0 = f0 or coarse_f0(x, sr)
    for _ in range(3):
        f, jit, err, tb, amp = refine_f0(x, sr, f0)
        if abs(f - f0) < 1e-6:
            break
        f0 = f
    return f, jit, err


def harmonics(x, sr, f0, nmax=None):
    nmax = nmax or int((sr / 2 - 200) / f0)
    n = int(round(np.floor(len(x) * f0 / sr) * sr / f0))
    w = sig.windows.blackmanharris(n, sym=False)
    t = np.arange(n) / sr
    xx = x[:n] * w * 2 / w.sum()
    return np.array([(xx * np.exp(-2j * np.pi * f0 * k * t)).sum() for k in range(1, nmax + 1)])


def cycle_average(x, sr, f0, points=1024):
    ph = (np.arange(len(x)) * f0 / sr) % 1
    idx = (ph * points).astype(int)
    s = np.bincount(idx, x, points)
    c = np.bincount(idx, minlength=points)
    return s / np.maximum(c, 1)


def nominal_f0(rel):
    name = os.path.basename(rel)
    if re.search(r"LowestA|Juno 60 LPF=|LPF2.5 Res", name):
        return 55.0
    f = 440.0
    if re.search(r"LoA|LowA|Chorus", name):
        f = 110.0
    if re.search(r"HiA", name):
        f = 1760.0
    if "8veDwn" in name:
        f /= 2
    if "8veUp" in name:
        f *= 2
    return f


def cents(f, ref):
    return 1200 * np.log2(f / ref)


def ideal_saw_transfer(x, sr, f0, fmax=21000):
    c = harmonics(x, sr, f0, int(fmax / f0))
    k = np.arange(1, len(c) + 1)
    return k * f0, c * np.pi * k / 1j


def coupling(f, fh=6.55):
    return 1 / (1 - 1j * fh / f) ** 2


def ota4(f, fc, k):
    return 1 / ((1 + 1j * f / fc) ** 4 + k)


def fit_vcf(f, H, floor_db, fixed_k=None, fh=6.55):
    from scipy.optimize import least_squares

    lev = db(H) - db(np.pi * np.round(f / f[0]))
    bad = np.flatnonzero(lev < floor_db)
    n = bad[0] if len(bad) else len(f)
    f, H = f[:n], H[:n]

    def shape(lfc, k):
        return ota4(f, np.exp(lfc), k if fixed_k is None else fixed_k) * coupling(f, fh)

    def mag(p):
        return db(H) - p[0] - db(shape(p[1], p[2]))

    start = min(
        (least_squares(mag, [db(H[0]), np.log(fc0), k0], bounds=([-200, 0, -0.5], [80, 13, 30]))
         for fc0 in np.geomspace(40, 40000, 13) for k0 in (0.01, 2.0)),
        key=lambda o: o.cost,
    )
    ph = np.unwrap(np.angle(H / shape(*start.x[1:])))
    slope = np.sum(ph * f) / np.sum(f * f) if n < 3 else np.polyfit(f, ph, 1)[0]

    def full(p):
        d = np.log(H / (np.exp(p[0] / 8.686) * shape(p[1], p[2])) * np.exp(-1j * (2e-6 * np.pi * f * p[3] + p[4])))
        return np.concatenate([d.real, np.angle(np.exp(1j * d.imag))])

    o = least_squares(full, [*start.x, slope / (2e-6 * np.pi), 0.0], x_scale=[1, 0.1, 0.1, 5, 0.1])
    g, lfc, k, d, phase = o.x
    return dict(gain_db=float(g), fc=float(np.exp(lfc)), k=float(k) if fixed_k is None else fixed_k,
                delay_us=float(d), phase=float(phase), rms_db=float(np.std(o.fun[:n]) * 8.686),
                rms_deg=float(np.degrees(np.std(o.fun[n:]))), n=int(n))


def envelope(x, sr, f0, harmonic=1, periods=2):
    n = int(round(periods * sr / f0))
    t = np.arange(len(x)) / sr
    w = np.hanning(2 * n)
    z = sig.fftconvolve(x * np.exp(-2j * np.pi * f0 * harmonic * t), w / w.sum(), "same")
    return 2 * np.abs(z)


def inst_freq(x, sr, f0, harmonic=3, width=0.012, hop=0.001):
    t = np.arange(len(x)) / sr
    w = np.hanning(int(width * sr))
    h = int(hop * sr)
    b = sig.fftconvolve(x * np.exp(-2j * np.pi * f0 * harmonic * t), w / w.sum(), "same")
    ph = np.unwrap(np.angle(b))
    f = f0 + np.gradient(ph) * sr / (2 * np.pi * harmonic)
    return t[::h], f[::h], np.abs(b)[::h]


def frame_harmonics(x, sr, f0, ks, periods=2, hop=0.002):
    n = int(round(periods * sr / f0))
    w = np.hanning(2 * n)
    w /= w.sum()
    h = int(hop * sr)
    t = np.arange(len(x)) / sr
    c = [2 * sig.fftconvolve(x * np.exp(-2j * np.pi * f0 * k * t), w, "same")[::h] for k in ks]
    return t[::h], np.array(c)


def track_vcf(mags, freqs, open_levels, floor_db, gains=None, fc_open=36500.0):
    grid = np.geomspace(1, 100000, 1300)
    model = -40 * np.log10(1 + (freqs[:, None] / grid[None]) ** 2)
    reference = open_levels + 40 * np.log10(1 + (freqs / fc_open) ** 2)
    fc = np.full(mags.shape[1], np.nan)
    gain = np.full(mags.shape[1], np.nan)
    for i in range(mags.shape[1]):
        lev = db(mags[:, i])
        below = np.flatnonzero(lev < floor_db)
        n = below[0] if len(below) else len(lev)
        if n < (1 if gains is not None else 3):
            continue
        e = lev[:n, None] - reference[:n, None] - model[:n]
        g = e.mean(0) if gains is None else np.full(len(grid), db(gains[i]))
        j = np.argmin(((e - g) ** 2).mean(0))
        fc[i], gain[i] = grid[j], g[j]
    return fc, gain


def low_duty(x, sr, f0, up=8):
    y = sig.resample_poly(x, up, 1)
    r = sr * up
    n = int(round(r / f0))
    m = len(y) // n
    blocks = y[: m * n].reshape(m, n)
    mid = np.interp(np.arange(len(y)), (np.arange(m) + 0.5) * n, sig.medfilt((np.percentile(blocks, 98, 1) + np.percentile(blocks, 2, 1)) / 2, 5) if m > 5 else blocks.mean(1))
    s = y - mid
    i = np.flatnonzero((s[:-1] < 0) != (s[1:] < 0))
    tc = (i + s[i] / (s[i] - s[i + 1])) / r
    fall = s[i] > 0
    out = []
    for k in range(len(i) - 2):
        if fall[k] and not fall[k + 1] and fall[k + 2]:
            T = tc[k + 2] - tc[k]
            if abs(T * f0 - 1) < 0.2:
                out.append((tc[k], (tc[k + 1] - tc[k]) / T))
    return np.array(out)


def saw_harmonics(k, peak_to_peak):
    return peak_to_peak * 1j / (np.pi * k)


def pulse_harmonics(k, peak_to_peak, low):
    return -peak_to_peak * 2 / (np.pi * k) * np.sin(np.pi * k * low) * np.exp(-1j * np.pi * k * low)


def save(path, section, value):
    data = json.load(open(path)) if os.path.exists(path) else {}
    data[section] = value
    with open(path, "w") as fh:
        json.dump(data, fh, indent=1, default=lambda o: o.tolist() if hasattr(o, "tolist") else float(o))


def args():
    repo, out, img = sys.argv[1:4]
    os.makedirs(img, exist_ok=True)
    return repo, out, img


BLUE, ORANGE, AQUA, YELLOW, MAGENTA, GREEN, VIOLET, RED = SERIES = [
    "#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"]


def plots():
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    plt.rcParams.update({
        "axes.prop_cycle": plt.cycler(color=SERIES), "axes.grid": True, "grid.color": "#e7e7e7", "grid.linewidth": 0.6,
        "axes.edgecolor": "#c2c2c2", "axes.spines.top": False, "axes.spines.right": False, "axes.labelcolor": "#666666",
        "xtick.color": "#666666", "ytick.color": "#666666", "text.color": "#191919", "axes.titlesize": 11,
        "axes.titlelocation": "left", "font.size": 9, "legend.frameon": False, "lines.linewidth": 1.5, "axes.axisbelow": True,
        "savefig.dpi": 110, "savefig.bbox": "tight"})
    return plt
