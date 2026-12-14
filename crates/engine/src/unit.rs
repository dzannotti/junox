pub const MASTER_CLOCK_HZ: f64 = 1_892_985.0;

pub const BEND_UP_CENTS: f64 = 758.0;
pub const BEND_DOWN_CENTS: f64 = 749.0;
pub const RAMP_OCTAVES_PER_OCTAVE: f64 = 0.078;

pub const PWM_COMPARATOR_LAG_S: f64 = 11e-6;
pub const PWM_COMPARATOR_OFFSET: f64 = -0.0015;

pub const HPF_CORNERS_HZ: [f64; 4] = [0.0, 251.0, 554.0, 1172.0];

pub const VCF_POLE_AT_SLIDER_3_HZ: f64 = 270.0;
pub const VCF_POLE_CEILING_HZ: f64 = 36_500.0;

pub const PITCH_LFO_UP_CENTS: f64 = 250.0;
pub const PITCH_LFO_DOWN_CENTS: f64 = 196.0;

pub const CHORUS_CENTRE_S: [f64; 2] = [3.273e-3, 3.389e-3];
pub const CHORUS_SWEEP_DEPTH_S: [f64; 2] = [1.825e-3, -1.942e-3];
pub const CHORUS_VIBRATO_CENTRE_S: [f64; 2] = [3.303e-3, 3.382e-3];
pub const CHORUS_VIBRATO_DEPTH_S: [f64; 2] = [0.158e-3, 0.163e-3];
pub const CHORUS_WET_GAIN: [f64; 2] = [1.39, 1.37];
pub const CHORUS_RISE_FRACTION: f64 = 0.486;
pub const CHORUS_RATE_I_HZ: f64 = 0.5135;
pub const CHORUS_RATE_II_HZ: f64 = 0.8633;
pub const CHORUS_RATE_BOTH_HZ: f64 = 9.749;
