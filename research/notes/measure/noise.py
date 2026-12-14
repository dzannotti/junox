import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from scipy.optimize import least_squares

repo, out, img = args()
plt = plots()


def part(rel, where, ch=0):
    x, sr = load(repo, rel, ch)
    e = smooth_rms(x, int(0.01 * sr))
    i = np.flatnonzero(e > 0.02 * np.percentile(e, 95))
    return (x[int(0.02 * sr) : i[0] - int(0.03 * sr)] if where == "silence" else x[i[0] + int(0.1 * sr) : i[-1] - int(0.1 * sr)]), sr


def a_weight(f):
    f2 = f * f
    return 1.2589 * 12194**2 * f2 * f2 / ((f2 + 20.6**2) * np.sqrt((f2 + 107.7**2) * (f2 + 737.9**2)) * (f2 + 12194**2))


floor = []
fig, ax = plt.subplots(figsize=(9, 4.5))
for rel, label in (("Envelope/Release/Juno 60 Sus5Rel=10.wav", "chorus off"), ("Chorus/Juno 60 SawChorus1.wav", "chorus I"), ("Chorus/Juno 60 PulseChorus2.wav", "chorus II"), ("Chorus/Juno 60 SawChorus1+2.wav", "chorus I+II"),
                   ("DCO/Mixdown/Juno 60 VCA=-5.wav", "VCA level -5"), ("Unison/Saw MidA.wav", "unison session, lower volume knob")):
    for ch in (0, 1) if "horus" in label else (0,):
        y, sr = part(rel, "silence", ch)
        f, p = sig.welch(y, sr, "hann", min(len(y), 16384), scaling="density")
        df = f[1]
        band = (f > 100) & (f < 20000)
        line = {h: float(10 * np.log10(p[max(0, np.argmin(abs(f - h)) - 2) : np.argmin(abs(f - h)) + 3].sum() * df)) for h in (50, 100, 150, 200, 250, 350)}
        floor.append(dict(file=rel, state=label, channel="LR"[ch], seconds=len(y) / sr, rms_dbfs=float(db(y.std())), rms_100hz_20khz_dbfs=float(10 * np.log10(p[band].sum() * df)),
                          a_weighted_dbfs=float(10 * np.log10((p * a_weight(f) ** 2).sum() * df)), mains_lines_dbfs=line,
                          density_2_5khz_dbfs_per_hz=float(10 * np.log10(np.median(p[(f > 2000) & (f < 5000)]) / 0.69)), density_6_9khz_dbfs_per_hz=float(10 * np.log10(np.median(p[(f > 6000) & (f < 9000)]) / 0.69))))
        print(floor[-1])
        if ch == 0 and label in ("chorus off", "chorus I", "chorus I+II"):
            ax.semilogx(f, 10 * np.log10(p), lw=0.7, label=label, color={"chorus off": BLUE, "chorus I": ORANGE, "chorus I+II": AQUA}[label])
ax.set(xlabel="Hz", ylabel="dBFS / Hz", title="Noise floor before the note: mains lines, CPU tones, chorus hiss", xlim=(20, 22050), ylim=(-155, -60))
ax.legend(loc="upper right")
fig.savefig(os.path.join(img, "noise-floor.png"))
plt.close(fig)

y, sr = part("Envelope/Release/Juno 60 Sus5Rel=10.wav", "silence")
f, p = sig.welch(y, sr, "hann", 32768, scaling="spectrum")
lv = 10 * np.log10(p)
peaks = [i for i in sig.find_peaks(lv, prominence=18)[0] if f[i] > 400]
tones = sorted(((round(float(f[i]), 1), round(float(lv[i]), 1)) for i in peaks), key=lambda v: -v[1])[:16]
print("tones", tones)

source = []
fig, ax = plt.subplots(figsize=(8, 4))
for rel, color in (("DCO/Noise/Juno 60 Noise=10.wav", BLUE), ("DCO/Noise/Juno 60 Noise=5.wav", ORANGE)):
    y, sr = part(rel, "note")
    f, p = sig.welch(y, sr, "hann", 1024, scaling="density")
    m = (f > 80) & (f < 19500)
    lv = 10 * np.log10(p)
    vcf = db(ota4(f, 36500.0, 0))
    o = least_squares(lambda q: (lv - q[0] - vcf + 10 * np.log10(1 + (f / np.exp(q[1])) ** 2))[m], [-60, np.log(5000)])
    z = y / y.std()
    source.append(dict(file=rel, rms_dbfs=float(db(y.std())), rms_over_saw_peak_to_peak=float(y.std() / 0.3597), pole_hz=float(np.exp(o.x[1])), fit_rms_db=float(np.std(o.fun)), low_density_dbfs_per_hz=float(o.x[0]), kurtosis=float((z**4).mean()), skewness=float((z**3).mean())))
    print(source[-1])
    ax.semilogx(f, lv, color=color, label=os.path.basename(rel)[8:-4])
    ax.semilogx(f[1:], (o.x[0] + vcf - 10 * np.log10(1 + (f / np.exp(o.x[1])) ** 2))[1:], color="#191919", lw=0.7)
ax.set(xlabel="Hz", ylabel="dBFS / Hz", title="Noise source: white noise through one pole near 5 kHz (lines: fit)", xlim=(50, 21000))
ax.legend(loc="lower left")
fig.savefig(os.path.join(img, "noise-source.png"))
plt.close(fig)
save(out, "noise", dict(notes="Digital levels depend on the Volume knob and interface gain of the recording. Compare them with the saw peak-to-peak of 0.36 in the same session.", floor=floor, idle_tones_hz_dbfs=tones, noise_source=source))
