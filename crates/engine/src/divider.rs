pub const LOWEST_NOTE: u8 = 24;
pub const HIGHEST_NOTE: u8 = 108;

const DIVISORS: [u16; 85] = [
    58007, 54751, 51678, 48778, 46040, 43456, 41017, 38715, 36542, 34491, 32556, 30730, 29006,
    27375, 25836, 24385, 23016, 21721, 20501, 19349, 18261, 17235, 16267, 15353, 14491, 13677,
    12909, 12184, 11499, 10854, 10244, 9669, 9126, 8613, 8130, 7674, 7244, 6837, 6453, 6090, 5748,
    5425, 5120, 4833, 4561, 4305, 4064, 3837, 3621, 3417, 3225, 3044, 2873, 2712, 2560, 2416, 2280,
    2152, 2031, 1917, 1810, 1708, 1612, 1522, 1436, 1356, 1280, 1208, 1140, 1076, 1016, 959, 905,
    854, 806, 761, 718, 678, 640, 604, 570, 538, 508, 479, 452,
];

pub fn divisor(note: u8) -> u16 {
    DIVISORS[(note.clamp(LOWEST_NOTE, HIGHEST_NOTE) - LOWEST_NOTE) as usize]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn service_notes_example_gives_442_hz() {
        assert!((1_902_810.0 / f64::from(divisor(69)) - 442.0).abs() < 0.01);
    }

    #[test]
    fn bass_is_stretched_flat_against_a4() {
        let equal = f64::from(divisor(69)) * libm::exp2(33.0 / 12.0);
        let cents = 1200.0 * libm::log2(equal / f64::from(divisor(36)));
        assert!((cents + 2.72).abs() < 0.05, "{cents}");
    }
}
