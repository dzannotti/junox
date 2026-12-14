import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *

repo, out, _ = args()
rows = []
for rel in wavs(repo):
    info = sf.info(os.path.join(repo, rel))
    x, sr = sf.read(os.path.join(repo, rel), always_2d=True)
    raw = sf.read(os.path.join(repo, rel), dtype="int32", always_2d=True)[0] >> 8
    peak = np.abs(x).max()
    tail = len(x) - 1 - np.flatnonzero(np.abs(x).max(1) > 0)[-1]
    used = np.bitwise_or.reduce(np.abs(raw).ravel())
    on, _ = note_region(x.mean(1), sr, 0.02)
    head = x[int(0.02 * sr) : max(on - int(0.03 * sr), int(0.04 * sr))]
    run = np.abs(x) > 0.999
    f, p = sig.welch(x[:, 0], sr, nperseg=4096)
    rows.append(dict(
        file=rel, rate_hz=sr, subtype=info.subtype, channels=x.shape[1], seconds=round(len(x) / sr, 3),
        peak_dbfs=round(float(db(peak)), 2), dc=float(x.mean()), full_scale_samples=int(run.sum()),
        lead_in_s=round(on / sr, 3), lead_in_noise_dbfs=round(float(db(head.std())), 1),
        zero_padded_tail_s=round(tail / sr, 3), lsb_used=bool(used & 1),
        left_right_gain_db=round(float(db(x[:, 1].std() / x[:, 0].std())), 3),
        ratio_21k8_to_20k_db=round(float(10 * np.log10(p[np.argmin(abs(f - 21800))] / p[np.argmin(abs(f - 20000))])), 1)))
save(out, "inventory", rows)
gains = [r["left_right_gain_db"] for r in rows if "Chorus" not in r["file"] or "Chorus0" in r["file"]]
print(len(rows), "files", {(r["rate_hz"], r["subtype"], r["channels"]) for r in rows})
print("peaks", min(r["peak_dbfs"] for r in rows), max(r["peak_dbfs"] for r in rows))
print("clipped", [(r["file"], r["full_scale_samples"]) for r in rows if r["full_scale_samples"]])
print("noise", np.percentile([r["lead_in_noise_dbfs"] for r in rows], [0, 10, 50, 90, 100]))
print("24 bit LSB used in", sum(r["lsb_used"] for r in rows), "L/R gain", np.min(gains), np.max(gains))
print("zero padded", sum(r["zero_padded_tail_s"] > 0.001 for r in rows), "seconds", sum(r["seconds"] for r in rows))
