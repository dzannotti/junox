use std::f64::consts::PI;

use crate::audio::HARDWARE_RATE;

pub type Partial = (f64, f64);

pub fn db(x: f64) -> f64 {
    20.0 * x.max(1e-12).log10()
}

pub fn size((re, im): Partial) -> f64 {
    re.hypot(im)
}

pub fn partial(x: &[f64], hz: f64) -> Partial {
    let n = x.len() as f64;
    let turn = 2.0 * PI * hz / HARDWARE_RATE;
    let (mut re, mut im, mut total) = (0.0, 0.0, 0.0);
    for (i, v) in x.iter().enumerate() {
        let w = blackman_harris(i as f64 / n);
        let a = turn * i as f64;
        re += v * w * a.cos();
        im -= v * w * a.sin();
        total += w;
    }
    (2.0 * re / total, 2.0 * im / total)
}

fn blackman_harris(u: f64) -> f64 {
    let a = 2.0 * PI * u;
    0.35875 - 0.48829 * a.cos() + 0.14128 * (2.0 * a).cos() - 0.01168 * (3.0 * a).cos()
}

pub fn harmonics(x: &[f64], f0: f64, highest_hz: f64) -> Vec<Partial> {
    (1..=(highest_hz / f0) as usize)
        .map(|k| partial(x, f0 * k as f64))
        .collect()
}

pub fn pitch(x: &[f64], near_hz: f64) -> f64 {
    let step = 0.5 * HARDWARE_RATE / x.len() as f64;
    let reach = (0.012 * near_hz / step).ceil() as i32;
    let mut f0 = (-reach..=reach)
        .map(|i| near_hz + f64::from(i) * step)
        .max_by(|a, b| size(partial(x, *a)).total_cmp(&size(partial(x, *b))))
        .unwrap();
    let half = x.len() / 2;
    for _ in 0..4 {
        let (a, b) = (partial(&x[..half], f0), partial(&x[half..2 * half], f0));
        let expected = 2.0 * PI * f0 * half as f64 / HARDWARE_RATE;
        let turn = b.1.atan2(b.0) - a.1.atan2(a.0) - expected;
        let turn = turn - 2.0 * PI * (turn / (2.0 * PI)).round();
        f0 += turn * HARDWARE_RATE / (2.0 * PI * half as f64);
    }
    f0
}

pub fn cents(a: f64, b: f64) -> f64 {
    1200.0 * (a / b).log2()
}

pub fn sounding(x: &[f64]) -> std::ops::Range<usize> {
    let n = (0.01 * HARDWARE_RATE) as usize;
    let level: Vec<f64> = x
        .chunks(n)
        .map(|c| (c.iter().map(|v| v * v).sum::<f64>() / c.len() as f64).sqrt())
        .collect();
    let loudest = level.iter().copied().fold(0.0, f64::max);
    let on = level.iter().position(|v| *v > 0.25 * loudest).unwrap();
    let off = level.iter().rposition(|v| *v > 0.25 * loudest).unwrap();
    on * n..(off + 1) * n
}

pub fn steady(x: &[f64]) -> &[f64] {
    let r = sounding(x);
    let (a, b) = (
        r.start + (0.35 * HARDWARE_RATE) as usize,
        r.end.min(x.len()) - (0.15 * HARDWARE_RATE) as usize,
    );
    &x[a..b.min(a + HARDWARE_RATE as usize)]
}

#[derive(Debug)]
pub struct ToneMatch {
    pub cents: f64,
    pub level_db: f64,
    pub harmonic_rms_db: f64,
    pub worst: (usize, f64),
    pub null_db: f64,
    pub errors_db: Vec<f64>,
}

pub fn compare_tone(
    hardware: &[f64],
    model: &[f64],
    near_hz: f64,
    highest_hz: f64,
    floor_db: f64,
) -> ToneMatch {
    let (fh, fm) = (pitch(hardware, near_hz), pitch(model, near_hz));
    let (h, m) = (
        harmonics(hardware, fh, highest_hz),
        harmonics(model, fm, highest_hz),
    );
    let count = h.len().min(m.len());
    let level: Vec<f64> = h[..count].iter().map(|p| db(size(*p))).collect();
    let used: Vec<usize> = (0..count)
        .filter(|&k| level[k] > floor_db && !in_notch(&level, k))
        .collect();
    let error: Vec<f64> = used
        .iter()
        .map(|&k| db(size(m[k])) - db(size(h[k])))
        .collect();
    let power = |v: &[Partial]| -> f64 { used.iter().map(|&k| size(v[k]).powi(2)).sum() };
    let level_db = 10.0 * (power(&m) / power(&h)).log10();
    let shape: Vec<f64> = error.iter().map(|e| e - level_db).collect();
    let worst = shape
        .iter()
        .zip(&used)
        .max_by(|a, b| a.0.abs().total_cmp(&b.0.abs()))
        .map(|(e, k)| (k + 1, *e))
        .unwrap();
    ToneMatch {
        cents: cents(fm, fh),
        level_db,
        harmonic_rms_db: (shape.iter().map(|e| e * e).sum::<f64>() / shape.len() as f64).sqrt(),
        worst,
        null_db: best_null(&h, &m, &(0..count).collect::<Vec<_>>()),
        errors_db: error,
    }
}

