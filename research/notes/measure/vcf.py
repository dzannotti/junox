import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from scipy.optimize import least_squares

repo, out, img = args()
plt = plots()
F_OPEN = 36500.0


def saw_transfer(rel, f0, fmax=20000):
    x, sr = load(repo, rel)
    a, b = steady(x, sr)
    f, _, _ = pitch(x[a:b], sr, f0)
    return ideal_saw_transfer(x[a:b], sr, f, fmax)


hpf = []
fig, ax = plt.subplots(figsize=(8, 4.5))
for rel in wavs(repo, "Filter/HPF/*.wav"):
    fr, H = saw_transfer(rel, nominal_f0(rel), 15000)
    position = int(re.search(r"HPF=(\d)", rel).group(1))

    def model(p):
        m = p[0] * coupling(fr) * ota4(fr, F_OPEN, 0) * np.exp(2j * np.pi * fr * p[2] * 1e-6)
        return m / (1 - 1j * np.exp(p[1]) / fr) if position else m

    def res(p, delay=0):
        d = np.log(H * np.exp(-2j * np.pi * fr * delay) / model(p))
        return np.r_[d.real, np.angle(np.exp(1j * d.imag))]

    best = min((least_squares(res, [0.35, np.log(400), 0], args=(t,), x_scale=[0.05, 0.2, 2]) for t in np.linspace(0, 1 / fr[0], 241)), key=lambda o: o.cost)
    hpf.append(dict(file=rel, position=position, corner_hz=float(np.exp(best.x[1])) if position else None, passband_db=float(db(best.x[0])), rms_db=float(np.sqrt(2 * best.cost / len(best.fun)) * 8.686)))
    print(hpf[-1])
    ax.semilogx(fr, db(H) + 9.1, ".", color=SERIES[position], ms=4, label=f"position {position}" + (f": {hpf[-1]['corner_hz']:.0f} Hz" if position else ": flat") if "MidA" in rel else None)
g = np.geomspace(50, 15000, 300)
for position in (1, 2, 3):
    c = np.mean([h["corner_hz"] for h in hpf if h["position"] == position])
    ax.semilogx(g, db(coupling(g) * ota4(g, F_OPEN, 0) / (1 - 1j * c / g)), color="#191919", lw=0.7)
ax.set(xlabel="Hz", ylabel="dB", title="HPF: one pole, four switch positions (dots: saw harmonics, lines: fit)", ylim=(-30, 3))
ax.legend(loc="lower right")
fig.savefig(os.path.join(img, "hpf.png"))
plt.close(fig)

static = []
fig, axes = plt.subplots(1, 2, figsize=(13, 4.8), sharey=True)
groups = (("cutoff slider, note 55 Hz", [f"LPF={v}" for v in ("2.5", "5", "7.5", "10")]), ("key follow 0 and 10", ["KeyT=0 LowA", "KeyT=0 MidA", "KeyT=0 HiA", "KeyT=10 LowA", "KeyT=10 MidA", "KeyT=10 HiA"]))
extra = ["KeyT=2.5 MidA", "KeyT=5 MidA", "KeyT=7.5 MidA"]
for a, (title, names) in zip(axes, groups):
    for i, name in enumerate(names):
        rel = f"Filter/VCF/Juno 60 {name}.wav"
        f0 = 54.871 if "LPF" in name else 1758.69 if "HiA" in name else nominal_f0(rel)
        fr, H = saw_transfer(rel, f0)
        shifted = H * np.exp(-1j * np.angle(H[0]) * fr / fr[0])
        o = fit_vcf(fr, shifted, -105, fixed_k=0.0)
        o4 = fit_vcf(fr, shifted, -105) if o["n"] > 12 else None
        static.append(dict(file=rel, note_hz=fr[0], cutoff_pole_hz=o["fc"], minus_3db_hz=o["fc"] * 0.4350, gain_db=o["gain_db"], rms_db=o["rms_db"], rms_deg=o["rms_deg"], harmonics_used=o["n"], feedback_k_if_free=o4["k"] if o4 else None))
        print(static[-1])
        a.semilogx(fr[: o["n"]], db(H)[: o["n"]] - o["gain_db"], ".", color=SERIES[i], ms=4, label=f"{name}: {o['fc']:.0f} Hz")
        g = np.geomspace(fr[0], 20000, 300)
        a.semilogx(g, db(ota4(g, o["fc"], 0) * coupling(g)), color="#191919", lw=0.7)
    a.set(title=title, xlabel="Hz", ylim=(-95, 5))
    a.legend(loc="lower left")
