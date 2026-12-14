"""Juno-60 HPF / chorus / output model from service-note component values.

Run:  python chorus_model.py [path/to/pendragon-andyh_Juno60]
Without the path only the component calculations and the BBD self-check run.
"""
import sys
from pathlib import Path

import numpy as np
from scipy.optimize import least_squares, minimize_scalar

PAR = lambda *r: 1 / sum(1 / v for v in r)
db = lambda x: 20 * np.log10(np.abs(x))
TAU = 2 * np.pi

VCC = 15.0
BBD_STAGES = 256

R_BBD_OUT = 12.0e3
WET_LF_GAIN_DB = 2.85


def section(title):
    print(f"\n== {title} ==")


def hpf():
    section("HPF (chorus board IC5, C27-C29, R66, R69)")
    load = PAR(470e3, 33e3)
    for pos, c in ((1, 22e-9), (2, 10e-9), (3, 4.7e-9)):
        print(f"pos {pos}: C={c*1e9:.1f}n R={load/1e3:.2f}k  fc={1/(TAU*load*c):.1f} Hz"
              f"   (README, wrong R=47k: {1/(TAU*47e3*c):.0f} Hz)")


def vca():
    section("Patch VCA (IC6 uPC1252H2, -5.9 mV/dB)")
    for cv in (0, 1, 1.5, 2.5, 4, 5):
        v7 = -39 / 15 * cv + 39 / 150 * VCC
        ec = v7 * 22 / (2200 + 22)
        print(f"CV={cv:>3} V  IC7b={v7:6.2f} V  Ec={ec*1e3:7.2f} mV  gain={ec/-5.9e-3:6.2f} dB")


def lfo_rate(vsat, r7, r_switch, i_path=None, r102=270e3):
    vref = VCC * 3.3e3 / (r102 + 3.3e3) if r102 else 0.0
    amp = vsat * r7 / 47e3
    drive = {"I": PAR(3.9e3 + r_switch, 100e3), "II": PAR(6.8e3 + 2 * r_switch, 100e3), "I+II": 100e3}[i_path]
    v = vsat * drive / (270e3 + drive)
    return v / (100e3 * 0.1e-6) / (4 * amp), amp, vref * (1 + r7 / 47e3)