fn in_notch(level: &[f64], k: usize) -> bool {
    const DEPTH_DB: f64 = 6.0;
    let next = level.get(k + 1).copied().unwrap_or(f64::INFINITY);
    k > 0 && level[k] < level[k - 1].min(next) - DEPTH_DB
}

fn best_null(h: &[Partial], m: &[Partial], used: &[usize]) -> f64 {
    let total: f64 = used.iter().map(|&k| size(h[k]).powi(2)).sum();
    let energy: f64 = used.iter().map(|&k| size(m[k]).powi(2)).sum();
    let residual = |turn: f64| -> f64 {
        let overlap: f64 = used
            .iter()
            .map(|&k| {
                let a = turn * (k + 1) as f64;
                let (re, im) = (
                    m[k].0 * a.cos() - m[k].1 * a.sin(),
                    m[k].0 * a.sin() + m[k].1 * a.cos(),
                );
                re * h[k].0 + im * h[k].1
            })
            .sum();
        1.0 - overlap.max(0.0).powi(2) / (energy * total)
    };
    let coarse = 4096;
    let mut best = (0..coarse)
        .map(|i| 2.0 * PI * f64::from(i) / f64::from(coarse))
        .min_by(|a, b| residual(*a).total_cmp(&residual(*b)))
        .unwrap();
    let mut width = 2.0 * PI / f64::from(coarse);
    for _ in 0..40 {
        for t in [best - width, best + width] {
            if residual(t) < residual(best) {
                best = t;
            }
        }
        width *= 0.7;
    }
    10.0 * residual(best).max(1e-12).log10()
}

pub fn level_curve(x: &[f64], hz: f64) -> Vec<f64> {
    let window = (3.0 * HARDWARE_RATE / hz).round() as usize;
    let hop = (0.002 * HARDWARE_RATE) as usize;
    (0..)
        .map(|i| i * hop)
        .take_while(|i| i + window <= x.len())
        .map(|i| size(partial(&x[i..i + window], hz)))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn saw(hz: f64, gain: f64, tilt_db_at_10k: f64) -> Vec<f64> {
        let count = (15_000.0 / hz) as usize;
        (0..HARDWARE_RATE as usize)
            .map(|i| {
                (1..=count)
                    .map(|k| {
                        let f = hz * k as f64;
                        let g = 10f64.powf(tilt_db_at_10k * f / 10_000.0 / 20.0);
                        gain * g / k as f64 * (2.0 * PI * f * i as f64 / HARDWARE_RATE).sin()
                    })
                    .sum()
            })
            .collect()
    }

    #[test]
    fn sees_one_cent() {
        let off = 440.0 * 2f64.powf(1.0 / 1200.0);
        let m = compare_tone(
            &saw(440.0, 0.1, 0.0),
            &saw(off, 0.1, 0.0),
            440.0,
            10_000.0,
            -100.0,
        );
        assert!((m.cents - 1.0).abs() < 0.01, "{m:?}");
        assert!(m.null_db < -60.0, "{m:?}");
    }

    #[test]
    fn sees_half_a_db_of_level_and_of_tilt() {
        let level = compare_tone(
            &saw(440.0, 0.1, 0.0),
            &saw(440.0, 0.1 * 10f64.powf(0.5 / 20.0), 0.0),
            440.0,
            10_000.0,
            -100.0,
        );
        assert!((level.level_db - 0.5).abs() < 0.001 && level.worst.1.abs() < 0.001);
        let tilt = compare_tone(
            &saw(440.0, 0.1, 0.0),
            &saw(440.0, 0.1, 0.5),
            440.0,
            10_000.0,
            -100.0,
        );
        assert!((0.4..0.55).contains(&tilt.worst.1), "{tilt:?}");
    }
}