axes[0].set_ylabel("dB re passband")
fig.savefig(os.path.join(img, "vcf-response.png"))
plt.close(fig)
for name in extra:
    rel = f"Filter/VCF/Juno 60 {name}.wav"
    fr, H = saw_transfer(rel, 440)
    o = fit_vcf(fr, H * np.exp(-1j * np.angle(H[0]) * fr / fr[0]), -105, fixed_k=0.0)
    static.append(dict(file=rel, note_hz=fr[0], cutoff_pole_hz=o["fc"], minus_3db_hz=o["fc"] * 0.4350, gain_db=o["gain_db"], rms_db=o["rms_db"], rms_deg=o["rms_deg"], harmonics_used=o["n"], feedback_k_if_free=None))
x, sr = load(repo, "Filter/VCF/Juno 60 LPF=0.wav")
c0 = harmonics(x[int(1.5 * sr) : int(2.5 * sr)], sr, 54.8715, 1)[0]
loss = db(c0) - db(0.349 / np.pi)
static.append(dict(file="Filter/VCF/Juno 60 LPF=0.wav", fundamental_loss_db=float(loss), cutoff_pole_hz=float(54.8715 / np.sqrt(10 ** (-loss / 40) - 1)), harmonics_used=1))
print(static[-1])
fcs = {r["file"].split("60 ")[1][:-4]: r["cutoff_pole_hz"] for r in static}
key = dict(
    octaves_per_octave_low=float(np.log2(fcs["KeyT=10 MidA"] / fcs["KeyT=10 LowA"]) / 2), octaves_per_octave_high=float(np.log2(fcs["KeyT=10 HiA"] / fcs["KeyT=10 MidA"]) / 2),
    neutral_midi_note=float(45 + 12 * np.log2(np.mean([fcs["KeyT=0 LowA"], fcs["KeyT=0 MidA"]]) / fcs["KeyT=10 LowA"]) / (np.log2(fcs["KeyT=10 MidA"] / fcs["KeyT=10 LowA"]) / 2)),
    slider_fraction_of_full={v: float(np.log2(fcs[f"KeyT={v} MidA"] / fcs["KeyT=0 MidA"]) / np.log2(fcs["KeyT=10 MidA"] / fcs["KeyT=0 MidA"])) for v in ("2.5", "5", "7.5", "10")})
print(key)

KS = np.array([1, 3, 5, 7, 9, 11, 15, 21, 31])


def pulse_levels(rel):
    x, sr = load(repo, rel)
    t, c = frame_harmonics(x, sr, 439.6, KS)
    a, b = note_region(x, sr, 0.01)
    keep = (t > a / sr + 0.008) & (t < b / sr)
    return t[keep] - a / sr, np.abs(c[:, keep])


_, ref = pulse_levels("DCO/PWM/Juno 60 8veMidMidA.wav")
OPEN = db(np.median(ref[:, 100:-100], 1))
lfo = []
fig, ax = plt.subplots(figsize=(9, 4))
for rel in sorted(wavs(repo, "LFO/Filter*/*.wav"), key=lambda r: float(re.search(r"Mod ([\d.]+?) ?\.wav", r).group(1))):
    t, c = pulse_levels(rel)
    fc, _ = track_vcf(c, KS * 439.6, OPEN, -90, gains=np.ones(c.shape[1]))
    ok = np.isfinite(fc) & (t < t[-1] - 0.05) & (t > 0.03)
    hi, lo, mid = np.percentile(fc[ok], [99, 1, 50])
    lfo.append(dict(file=rel, cutoff_max_hz=hi, cutoff_min_hz=lo if lo > 50 else None, octaves_peak_to_peak=float(np.log2(hi / lo)) if lo > 50 else None, cutoff_median_hz=mid))
    print(lfo[-1])
    if "Freq=5" in rel and "Mod 0" not in rel:
        s = re.search(r"Mod ([\d.]+?) ?\.wav", rel).group(1)
        ax.semilogy(t[ok], fc[ok], label=f"slider {s}")
ax.set(xlabel="s", ylabel="cutoff pole, Hz", title="VCF cutoff under LFO, frequency slider 5")
ax.legend(loc="upper right")
fig.savefig(os.path.join(img, "vcf-lfo.png"))
plt.close(fig)

