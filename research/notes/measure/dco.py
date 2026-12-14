import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from scipy.optimize import least_squares

repo, out, img = args()
plt = plots()
COUNTS = {33: 34491, 45: 17235, 57: 8613, 60: 7244, 69: 4305, 81: 2152, 93: 1076, 105: 538}
CHORDS = {
    "Multinote 4": ("Controllers/VoiceAllocation/Juno 60 Multinote 4.wav", 3, 14, {36: 65.267, 38: 73.275, 40: 82.253, 41: 87.157, 43: 97.842}),
    "Multinote 5 (second chord)": ("Controllers/VoiceAllocation/Juno 60 Multinote 5.wav", 6.5, 17, {41: 87.139, 71: 493.289, 72: 522.714, 74: 586.899, 76: 658.806, 77: 697.916}),
    "Multinote 2": ("Controllers/VoiceAllocation/Juno 60 Multinote 2.wav", 5.5, 17, {45: 109.834, 69: 439.718}),
    "Multinote 3": ("Controllers/VoiceAllocation/Juno 60 Multinote 3.wav", 4, 17, {45: 109.834, 60: 261.318}),
}


def equal(midi):
    return 440 * 2 ** ((midi - 69) / 12)


chords = []
for name, (rel, t0, t1, notes) in CHORDS.items():
    x, sr = load(repo, rel)
    y = x[int(t0 * sr) : int(t1 * sr)]
    f = np.array([refine_f0(y, sr, refine_f0(y, sr, v, 1, width=0.5)[0], 1, width=0.5)[0] for v in notes.values()])
    grid = np.arange(1.8915e6, 1.8945e6, 0.5) if len(f) > 2 else np.arange(chords[1]["clock_hz"] - 50, chords[0]["clock_hz"] + 50, 0.5)
    n = np.round(grid[:, None] / f)
    ppm = np.sqrt((((n * f) / grid[:, None] - 1) ** 2).mean(1)) * 1e6
    best = int(np.argmin(ppm))
    rivals = [int(i) for i in sig.find_peaks(-ppm)[0] if i != best]
    second = min(rivals, key=lambda i: ppm[i]) if rivals else None
    clock = float((n[best] * f).mean())
    for m, v in zip(notes, n[best]):
        if m in COUNTS and COUNTS[m] != int(v):
            raise SystemExit(f"counter conflict for note {m}: {COUNTS[m]} vs {int(v)}")
        COUNTS[m] = int(v)
    chords.append(dict(source=rel, clock_hz=clock, rms_ppm=float(ppm[best]), counts=dict(zip(notes, n[best].astype(int).tolist())),
                       freq_hz=f.tolist(), runner_up_clock_hz=float(grid[second]) if second is not None else None,
                       runner_up_rms_ppm=float(ppm[second]) if second is not None else None))
    print(name, chords[-1])

pitches = []
for rel in wavs(repo):
    if re.search(r"Multi|PitchBend|LFO/|Noise=|/Sub/|Chorus[12]|LPF=0|KeyT=0 Hi|Envelope|Res=", rel):
        continue
    x, sr = load(repo, rel)
    a, b = steady(x, sr)
    f0 = nominal_f0(rel)
    f, jit, err = pitch(x[a:b], sr, f0)
    midi = int(round(69 + 12 * np.log2(f0 / 440)))
    pitches.append(dict(file=rel, midi=midi, freq_hz=f, fit_error_hz=err, cents_vs_a440=cents(f, f0), cents_vs_a442=cents(f, f0 * 442 / 440),
                        counter=COUNTS[midi], clock_hz=f * COUNTS[midi], phase_wander_us_rms=float(jit.std() * 1e6)))
clocks = np.array([p["clock_hz"] for p in pitches])
table = []
midis = np.array(sorted(COUNTS))
counts = np.array([COUNTS[m] for m in midis])
clock = float(np.median(clocks))
f = clock / counts
A = np.c_[equal(midis), np.ones(len(midis))] / f[:, None]
stretch, offset = np.linalg.lstsq(A, np.ones(len(f)), rcond=None)[0]
for m, n, v in zip(midis, counts, f):
    table.append(dict(midi=int(m), counter=int(n), freq_at_median_clock_hz=v, cents_vs_a440=cents(v, equal(m)),
                      cents_error_of_formula=cents(stretch * equal(m) + offset, v)))
