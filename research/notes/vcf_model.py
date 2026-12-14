"""Juno-60 voice: IR3109 four-pole VCF + BA662 resonance + BA662 VCA, node-level ODE.

Component values: service notes p.9. Run: python vcf_model.py [path-to-pendragon-andyh_Juno60]
With the recordings path, the model is compared with the measured harmonics of a real unit.
"""
import sys
import numpy as np
from scipy.optimize import brentq

VT = 0.02585
C = 240e-12
R14, R6, RF, R5, R2, R3, R1 = 10e3, 560.0, 68e3, 47e3, 1.5e3, 100e3, 1.5e3
MIRROR = 0.9
VCV_FS, VBE = 5.0, 0.58
R_IN1 = 1 / (1 / R14 + 1 / R6 + 1 / RF)
R_INN = 1 / (2 / RF + 1 / R6)
B_INN = R_INN / RF
B_FB = R1 / (R1 + R3)
B_COMP = R2 / (R2 + R5)


def tail_current(pole_hz):
    return pole_hz * 2 * np.pi * C * 2 * VT / B_INN


def loop_gain(i_res):
    return RF * B_FB * MIRROR * i_res / (2 * VT)


def res_current(slider, r_emitter):
    return np.maximum(slider / 10 * VCV_FS - VBE, 0) / r_emitter


def derivative(v, vx, i_tail, i_res):
    v1, v2, v3, v4 = v
    i_fb = MIRROR * i_res * np.tanh((vx * B_COMP - v4 * B_FB) / (2 * VT))
    d1 = R_IN1 * (vx / R14 + v1 / RF + i_fb)
    d2, d3, d4 = B_INN * (v1 + v2), B_INN * (v2 + v3), B_INN * (v3 + v4)
    return -i_tail / C * np.tanh(np.stack([d1, d2, d3, d4]) / (2 * VT))


def simulate(vx, sr, i_tail, i_res, v0=1e-3):
    h = 1 / sr
    vx = np.asarray(vx, float)
    vx = vx[:, None] if vx.ndim == 1 else vx
    i_res = np.atleast_1d(np.asarray(i_res, float))
    v = np.zeros((4, i_res.size))
    v[3] = v0
    out = np.empty((len(vx), i_res.size))
    for n in range(len(vx) - 1):
        a, b = vx[n], vx[n + 1]
        m = 0.5 * (a + b)
        k1 = derivative(v, a, i_tail, i_res)
        k2 = derivative(v + 0.5 * h * k1, m, i_tail, i_res)
        k3 = derivative(v + 0.5 * h * k2, m, i_tail, i_res)
        k4 = derivative(v + h * k3, b, i_tail, i_res)
        out[n] = v[3]
        v = v + h / 6 * (k1 + 2 * k2 + 2 * k3 + k4)
    out[-1] = v[3]
    return out


def vca(v4, i_vca, r_series):
    return 47e3 * MIRROR * i_vca * np.tanh(v4 * 470 / (r_series + 470) / (2 * VT))


def partials(y, sr, f0, count=8):
    w = np.blackman(len(y))
    t = np.arange(len(y)) / sr
    y = y - y.mean()
    return np.array([2 * abs(np.sum(y * w * np.exp(-2j * np.pi * f0 * k * t))) / w.sum() for k in range(1, count + 1)])


def oscillation_frequency(y, sr):
    y = y - y.mean()
    i = np.flatnonzero((y[:-1] < 0) & (y[1:] >= 0))
    z = i - y[i] / (y[i + 1] - y[i])
    return sr * (len(z) - 1) / (z[-1] - z[0])


def linear_onset():
    a1 = R_IN1 / R_INN
    f = lambda w: 3 * np.arctan(w) + np.arctan(w / a1) - np.pi
    w = brentq(f, 0.5, 1.5)
    return (1 + w * w) ** 1.5 * np.sqrt(1 + (w / a1) ** 2), w


def saw(f0, sr, seconds, vpp):
    n = int(sr * seconds)
    ph = (np.arange(n) * f0 / sr) % 1
    return vpp * (0.5 - ph)


