"""Does the resonance amplifier also receive the filter input?
Joint fit of the note 02 circuit to the Juno-60 resonance recordings.
Usage: python resonance_fit.py <path to the pendragon-andyh/Juno60 repo>
Needs numpy, scipy, soundfile and gcc."""
import ctypes
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.optimize import least_squares

C_SOURCE = r"""
#include <math.h>
#define VT2 0.0517
static void f(const double*v,double vx,double w,double Ir0,double g,double off,double*d){
 double Ir=Ir0*tanh((g*0.030928*vx-0.014778*v[3]+off)/VT2);
 double e1=526.2*(vx/10e3+v[0]/68e3+Ir),c=0.0081016;
 d[0]=-w*tanh(e1/VT2);d[1]=-w*tanh(c*(v[0]+v[1])/VT2);d[2]=-w*tanh(c*(v[1]+v[2])/VT2);d[3]=-w*tanh(c*(v[2]+v[3])/VT2);}
void run(const double*x,int per2,int cyc,double fs,double fp,double k,double g,double off,double*out,int keep){
 double w=2*M_PI*fp*VT2/0.0081016,Ir0=k*VT2/1004.9,v[4]={0.01,0,0,0},a[4],b[4],c[4],d[4],t[4],h=1/fs;int n=per2/2,o=0;
 for(int q=0;q<cyc;q++)for(int i=0;i<n;i++){double x0=x[2*i],xm=x[2*i+1],x1=x[(2*i+2)%per2];
  if(q>=cyc-keep)out[o++]=v[3];
  f(v,x0,w,Ir0,g,off,a);for(int j=0;j<4;j++)t[j]=v[j]+h/2*a[j];
  f(t,xm,w,Ir0,g,off,b);for(int j=0;j<4;j++)t[j]=v[j]+h/2*b[j];
  f(t,xm,w,Ir0,g,off,c);for(int j=0;j<4;j++)t[j]=v[j]+h*c[j];
  f(t,x1,w,Ir0,g,off,d);for(int j=0;j<4;j++)v[j]+=h/6*(a[j]+2*b[j]+2*c[j]+d[j]);}}
"""
F0, STEPS, HARMONICS = 54.87, 1024, 7
VCA_SCALE = 7.6
FILES = ["LPF=2.5", "LPF2.5 Res=2.5", "LPF2.5 Res=5", "LPF2.5 Res=7.5", "LPF2.5 Res=10"]
OPEN_FILE = "LPF=10"
DOUBLES = ctypes.POINTER(ctypes.c_double)


def build():
    folder = Path(tempfile.mkdtemp())
    (folder / "sim.c").write_text(C_SOURCE)
    subprocess.run(["gcc", "-O3", "-shared", "-fPIC", "sim.c", "-o", "sim.so", "-lm"], cwd=folder, check=True)
    return ctypes.CDLL(str(folder / "sim.so"))


LIB = build()
PHASE = np.arange(2 * STEPS) / (2 * STEPS)
SAW = sum(0.57 / np.pi / h * np.sin(2 * np.pi * h * PHASE) for h in range(1, 200)).astype(float)


def db(a):
    return 20 * np.log10(a + 1e-12)


def vca(v):
    return VCA_SCALE * np.tanh(v / VCA_SCALE)


def simulate(pole, k, path, cycles=70, keep=8):
    out = np.zeros(STEPS * keep)
    d = ctypes.c_double
    LIB.run(SAW.ctypes.data_as(DOUBLES), 2 * STEPS, cycles, d(F0 * STEPS), d(pole), d(k), d(path), d(0),
            out.ctypes.data_as(DOUBLES), keep)
    spectrum = np.abs(np.fft.rfft(vca(out - out.mean()))) * 2 / len(out)
    return db(spectrum[keep::keep][:HARMONICS])


OPEN_MODEL = db(np.abs(np.fft.rfft(vca(6.8 * SAW[::2])))[1:HARMONICS + 1] * 2 / STEPS)