env = []
fig, axes = plt.subplots(2, 5, figsize=(16, 7), sharey=True, layout="constrained")
for a, rel in zip(axes.ravel(), wavs(repo, "Envelope/LPF/*.wav")):
    t, c = pulse_levels(rel)
    fc, gain = track_vcf(c, KS * 439.6, OPEN, -90)
    fc1, _ = track_vcf(c, KS * 439.6, OPEN, -90, gains=np.ones(c.shape[1]))
    ok = np.isfinite(fc) & (fc < 80000)
    flat = (t > 2.5) & (t < 3.6)
    n = np.isfinite(fc) & flat
    top = np.nanmax(fc1[t < 1]) if np.isfinite(fc1[t < 1]).any() else np.nan
    env.append(dict(file=rel, first_seen_hz=float(fc1[np.isfinite(fc1)][0]), peak_hz=float(top) if "Neg" not in rel else None, sustain_hz=float(np.median(fc[n])) if n.sum() > 20 else None,
                    sustain_gain_db=float(np.median(gain[n])) if n.sum() > 20 else None))
    level = 10 ** (gain / 20)
    swing = np.isfinite(fc) & (fc > 450) & (fc < 25000) & (t > 0.02) & (level > 0.05) & (level < 1.1)
    if swing.sum() > 60 and np.ptp(level[swing]) > 0.15:
        B = np.c_[np.ones(swing.sum()), level[swing]]
        (icpt, depth), *_ = np.linalg.lstsq(B, np.log2(fc[swing]), rcond=None)
        env[-1].update(octaves_for_full_envelope=float(depth), cutoff_without_envelope_hz=float(2**icpt), octave_fit_rms=float(np.std(np.log2(fc[swing]) - B @ [icpt, depth])))
    print(env[-1])
    a.semilogy(t[ok], fc[ok], ".", ms=2)
    if not ok.any():
        a.text(0.5, 0.5, "cutoff below 400 Hz:\ntoo few harmonics", transform=a.transAxes, ha="center", color="#666666")
    a.set(title=os.path.basename(rel)[8:-4], xlim=(0, 5.5), ylim=(40, 90000))
for a in axes[1]:
    a.set_xlabel("s")
axes[0, 0].set_ylabel("cutoff pole, Hz")
axes[1, 0].set_ylabel("cutoff pole, Hz")
fig.suptitle("VCF cutoff under envelope (A5 D5 R5). Gaps: cutoff too low to measure. Flat tops: cutoff saturates near 36.5 kHz", x=0.01, ha="left")
fig.savefig(os.path.join(img, "vcf-envelope.png"))
plt.close(fig)



def pulse_cutoff(rel):
    x, sr = load(repo, rel)
    a, b = steady(x, sr)
    f, _, _ = pitch(x[a:b], sr, 439.7)
    level = np.abs(harmonics(x[a:b], sr, f, int(19000 / f)))
    k = np.arange(1, len(level) + 1)
    level, k = level[level > 1e-5], k[level > 1e-5]

    def res(p):
        m = pulse_harmonics(k, p[0], p[1]) * coupling(k * f) * ota4(k * f, np.exp(p[2]), 0)
        return (np.abs(m) - level) * k

    best = min((least_squares(res, [0.34, d, np.log(g)], x_scale=[0.1, 0.01, 0.2]) for d in (0.49, 0.5, 0.51, 0.52, 0.53) for g in (6000, 15000, 35000)), key=lambda o: o.cost)
    return dict(file=rel, cutoff_pole_hz=float(np.exp(best.x[2])), low_duty=float(best.x[1]), peak_to_peak=float(best.x[0]), relative_error_db=float(db(np.sqrt(2 * best.cost) / np.linalg.norm(level * k))))


bend = [pulse_cutoff(r) for r in ["DCO/PWM/Juno 60 8veMidMidA.wav", *wavs(repo, "Controllers/FilterBend/*.wav")]]
for r in bend:
    print(r)

F, NH, STEPS, PERIODS = 54.871, 6, 256, 60
names = ["LPF=2.5", "LPF2.5 Res=2.5", "LPF2.5 Res=5", "LPF2.5 Res=7.5", "LPF2.5 Res=10"]
measured = []
for name in names:
    x, sr = load(repo, f"Filter/VCF/Juno 60 {name}.wav")
    a, b = steady(x, sr, 0.4, 0.15)
    f, _, _ = pitch(x[a:b], sr, F)
    measured.append(harmonics(x[a:b], sr, f, NH))
