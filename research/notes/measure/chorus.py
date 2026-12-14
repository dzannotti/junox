import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from scipy.optimize import least_squares

repo, out, img = args()
plt = plots()
F0 = 109.784


def triangle(t, rate, phase, rise=0.5):
    u = (t * rate + phase) % 1
    return np.where(u < rise, 2 * u / rise - 1, 1 - 2 * (u - rise) / (1 - rise))


def dry_and_wet(y, sr, f0, delay, ks, block=4096):
    n, G, b = len(ks), 0, 0
    for i in range(0, len(y) - block, block):
        t = np.arange(i, i + block) / sr
        a = 2 * np.pi * f0 * np.outer(t, ks)
        w = 2 * np.pi * f0 * np.outer(t - delay[i : i + block], ks)
        B = np.hstack([np.cos(a), np.sin(a), np.cos(w), np.sin(w)])
        G, b = G + B.T @ B, b + B.T @ y[i : i + block]
    s = np.linalg.solve(G + np.eye(4 * n) * 4, b)
    total = np.sum(y[: ((len(y) - 1) // block) * block] ** 2)
    return s[:n] - 1j * s[n : 2 * n], s[2 * n : 3 * n] - 1j * s[3 * n :], 1 - b @ s / total


def moving_delay(y, sr, ks):
    t, c = frame_harmonics(y, sr, F0, ks, periods=1, hop=0.002)
    t, c = t[10:-10], c[:, 10:-10]
    tracks = []
    for k, z in zip(ks, c):
        q = np.linalg.lstsq(np.c_[2 * z.real, 2 * z.imag, np.ones(len(z))], np.abs(z) ** 2, rcond=None)[0]
        p = -np.unwrap(np.angle(z - q[0] - 1j * q[1])) / (2 * np.pi * k * F0)
        tracks.append(p - p.mean())
    return t, np.mean(tracks, 0)


dry_path = dict(gain={}, files={})
x, sr = sf.read(os.path.join(repo, "Chorus/Juno 60 SawChorus0.wav"))
a, b = steady(x.mean(1), sr)
f, _, _ = pitch(x[a:b, 0], sr, F0)
off_levels = [db(harmonics(x[a:b, ch], sr, f, 20)) for ch in (0, 1)]

rows, wet = [], {}
fig, axes = plt.subplots(1, 3, figsize=(15, 3.8))
for ax, (name, rate0) in zip(axes, (("1", 0.513), ("2", 0.863), ("1+2", 9.75))):
    rel = f"Chorus/Juno 60 SawChorus{name}.wav"
    x, sr = sf.read(os.path.join(repo, rel))
    a, b = steady(x.mean(1), sr, 0.15, 0.08)
    phases = []
    for ch, side in enumerate("LR"):
        y = x[a:b, ch]
        slow = rate0 < 5
        t, d = moving_delay(y, sr, (2, 3, 4) if slow else (4, 5, 6))

        def shape(p):
            s = triangle(t, p[0], p[1], p[4]) if slow else np.sin(2 * np.pi * (p[0] * t + p[1]) - np.pi / 2)
            return p[2] * s + p[3] + p[5] * t

        best = min((least_squares(lambda p: shape(p) - d, [rate0, ph, 1.85e-3 if slow else 1.5e-4, 0, 0.5, 0], x_scale=[0.01, 0.05, 1e-4, 1e-5, 0.01, 1e-5]) for ph in np.arange(0, 1, 0.1)),
                   key=lambda o: o.cost if o.x[2] > 0 else 1e9)
        rate, phase, depth, _, rise, _ = best.x
        smooth = np.interp(np.arange(len(y)) / sr, t, sig.savgol_filter(d, 9, 3))
        grid = F0 + np.linspace(-0.004, 0.004, 9)
        e = [dry_and_wet(y, sr, g, smooth, np.arange(1, 30))[2] for g in grid]
        j = min(max(int(np.argmin(e)), 1), 7)
        c = np.polyfit(grid[j - 1 : j + 2] - F0, e[j - 1 : j + 2], 2)
        f0 = F0 - c[1] / 2 / c[0]
        ks = np.arange(1, int(20000 / f0))
        D, W, left = dry_and_wet(y, sr, f0, smooth, ks)
        fr, H = ks * f0, W / D
        low = fr < 1200
        slope, at_zero = np.polyfit(fr[low], np.unwrap(np.angle(H[low])), 1)
        centre = -slope / 2 / np.pi
        wet[name, side] = (fr, H)
        phases.append(phase)
        u = (t * rate + phase) % 1
        thirds = [abs(np.mean((d - best.x[3] - best.x[5] * t) * np.exp(-2j * np.pi * n * u))) for n in (1, 2, 3)]
        row = dict(file=rel, side=side, lfo_rate_hz=rate, lfo_phase_cycles=phase % 1, rise_fraction=rise if slow else None, swing_ms=depth * 1e3, centre_delay_ms=centre * 1e3,
                   min_delay_ms=(centre - depth) * 1e3, max_delay_ms=(centre + depth) * 1e3, shape_rms_us=float(np.std(best.fun) * 1e6), lfo_harmonic_2_3=[v / thirds[0] for v in thirds[1:]],
                   wet_over_dry_db_low=float(np.mean(db(H[:5]))), dry_change_from_chorus_off_db=float(np.mean(db(D[:20]) - off_levels[ch][:20])), wet_phase_at_dc_rad=float(at_zero), residual_db=float(10 * np.log10(left)))
        rows.append(row)
        print(row)
        ax.plot(t, (d - d.mean() + centre) * 1e3, color=(BLUE, ORANGE)[ch], label={"L": "left", "R": "right"}[side])
    print("L/R phase difference, cycles", (phases[1] - phases[0]) % 1)
    ax.set(title=f"Chorus {name}", xlabel="s", ylim=(1, 6), xlim=(0, 4 if slow else 0.5))
axes[0].set_ylabel("wet delay, ms (filter delay included)")
axes[2].legend(loc="upper right")
fig.savefig(os.path.join(img, "chorus-delay.png"))
plt.close(fig)

fig, ax = plt.subplots(figsize=(8, 4.5))
curves = []
for i, ((name, side), (fr, H)) in enumerate(wet.items()):
    if name == "1+2":
        continue
    p = np.convolve(np.abs(H) ** 2, np.ones(5) / 5, "same")[2:-2]
    level = 10 * np.log10(p / np.mean(np.abs(H[:5]) ** 2))
    curves.append(np.interp(np.arange(400, 15001, 100), fr[2:-2], level))
    ax.semilogx(fr[2:-2], level, color=SERIES[i], lw=1.2, label=f"chorus {name} {side}")
mean = np.mean(curves, 0)
grid = np.arange(400, 15001, 100)


def lowpass(f, p):
    s = 1j * f
    m = 1 / (1 + s / p[0])
    for fc, q in ((p[1], p[2]), (p[3], p[4])):
        m = m / (1 + s / (q * fc) + (s / fc) ** 2)
    return m


use = grid <= 13000
o = min((least_squares(lambda p: (mean - db(lowpass(grid, p)))[use], [p1, f1, 0.8, f2, 1.2], bounds=([1000, 2000, 0.3, 2000, 0.3], [1e5, 30000, 4, 30000, 4])) for p1 in (5000, 20000) for f1 in (6000, 9000) for f2 in (7000, 12000)), key=lambda o: o.cost)
ax.semilogx(grid, db(lowpass(grid, o.x)), color="#191919", lw=0.8, label="5-pole fit")
ax.set(xlabel="Hz", ylabel="dB re low-frequency wet level", ylim=(-50, 3), xlim=(300, 16000), title="Chorus wet path relative to the dry path")
ax.legend(loc="lower left")
fig.savefig(os.path.join(img, "chorus-wet-response.png"))
plt.close(fig)
group = -np.gradient(np.unwrap(np.angle(lowpass(np.array([50.0, 60.0]), o.x))), 10.0)[0] / 2 / np.pi
fit = dict(real_pole_hz=o.x[0], pair1_hz=o.x[1], pair1_q=o.x[2], pair2_hz=o.x[3], pair2_q=o.x[4], rms_db=float(np.std(o.fun)), low_frequency_group_delay_ms=float(group * 1e3),
           minus_3db_hz=float(np.interp(3, -mean, grid)), table={int(f): float(np.interp(f, grid, mean)) for f in (500, 1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 10000, 12000, 14000)})
print(fit)
save(out, "chorus", dict(
    notes="Method: the DCO is strictly periodic, so every harmonic is dry + wet*exp(-j w d(t)); d(t) comes from the phase of harmonics 2-6 and dry and wet come from a joint least-squares fit. min/max delay include the group delay of the wet-path filters (see wet_filter.low_frequency_group_delay_ms). Wet levels are relative to the dry path of the same output channel. In mode 1+2 the delay swing is small, so dry and wet separate less well.",
    modes=rows, wet_filter=fit))