def measure(path):
    x, fs = sf.read(path)
    x = x[:, 0]
    m = int(0.02 * fs)
    level = np.sqrt(np.convolve(x * x, np.ones(m) / m, "same"))
    on = np.flatnonzero(level > 0.3 * level.max())
    n = int(min(1.0, (on[-1] - on[0]) / fs * 0.7) * fs)
    start = (on[0] + on[-1]) // 2 - n // 2
    x, window, t = x[start:start + n], np.blackman(n), np.arange(n) / fs

    def partial(f):
        return abs(np.sum(x * window * np.exp(-2j * np.pi * f * t))) * 2 / window.sum()

    grid = np.linspace(54.6, 55.1, 201)
    f0 = grid[np.argmax([partial(f) for f in grid])]
    grid = f0 * np.linspace(0.9985, 1.0015, 61)
    f0 = grid[np.argmax([partial(3 * f) / partial(3 * f0) + partial(5 * f) / partial(5 * f0) for f in grid])]
    return db(np.array([partial(f0 * h) for h in range(1, HARMONICS + 1)]))


def fit(target, path=None, free_pole=False):
    n = len(target)

    def split(p):
        rest = list(p[n:])
        value = rest.pop(0) if path is None else path
        poles = np.exp(p[0] + np.r_[0, rest]) if free_pole else np.full(n, np.exp(p[0]))
        return poles, np.r_[0, p[1:n]], value

    def error(p):
        poles, ks, value = split(p)
        return np.concatenate([simulate(f, k, value) - OPEN_MODEL - t for f, k, t in zip(poles, ks, target)])

    best = None
    for scale in (0.85, 1.0, 1.1):
        start = [np.log(64)] + [scale * k for k in (0.8, 2.0, 3.6, 4.4)[:n - 1]]
        low, high = [np.log(45)] + [0] * (n - 1), [np.log(95)] + [6] * (n - 1)
        if path is None:
            start, low, high = start + [0.5], low + [-0.5], high + [2.5]
        if free_pole:
            start, low, high = start + [0] * (n - 1), low + [-0.5] * (n - 1), high + [0.5] * (n - 1)
        result = least_squares(error, start, bounds=(low, high), diff_step=1e-4)
        if best is None or result.cost < best.cost:
            best = result
    poles, ks, value = split(best.x)
    rms = np.sqrt(np.mean(best.fun ** 2))
    print(f"  files={n} path={value:.2f}{' (fitted)' if path is None else ''} rms={rms:.2f} dB "
          f"pole={np.round(poles, 1)} k={np.round(ks, 2)}")
    return poles[0], value


def main(repo):
    folder = Path(repo) / "Filter" / "VCF"
    reference = measure(folder / f"Juno 60 {OPEN_FILE}.wav")
    target = [measure(folder / f"Juno 60 {name}.wav") - reference for name in FILES]
    print("Harmonics 1-7, rise in dB against resonance 0")
    for name, t in zip(FILES[1:], target[1:]):
        print(f"  {name:15s}", np.round(t - target[0], 1))
    print("One cutoff for all files. path: 0 = no input to the resonance amplifier, 1 = schematic")
    for n in (3, 4, 5):
        for path in (0.0, 1.0, None):
            fit(target[:n], path)
    print("Cutoff free in each file")
    for path in (0.0, 1.0):
        fit(target[:3], path, free_pole=True)
    print("Blind test: pole from resonance 0, 2.5, 5; only k fitted for resonance 7.5")
    for path in (0.0, 1.0):
        pole, _ = fit(target[:3], path)
        rms, k = min((np.sqrt(np.mean((simulate(pole, k, path) - OPEN_MODEL - target[3]) ** 2)), k)
                     for k in np.arange(2, 4.6, 0.02))
        print(f"  -> path={path:.0f} rms={rms:.2f} dB at k={k:.2f}")


if __name__ == "__main__":
    main(sys.argv[1])