by_range = {k: [p["clock_hz"] for p in pitches if k in p["file"] and "8ve" in p["file"]] for k in ("8veDwn", "8veMid", "8veUp")}
print("clock median %.0f min %.0f max %.0f" % (clock, clocks.min(), clocks.max()), {k: np.mean(v) for k, v in by_range.items()})
print("formula f = %.6f*ET %+.4f Hz" % (stretch, offset))
for row in table:
    print(row)

fig, ax = plt.subplots(figsize=(8, 4))
ax.axhline(0, color="#c2c2c2", lw=1)
ax.plot(midis, [r["cents_vs_a440"] for r in table], "o", color=BLUE, ms=7, label="measured (clock / integer count)")
m = np.arange(30, 108)
ax.plot(m, cents(stretch * equal(m) + offset, equal(m)), color=ORANGE, label=f"{stretch:.5f} x ET {offset:+.3f} Hz")
ax.set(xlabel="sounding MIDI note", ylabel="cents versus equal temperament, A4 = 440 Hz", title="DCO tuning: low notes are flat because of the counter table")
ax.legend(loc="lower right")
fig.savefig(os.path.join(img, "dco-tuning.png"))
plt.close(fig)

saws, chain = [], []
fig, ax = plt.subplots(2, 1, figsize=(9, 7), sharex=True)
reference = []
for rel in wavs(repo, "DCO/Sawtooth/*.wav"):
    x, sr = load(repo, rel)
    a, b = steady(x, sr)
    y = x[a:b]
    f, _, _ = pitch(y, sr, nominal_f0(rel))
    fr, H = ideal_saw_transfer(y, sr, f, 20000)
    H2 = H * np.exp(-1j * np.angle(H[0]) * fr / fr[0])
    o = fit_vcf(fr, H2, -105, fixed_k=0.0)
    saws.append(dict(file=rel, peak_to_peak=10 ** (o["gain_db"] / 20), chain_fc_hz=o["fc"], rms_db=o["rms_db"], rms_deg=o["rms_deg"], harmonics=o["n"]))
    reference.append((fr, db(H) - o["gain_db"]))
    print(saws[-1])
fc = float(np.median([s["chain_fc_hz"] for s in saws]))
for (fr, level), s in zip(reference, saws):
    ax[0].semilogx(fr, level, ".", color=BLUE, ms=3)
    ax[1].semilogx(fr, level - db(ota4(fr, fc, 0) * coupling(fr)), ".", color=BLUE, ms=3)
g = np.geomspace(40, 20000, 400)
ax[0].semilogx(g, db(ota4(g, fc, 0) * coupling(g)), color=ORANGE, label=f"model: 4 equal poles at {fc/1000:.1f} kHz, 2 highpass poles at 6.55 Hz")
ax[0].plot([], [], ".", color=BLUE, label="nine saw files, every harmonic, ideal saw removed")
ax[0].set(ylabel="level dB", ylim=(-6, 1), title="Saw path with VCF at 10: an ideal saw through 4 equal poles")
ax[0].legend(loc="lower left")
ax[1].set(ylabel="residual dB", xlabel="Hz", ylim=(-0.4, 0.4))
fig.savefig(os.path.join(img, "saw-chain-response.png"))
plt.close(fig)