measured = np.array(measured)
kk = np.arange(1, 120)
drive = (saw_harmonics(kk, 0.349) * coupling(kk * F) * np.exp(-((kk / 60) ** 2)))[:, None] * np.exp(2j * np.pi * np.outer(kk, np.arange(2 * STEPS) / (2 * STEPS)))
drive = drive.sum(0).real
weight = np.array([1, 0.8, 0.6, 0.5, 0.4, 0.3])


def ladder(fc, k, scale):
    y = np.zeros((4, len(fc)))
    y[0] += 1e-3
    h, w = 1 / (F * STEPS), 2 * np.pi * fc

    def slope(y, u):
        return w * scale * np.tanh((np.vstack([u - k * y[3], y[:3]]) - y) / scale)

    tail = np.empty((STEPS, len(fc)))
    for n in range(STEPS * PERIODS):
        i = (2 * n) % (2 * STEPS)
        u0, u1, u2 = drive[i], drive[i + 1], drive[(i + 2) % (2 * STEPS)]
        a = slope(y, u0)
        b = slope(y + h / 2 * a, u1)
        c = slope(y + h / 2 * b, u1)
        d = slope(y + h * c, u2)
        y = y + h / 6 * (a + 2 * b + 2 * c + d)
        if n >= STEPS * (PERIODS - 1):
            tail[n - STEPS * (PERIODS - 1)] = y[3]
    m = np.arange(1, STEPS + 1)
    return np.array([2 * (tail * np.exp(-2j * np.pi * j * m / STEPS)[:, None]).mean(0) for j in range(1, NH + 1)]).T


def mismatch(v):
    B = len(v)
    H = ladder(np.repeat(np.exp(v[:, 0]), 5), v[:, 2:].ravel(), np.repeat(np.exp(v[:, 1]), 5)).reshape(B, 5, NH)

    def phase(Z):
        return np.angle(Z * np.exp(-1j * np.angle(Z[..., :1]) * np.arange(1, NH + 1)))

    e = np.concatenate([np.log(np.abs(H / measured)) * weight, 0.3 * np.angle(np.exp(1j * (phase(H) - phase(measured)))) * weight], -1)
    return e.reshape(B, -1), H


v = np.array([np.log(64), np.log(0.4), 0.05, 0.6, 1.9, 3.3, 4.2])
step = np.array([0.01, 0.05, 0.02, 0.02, 0.02, 0.02, 0.02])
e, H = mismatch(v[None])
for _ in range(25):
    E, _ = mismatch(v + np.diag(step))
    J = ((E - e) / step[:, None]).T
    trial = np.array([v + np.clip(np.linalg.lstsq(np.vstack([J, np.sqrt(l) * np.eye(7)]), np.r_[-e[0], np.zeros(7)], rcond=None)[0], -0.4, 0.4) for l in (1e-3, 1e-2, 1e-1, 1, 10)])
    trial[:, 2:] = np.maximum(trial[:, 2:], 0)
    E, T = mismatch(trial)
    j = int(np.nanargmin((E**2).sum(1)))
    if (E[j] ** 2).sum() > (e[0] ** 2).sum() * 0.9999:
        break
    v, e, H = trial[j], E[j : j + 1], T[j : j + 1]
resonance = dict(cutoff_pole_hz=float(np.exp(v[0])), ota_tanh_scale_fs=float(np.exp(v[1])), feedback_k=dict(zip(names, v[2:].tolist())),
                 fundamental_db={n: float(db(measured[i, 0])) for i, n in enumerate(names)}, open_filter_saw_fundamental_db=float(db(0.349 / np.pi)),
                 measured_harmonics_db=db(measured), model_harmonics_db=db(H[0]), rms_db=float(np.sqrt(np.mean((db(H[0]) - db(measured)) ** 2))))
print(resonance)
save(out, "vcf", dict(
    notes="cutoff_pole_hz is the corner of each of four equal one-pole stages; at zero resonance the filter is -12 dB there and -3 dB at 0.435 times it. The LPF= and LPF2.5 Res= files were played at 55 Hz (octave switch down), not 110 Hz as the test plan implies. Resonance was recorded only with the cutoff next to the note, so k is a model fit (+-0.4) and the self-oscillation is locked to the note.",
    hpf=hpf, static=static, key_follow=key, lfo_modulation=lfo, envelope_modulation=env, bender=bend, resonance=resonance))