def main():
    print(f"stage ratio 1: {R_IN1 / RF:.6f}  stages 2-4: {B_INN:.6f}  DC gain at k=0: {RF / R14:.2f}")
    k_on, w_on = linear_onset()
    i_on = k_on * 2 * VT / (RF * B_FB * MIRROR)
    print(f"linear onset k={k_on:.3f} at {w_on:.4f} x pole; I_res={i_on * 1e6:.1f} uA")
    print(f"I_tail for 248 Hz pole: {tail_current(248) * 1e6:.2f} uA")
    for k in (0, 1, 2, 3, 4):
        comp = (RF / R14 + RF * B_COMP / (RF * B_FB) * k) / (1 + k)
        print(f"  passband gain k={k}: {comp:.3f} = {20 * np.log10(comp / 6.8):+.2f} dB; without compensation {20 * np.log10(1 / (1 + k)):+.2f} dB")

    pole, sr = 248.0, 48000 * 4
    i_tail = tail_current(pole)
    pulse_vx = 14.4 * 3.90e3 / 98.9e3
    r_vca = brentq(lambda r: 2 * vca(pulse_vx / 2 * 6.8, 189e-6, r) - 4.0, 30e3, 120e3)
    print(f"pulse at V4 {pulse_vx * 6.8:.2f} Vpp -> VCA series R for 4 Vpp at TP4 = {r_vca / 1e3:.1f}k (allowed 56..76k)")
    r_e = np.linspace(15e3, 25e3, 11)
    y = simulate(np.zeros(int(sr * 1.0)), sr, i_tail, res_current(10, r_e))[-int(sr * 0.25):]
    for j, r in enumerate(r_e):
        a = np.ptp(y[:, j])
        msg = ""
        if a > 0.05:
            f = oscillation_frequency(y[:, j], sr)
            h = partials(y[:, j], sr, f, 5)
            msg = f" f={f:.1f} Hz THD={100 * np.sqrt((h[1:] ** 2).sum()) / h[0]:.2f}%"
        print(f"  VR1={r - 15e3:6.0f} k={loop_gain(res_current(10, r)):.2f} V4={a:.2f} Vpp TP4={np.ptp(vca(y[:, j], 189e-6, r_vca)):.2f} Vpp{msg}")
    tp4 = np.array([np.ptp(vca(y[:, j], 189e-6, r_vca)) for j in range(len(r_e))])
    r_cal = np.interp(-4.0, -tp4, r_e)
    print(f"calibrated 4 Vpp: R4+VR1 = {r_cal / 1e3:.2f}k, k(10) = {loop_gain(res_current(10, r_cal)):.2f}, "
          f"onset slider = {10 * (i_on * r_cal + VBE) / VCV_FS:.2f}")

    for name, vpp in (("one waveform", 0.57), ("three waveforms", 1.7)):
        s = saw(110, sr, 0.3, vpp)
        for fc in (200.0, 2000.0):
            v = simulate(s, sr, tail_current(fc), [0.0], 0)[-int(sr * 0.2):, 0]
            lin = simulate(s * 1e-3, sr, tail_current(fc), [0.0], 0)[-int(sr * 0.2):, 0] * 1e3
            err = 20 * np.log10(np.std(v - lin) / np.std(lin))
            print(f"{name} fc={fc:.0f}: first OTA peak diff at edge {1e3 * vpp * R_IN1 / R14:.0f} mV, V4 {np.ptp(v):.2f} Vpp, nonlinear residue {err:.0f} dB")

    if len(sys.argv) > 1:
        compare(sys.argv[1], r_cal, r_vca)


def compare(root, r_cal, r_vca):
    import soundfile as sf
    P = root + "/Filter/VCF/Juno 60 "

    def rec(name, f0):
        x, sr = sf.read(P + name)
        x = x[:, 0]
        on = np.argmax(np.abs(x) > 0.25 * np.abs(x).max()) + int(0.35 * sr)
        s = x[on:on + int(1.2 * sr)]
        f = max(np.arange(f0 - 0.4, f0 + 0.4, 0.01), key=lambda q: partials(s, sr, q, 1)[0])
        return partials(s, sr, f, 6), f
    ref, f0 = rec("LPF=10.wav", 55.0)
    sr = 48000
    s = saw(f0, sr, 1.5, 0.571)
    tail = int(sr * 8 / f0)
    sref = partials(vca(6.8 * s[-tail:], 189e-6, r_vca), sr, f0, 6)
    for name, guess in (("2.5", 1.95), ("5", 5.0), ("7.5", 7.5), ("10", 10.0)):
        h, _ = rec(f"LPF2.5 Res={name}.wav", 55.0)
        meas = 20 * np.log10(h / ref)
        fcs, sls = np.meshgrid(np.arange(54, 72, 1.0), np.linspace(max(guess - 1.0, 0), min(guess + 1.0, 10.0), 9))
        fcs, sls = fcs.ravel(), sls.ravel()
        y = simulate(s, sr, tail_current(fcs), res_current(sls, r_cal), 0)[-tail:]
        d = np.array([20 * np.log10(partials(vca(y[:, j], 189e-6, r_vca), sr, f0, 6) / sref) for j in range(len(sls))])
        e = np.sqrt(np.mean((d - meas)[:, :5] ** 2, axis=1))
        j = np.argmin(e)
        print(f"Res={name}: measured {np.round(meas[:5], 1)} model {np.round(d[j][:5], 1)} fc={fcs[j]:.0f} slider={sls[j]:.2f} rms={e[j]:.1f} dB", flush=True)


if __name__ == "__main__":
    main()