def edge_fit(rel, harmonic_f0, kind):
    x, sr = load(repo, rel)
    a, b = steady(x, sr)
    y = x[a:b]
    f, _, _ = pitch(y, sr, harmonic_f0)
    c = harmonics(y, sr, f, int(19000 / f))
    k = np.arange(1, len(c) + 1)
    fr = k * f
    H = coupling(fr) * ota4(fr, fc, 0)
    if kind == "sub":
        c, fr, H, k = c[::2], fr[::2], H[::2], k[::2]

    def model(p):
        return pulse_harmonics(k, p[0], p[1]) * np.exp(-2j * np.pi * fr * p[2] * 1e-6) * H

    def res(p):
        d = (model(p) - c) * np.sqrt(k)
        return np.r_[d.real, d.imag]

    best = None
    for tau in np.linspace(0, 1e6 / f, 60):
        for low in (0.05, 0.17, 0.3, 0.45, 0.5) if kind == "pulse" else (0.5,):
            p = [1.0, low, tau]
            p[0] = np.linalg.norm(c * np.sqrt(k)) / np.linalg.norm(model(p) * np.sqrt(k))
            e = np.sum(res(p) ** 2)
            if best is None or e < best[0]:
                best = (e, p)
    o = least_squares(res, best[1], x_scale=[0.1, 0.01, 2])
    return dict(file=rel, freq_hz=f, peak_to_peak=abs(o.x[0]), low_duty=float(o.x[1]),
                residual_db=float(10 * np.log10(np.sum(np.abs(model(o.x) - c) ** 2) / np.sum(np.abs(c) ** 2))))


pulses = [edge_fit(r, nominal_f0(r), "pulse") for r in wavs(repo, "DCO/PWM/*.wav") if "UpHi" not in r]
subs = [edge_fit(r, 219.86, "sub") for r in wavs(repo, "DCO/Sub/*.wav")]
for r in pulses + subs:
    print(r)

N = 2048


def half_rate_cycle(rel):
    x, sr = load(repo, rel)
    a, b = steady(x, sr)
    f, _, _ = pitch(x[a:b], sr, 439.71)
    return cycle_average(x[a:b], sr, f / 2, N), f


def synth(f, saw, pulse, sub, low=0.504, toggle=0.4985):
    k2 = np.arange(1, int(19000 / (f / 2)))
    k = k2 / 2
    even = k2 % 2 == 0
    c = np.where(even, saw_harmonics(k, saw) + pulse_harmonics(k, pulse, low), 0)
    c = c + np.where(~even, -pulse_harmonics(k2, sub, 0.5) * np.exp(-1j * np.pi * k2 * toggle), 0)
    c = c * coupling(k2 * f / 2) * ota4(k2 * f / 2, fc, 0)
    return (c[:, None] * np.exp(2j * np.pi * np.outer(k2, np.arange(N) / N))).sum(0).real


saw_pp = next(s["peak_to_peak"] for s in saws if "MidMid" in s["file"])
pulse_pp = next(p["peak_to_peak"] for p in pulses if "MidMid" in p["file"])
mix = []
fig, ax = plt.subplots(1, 3, figsize=(13, 3.8), sharey=True)
for a, (rel, sub0) in zip(ax, (("Pse+Saw", 0), ("P+S+Sub=5", 0.15), ("P+S+Sub=10", 0.32))):
    w, f = half_rate_cycle(f"DCO/Mixdown/Juno 60 {rel}.wav")
    best = None
    for sign in (1, -1):
        lin = synth(f, saw_pp, pulse_pp, sign * sub0)
        cc = np.fft.irfft(np.fft.rfft(w) * np.conj(np.fft.rfft(lin)), N)
        if best is None or cc.max() > best[0]:
            best = (cc.max(), int(np.argmax(cc)), sign)
    w = np.roll(w, -best[1])
    flat = np.abs(np.gradient(synth(f, saw_pp, pulse_pp, best[2] * sub0))) < 0.003
    flat &= sig.convolve(~flat, np.ones(41), "same") < 0.5

    def warp(p):
        return p[0] * p[1] * np.tanh((synth(f, saw_pp, pulse_pp, p[3] if sub0 else 0) + p[2]) / p[1])

    def res(p):
        v = warp(p)
        return (v - v.mean() - w + w.mean())[flat]

    o = least_squares(res, [1, 0.7, 0, best[2] * sub0], x_scale=[0.05, 0.1, 0.03, 0.03])
    mix.append(dict(file=rel, gain=o.x[0], tanh_scale_fs=o.x[1], offset=o.x[2], sub_peak_to_peak=abs(o.x[3]), rms_error_db=float(db(np.std(o.fun) / np.std(w)))))
    v = warp(o.x)
    a.plot(np.arange(N) / N * 2, w, color=BLUE, label="measured")
    a.plot(np.arange(N) / N * 2, v - v.mean() + w.mean(), color=ORANGE, lw=1, ls="--", label="linear sum through tanh")
    a.set(title=rel.replace("Pse", "Pulse"), xlabel="DCO periods")
    print(mix[-1])