def lfo():
    section("Chorus LFO (panel board B IC1/IC2)")
    for name, r7, r102 in (("SN265500 up, R7=33k", 33e3, 270e3), ("earlier, R7=39k", 39e3, None)):
        for ron in (0.0, 180.0):
            f = [lfo_rate(13.0, r7, ron, m, r102) for m in ("I", "II", "I+II")]
            print(f"{name}, 4066 Ron={ron:3.0f}: rates " + " / ".join(f"{q[0]:.3f}" for q in f)
                  + f" Hz, peak +-{f[0][1]:.2f} V (Vsat 13), offset {f[0][2]:+.2f} V")
    w = TAU * 9.75 * 150e3 * 1e-6
    tri_h = lambda n: 8 / np.pi**2 * (-1) ** ((n - 1) // 2) / n**2
    t = np.linspace(0, 1, 4000)
    y = sum(tri_h(n) * np.imag(np.exp(1j * TAU * n * t) / (1 + 1j * n * w)) for n in range(1, 60, 2))
    print(f"I+II lowpass R6*C2: fc={1/(TAU*0.15):.3f} Hz, peak ratio to I/II = {y.max():.4f}")


def sweep_delays(c_timing=150e-12, vsat=13.0):
    section("BBD clock oscillator (chorus board TR1-TR5, C3)")
    i_charge = (VCC * 1.8 / 11.8 - 0.62) / 8.2e3
    amp = vsat * 33 / 47
    print(f"charge current {i_charge*1e6:.1f} uA, slope {i_charge/c_timing/1e6:.3f} V/us")
    print(f"delay sensitivity = 256*C/I = {BBD_STAGES*c_timing/i_charge*1e6:.1f} us/V"
          f" -> depth +-{BBD_STAGES*c_timing/i_charge*amp*1e3:.3f} ms for +-{amp:.2f} V")
    for dead in (0.0, 1e-6, 2e-6):
        t = c_timing * (VCC + 0.31) / i_charge + dead
        print(f"reset/dead time {dead*1e6:.0f} us: centre delay {BBD_STAGES*t*1e3:.3f} ms")


def sk_poles(r1, r2, c_boot, c_gnd):
    return np.roots([r1 * r2 * c_boot * c_gnd, (r1 + r2) * c_gnd, 1])


def sk3_den(rb, rl=47e3, ca=2.2e-9, r=22e3, c1=820e-12, c2=680e-12):
    v2 = np.poly1d([r * c2, 1])
    v1 = v2 + r * (np.poly1d([c2, 0]) + np.poly1d([c1, 0]) * (v2 - 1))
    vs = v1 + rb * (v1 / rl + np.poly1d([ca, 0]) * v1 + (v1 - v2) / r)
    return vs.c


def input_poles():
    return np.concatenate([sk_poles(22e3, 22e3, 820e-12, 680e-12),
                           sk_poles(22e3, 22e3, 1800e-12, 270e-12),
                           [-1 / (10e3 * 2.2e-9)]])


def output_poles(rb=R_BBD_OUT):
    return np.concatenate([np.roots(sk3_den(rb)), sk_poles(22e3, 22e3, 1800e-12, 270e-12)])


def unity_dc_residues(p):
    k = np.prod(-p)
    return np.array([k / np.prod([a - b for j, b in enumerate(p) if j != i]) for i, a in enumerate(p)])


def allpole(p, f):
    s = 1j * TAU * np.asarray(f, float)
    return np.prod([-a / (s - a) for a in p], axis=0)


def filters():
    section("Chorus filters")
    for nm, a in (("SK1 820p/680p", (820e-12, 680e-12)), ("SK2 1800p/270p", (1800e-12, 270e-12))):
        w0 = 1 / (22e3 * np.sqrt(a[0] * a[1]))
        print(f"{nm}: f0={w0/TAU:.0f} Hz Q={0.5*np.sqrt(a[0]/a[1]):.4f}")
    for nm, p in (("INPUT", input_poles()), ("OUTPUT", output_poles())):
        r = unity_dc_residues(p)
        print(f"{nm} poles (rad/s) | residues (1/s) | pole f0 (Hz), Q")
        for a, b in zip(p, r):
            if a.imag >= -1e-6:
                print(f"  {a.real:12.1f} {a.imag:+12.1f}j | {b.real:12.1f} {b.imag:+12.1f}j |"
                      f" {abs(a)/TAU:8.1f} {abs(a)/(-2*a.real):.3f}")
    f = np.array([100, 1e3, 2e3, 3e3, 4e3, 5e3, 6e3, 7e3, 8e3, 1e4, 12e3, 15e3, 2e4])
    hi, ho = allpole(input_poles(), f), allpole(output_poles(), f)
    print("f Hz    in dB   out dB   total  +hold@25k  +hold@87k")
    for k, x in enumerate(f):
        tot = db(hi[k] * ho[k])
        print(f"{x:6.0f} {db(hi[k]):7.2f} {db(ho[k]):7.2f} {tot:8.2f} {tot+db(np.sinc(x/25e3)):9.2f} {tot+db(np.sinc(x/87e3)):9.2f}")
    g = np.linspace(200, 2000, 50)
    ph = np.unwrap(np.angle(allpole(input_poles(), g) * allpole(output_poles(), g)))
    print(f"group delay of both filters below 2 kHz: {-np.mean(np.diff(ph)/np.diff(TAU*g))*1e6:.1f} us")
    print("alias rejection at lowest clock 25 kHz: f_in -> f_alias, level re. 1 kHz dry")
    for x in (13e3, 15e3, 18e3, 20e3):
        a = 25e3 - x
        lev = db(allpole(input_poles(), x)) + db(allpole(output_poles(), a)) + db(np.sinc(a / 25e3))
        print(f"  {x/1e3:.0f}k -> {a/1e3:.0f}k : {lev:.1f} dB")


def coupling():
    section("AC coupling corners")
    vol = PAR(10e3, 41.3e3, 102.2e3)
    rows = [("C47 into mux, pos 0", 10e-6, PAR(33e3, 470e3, 33e3)),
            ("C31 into VCA", 10e-6, 33e3),
            ("C6/C18 into BBD (wet only)", 0.1e-6, 100e3 + PAR(20e3, 17e3)),
            ("C12/C24 wet return (wet only)", 1e-6, PAR(22e3, 39.3e3)),
            ("C40/C43 output, volume max", 10e-6, 1.5e3 + vol),
            ("phones 47u, 32 ohm load", 47e-6, 220 + 32)]
    for n, c, r in rows:
        print(f"{n:32s} fc={1/(TAU*r*c):6.2f} Hz")
    print(f"output loss 1.5k into volume (max): {db(vol/(vol+1.5e3)):.2f} dB")
    print(f"level switch M {db(8.3/41.3):.2f} dB, L {db(1.5/41.3):.2f} dB")
    print(f"mix: dry 100/47={db(100/47):.2f} dB, wet 100/39={db(100/39):.2f} dB, wet/dry {db(47/39):.2f} dB")


def bbd_line(u, fs, delay_fn, rb=R_BBD_OUT, gain=1.0):
    """Event-based BBD with exact analogue filters. delay_fn(t) = nominal 256*T_osc in s."""
    T = 1 / fs
    pi, po = input_poles(), output_poles(rb)
    ri, ro = unity_dc_residues(pi), unity_dc_residues(po)
    ai, ao = np.exp(pi * T), np.exp(po * T)
    n_cells = BBD_STAGES // 2
    cells = np.zeros(n_cells)
    xi, xo = np.zeros(5, complex), np.zeros(5, complex)
    idx, held, next_tick = 0, 0.0, 0.0
    y = np.zeros(len(u))
    for n in range(len(u)):
        xi = ai * xi + T * ri * u[n]
        xo = ao * xo
        t0 = n * T
        while next_tick < t0 + T:
            d = next_tick - t0
            new = cells[idx]
            cells[idx] = np.real(np.sum(xi * np.exp(pi * d)))
            idx = (idx + 1) % n_cells
            step = gain * (new - held)
            held = new
            xo = xo + step * ro / po * np.exp(po * (T - d))
            next_tick += delay_fn(next_tick) / n_cells
        if n + 1 < len(u):
            y[n + 1] = gain * held + np.real(np.sum(xo))
    return y


def self_check():
    section("BBD model self-check (static 3.4 ms delay)")
    fs, d = 44100, 3.4e-3
    for f in (1e3, 5e3, 8e3):
        t = np.arange(int(0.2 * fs)) / fs
        y = bbd_line(np.sin(TAU * f * t), fs, lambda _: d)
        s = slice(int(0.05 * fs), None)
        c = 2 * np.mean(y[s] * np.exp(-1j * TAU * f * t[s]) * np.hanning(len(t[s]))) * 2
        want = allpole(input_poles(), f) * allpole(output_poles(), f) * np.sinc(f * d / 128)
        print(f"{f:5.0f} Hz: simulated {db(c):6.2f} dB, analytic {db(want):6.2f} dB")


def falling_edges(x, fs):
    from scipy.ndimage import gaussian_filter1d
    d = -np.diff(gaussian_filter1d(x, 2.0))
    i = np.where((d[1:-1] > d[:-2]) & (d[1:-1] >= d[2:]) & (d[1:-1] > 0.25 * d.max()))[0] + 1
    a, b, c = d[i - 1], d[i], d[i + 1]
    return (i + 0.5 * (a - c) / (a - 2 * b + c) + 0.5) / fs


def triangle(t, f, ph, duty):
    p = (f * t + ph) % 1
    return np.where(p < duty, -1 + 2 * p / duty, 1 - 2 * (p - duty) / (1 - duty))


def lfo_shape(mode, q, t):
    if mode == "1+2":
        a = TAU * (q[2] * t + q[3])
        return q[0] + q[1] * np.sin(a) + q[4] * np.sin(3 * a)
    u = triangle(t, q[2], q[3], q[4])
    return q[0] + q[1] * u + q[5] * (1 - u * u)


def track_delay(x, fs, t0, t1, mode, f0):
    period = 1 / 109.7846
    e = [falling_edges(x[int(t0 * fs):int(t1 * fs), c], fs) + t0 for c in (0, 1)]
    common = np.array([t for t in e[0] if np.min(np.abs(e[1] - t)) < 3e-5])
    ph = (common / period) % 1
    best = ph[np.argmax([np.sum(np.abs((ph - q + 0.5) % 1 - 0.5) < 0.003) for q in ph])]
    dry = common[np.abs((common / period - best + 0.5) % 1 - 0.5) < 0.01]
    n = np.round(dry / period - best)
    dry = np.polyval(np.polyfit(n, dry, 1), np.arange(n.min(), n.max() + 1))
    out = []
    for t in e:
        pts = [(w, (w - d) * 1e3) for d in dry for w in t[(t > d + 8e-4) & (t < d + 7e-3)]
               if np.sum((t > d + 8e-4) & (t < d + 7e-3)) == 1]
        tt, dd = np.array(pts).T
        fits = []
        for p0 in np.arange(0, 1, 0.1):
            q0 = [3.5, 0.16, f0, p0, 0] if mode == "1+2" else [3.5, 1.85, f0, p0, 0.5, 0]
            fits.append(least_squares(lambda q: lfo_shape(mode, q, tt) - dd, q0,
                                      x_scale=[0.1, 0.1, 0.01, 0.1, 0.05, 0.01][:len(q0)]))
        out.append((dd, min(fits, key=lambda s: s.cost)))
    return out


def wet_over_dry(y, fs, t, tau):
    w = np.hanning(len(y))
    cost = lambda f: -sum(abs(np.sum(w * y * np.exp(-1j * TAU * f * k * t))) for k in (5, 10, 20))
    f0 = minimize_scalar(cost, bounds=(109.765, 109.805), method="bounded").x
    rows = []
    for k in range(1, 110):
        b = np.stack([np.exp(1j * TAU * f0 * k * t), np.exp(1j * TAU * f0 * k * (t - tau))])
        c = np.linalg.solve((b.conj() * w) @ b.T, (b.conj() * w) @ y)
        rows.append((k * f0, abs(c[1] / c[0])))
    return np.array(rows).T


def compare(repo):
    import soundfile as sf
    section("Comparison with the Juno-60 WAV recordings")
    for mode, f0, t0, t1 in (("1", 0.51, 1.0, 4.9), ("2", 0.86, 1.5, 5.1), ("1+2", 9.75, 1.5, 5.2)):
        x, fs = sf.read(repo / "Chorus" / f"Juno 60 SawChorus{mode}.wav", always_2d=True)
        for ch, (dd, s) in enumerate(track_delay(x, fs, t0, t1, mode, f0)):
            q = s.x
            print(f"mode {mode:3s} ch{ch}: rate {q[2]:.4f} Hz centre {q[0]:.3f} ms depth +-{abs(q[1]):.4f} ms"
                  f" min {dd.min():.3f} max {dd.max():.3f} fit rms {1e3*np.sqrt(np.mean(s.fun**2)):.1f} us")
            if mode == "1":
                n = np.arange(int((t0 + 0.05) * fs), int((t1 - 0.1) * fs))
                t = n / fs
                f, wd = wet_over_dry(x[n, ch], fs, t, lfo_shape(mode, q, t) * 1e-3)
                fcp = 128 / (q[0] * 1e-3 - 0.12e-3)
                m = WET_LF_GAIN_DB + db(allpole(input_poles(), f) * allpole(output_poles(), f) * np.sinc(f / fcp))
                for k in (1, 9, 18, 27, 36, 45, 54, 64, 73, 82, 91):
                    print(f"     {f[k]:6.0f} Hz wet/dry measured {db(wd[k]):7.2f} dB  model {m[k]:7.2f} dB")
    base = None
    for pos in range(4):
        x, fs = sf.read(repo / "Filter" / "HPF" / f"Juno 60 HPF={pos} LowA.wav", always_2d=True)
        y = x[int(0.6 * fs):int(1.8 * fs), 0]
        t = np.arange(len(y)) / fs
        w = np.hanning(len(y))
        amp = lambda f: abs(np.sum(w * y * np.exp(-1j * TAU * f * t)))
        f0 = minimize_scalar(lambda f: -sum(amp(f * k) for k in range(1, 12)), bounds=(109.78, 109.84), method="bounded").x
        h = np.array([amp(f0 * k) for k in range(1, 70)])
        if base is None:
            base = h
            continue
        f, d = f0 * np.arange(1, 70), db(h / base)
        s = least_squares(lambda q: q[0] - 10 * np.log10(1 + (q[1] / f) ** 2) - d, [0, 300])
        print(f"HPF pos {pos}: measured first-order fc {s.x[1]:.1f} Hz (fit rms {np.sqrt(np.mean(s.fun**2)):.3f} dB)")


if __name__ == "__main__":
    hpf()
    vca()
    lfo()
    sweep_delays()
    filters()
    coupling()
    self_check()
    if len(sys.argv) > 1:
        compare(Path(sys.argv[1]))
