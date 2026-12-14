import json
import os
import subprocess
import sys

UNITS = {
    "_hz": "hertz", "_db": "decibel", "_dbfs": "decibel re full scale (+-1.0)", "_dbfs_per_hz": "decibel re full scale squared per hertz", "_cents": "cents", "_s": "seconds", "_ms": "milliseconds", "_us": "microseconds", "_deg": "degrees",
    "peak_to_peak, tanh_scale_fs, sub_peak_to_peak, voice_amplitude_pp": "sample value, full scale = +-1.0", "low_duty": "fraction of the period when the pulse output is low",
    "counter, counts": "integer divider value", "vca_threshold, vca_knee, offset, target_over_peak, sustain_over_peak": "fraction of the envelope peak", "feedback_k": "loop gain of 1/((1+s/w)^4+k); 4 = oscillation",
    "file, source": "path in https://github.com/pendragon-andyh/Juno60 at commit beab865"}
here = os.path.dirname(os.path.abspath(__file__))
repo = os.path.abspath(sys.argv[1])
notes = os.path.dirname(here)
for name in ("inventory", "dco", "lfo", "envelope", "vcf", "chorus", "noise"):
    subprocess.run([sys.executable, "-I", os.path.join(here, f"{name}.py"), repo, os.path.join(notes, "measurements.json"), os.path.join(notes, "img")], check=True)
path = os.path.join(notes, "measurements.json")
with open(path) as fh:
    data = json.load(fh)
with open(path, "w") as fh:
    json.dump({"units_by_key_suffix": UNITS, **{k: v for k, v in data.items() if k != "units_by_key_suffix"}}, fh, indent=1)
subprocess.run([sys.executable, "-I", os.path.join(here, "curate.py"), repo, os.path.join(os.path.dirname(notes), "samples", "juno60-hardware")], check=True)
