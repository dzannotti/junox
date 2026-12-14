const FRACTION_LIMIT: f64 = 5.0;

pub fn tanh(x: f64) -> f64 {
    if x.abs() > FRACTION_LIMIT {
        return libm::tanh(x);
    }
    let a = x * x;
    let above = 2_027_025.0 + a * (270_270.0 + a * (6_930.0 + 36.0 * a));
    let below = 2_027_025.0 + a * (945_945.0 + a * (51_975.0 + a * (630.0 + a)));
    x * above / below
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stays_within_a_hundred_db_of_the_true_curve() {
        for i in -8000..8000 {
            let x = f64::from(i) / 1000.0;
            assert!((tanh(x) - x.tanh()).abs() < 1e-5, "{x}");
        }
    }
}
