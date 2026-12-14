export const LOWEST_KEY = 36;
export const HIGHEST_KEY = 96;

export const MASTER_CLOCK_HZ = 1_892_985;

export const BEND_UP_CENTS = 758;
export const BEND_DOWN_CENTS = 749;
export const RAMP_OCTAVES_PER_OCTAVE = 0.078;

export const PWM_COMPARATOR_LAG_S = 11e-6;
export const PWM_COMPARATOR_OFFSET = -0.0015;

export const HPF_CORNERS_HZ = [0, 251, 554, 1172];

export const VCF_POLE_AT_SLIDER_3_HZ = 270;
export const VCF_POLE_CEILING_HZ = 36_500;

export const PITCH_LFO_UP_CENTS = 250;
export const PITCH_LFO_DOWN_CENTS = 196;

export const CHORUS_SIDES = [
  { centre: 3.273e-3, sweep: 1.825e-3, vibratoCentre: 3.303e-3, vibrato: 0.158e-3, wet: 1.39 },
  { centre: 3.389e-3, sweep: -1.942e-3, vibratoCentre: 3.382e-3, vibrato: 0.163e-3, wet: 1.37 },
];
export const CHORUS_RISE_FRACTION = 0.486;
export const CHORUS_RATES_HZ = [0.5135, 0.5135, 0.8633, 9.749];