ax[0].set_ylabel("sample value")
ax[0].legend(loc="lower right")
fig.savefig(os.path.join(img, "dco-mixdown.png"))
plt.close(fig)

vca = {}
base, _ = half_rate_cycle("DCO/Mixdown/Juno 60 VCA=0.wav")
for name in ("+5", "-5"):
    w, _ = half_rate_cycle(f"DCO/Mixdown/Juno 60 VCA={name}.wav")
    best = None
    for shift in np.arange(0, N):
        s = np.roll(base, shift)
        m = (np.abs(w) < 0.85) & (np.abs(np.gradient(s)) < 0.003) & (np.abs(np.gradient(w)) < 0.01)
        if m.sum() < N / 4:
            continue
        g = s[m] @ w[m] / (s[m] @ s[m])
        e = np.std(w[m] - g * s[m]) / np.std(w[m])
        if best is None or e < best[0]:
            best = (e, g)
    vca[name] = dict(gain_db=float(db(best[1])), relative_residual=float(best[0]))
print("VCA level slider", vca)

unison = []
fig, ax = plt.subplots(1, 2, figsize=(11, 3.8))
for a, (rel, f0) in zip(ax, (("Unison/Saw LoA.wav", 109.82), ("Unison/Saw MidA.wav", 439.62))):
    x, sr = load(repo, rel)
    p, q = steady(x, sr)
    f, _, _ = pitch(x[p:q], sr, f0)
    c = harmonics(x[p:q], sr, f, int(19000 / f))
    k = np.arange(1, len(c) + 1)
    H = c / (saw_harmonics(k, 1) * coupling(k * f) * ota4(k * f, fc, 0))
    w = cycle_average(x[p:q], sr, f, 4096)
    d = w - np.roll(w, 20)
    edges = sig.find_peaks(-sig.savgol_filter(d, 41, 2), height=0.1 * np.ptp(w) if f < 200 else 0.06 * np.ptp(w), distance=40)[0]
    start = np.sort((edges - 10) / 4096)

    def res(v):
        e = (H - (v[:6, None] * np.exp(-2j * np.pi * np.outer(v[6:], k))).sum(0)) / np.sqrt(k)
        return np.r_[e.real, e.imag]

    o = least_squares(res, np.r_[np.full(6, 0.06), start], x_scale=np.r_[np.full(6, 0.01), np.full(6, 0.001)])
    t = np.sort(o.x[6:] - o.x[6:].min()) / f * 1e6
    amp = o.x[:6]
    unison.append(dict(file=rel, freq_hz=f, voice_amplitude_pp=amp.tolist(), voice_amplitude_spread_db=float(db(amp.max() / amp.min())), reset_times_us=t.tolist()))
    a.plot(np.arange(4096) / 4096 / f * 1e3, w, color=BLUE)
    a.set(title=f"Unison saw, {f:.1f} Hz: six separate resets", xlabel="ms")
    print(unison[-1])
fig.savefig(os.path.join(img, "unison-saw.png"))
plt.close(fig)

save(out, "dco", dict(
    notes="Frequencies assume the recorder clock is exact (typical error under 50 ppm). Counter values: exact for chord notes and A2..A7, +-1 for MIDI 33. Peak-to-peak values are sample values with full scale = +-1, corrected for coupling and VCF roll-off.",
    master_clock_hz=dict(median=clock, min=float(clocks.min()), max=float(clocks.max()), mean_by_range_switch={k: float(np.mean(v)) for k, v in by_range.items()}),
    counter_table=table, tuning_formula=dict(scale=stretch, offset_hz=offset, reference_a4_hz=440, clock_hz=clock),
    chords=chords, pitch=pitches, saw=saws, pulse=pulses, sub=subs, mixdown_nonlinearity=mix, vca_level_slider_db=vca, unison=unison))
