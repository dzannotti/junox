#[derive(Clone, Copy, Debug, PartialEq)]
pub enum PwmSource {
    Lfo,
    Manual,
    Env,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Range {
    Feet16,
    Feet8,
    Feet4,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum EnvPolarity {
    Positive,
    Negative,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum VcaMode {
    Env,
    Gate,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum ChorusMode {
    Off,
    I,
    II,
    Both,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Patch {
    pub lfo_rate: u8,
    pub lfo_delay: u8,
    pub dco_lfo: u8,
    pub pwm: u8,
    pub pwm_source: PwmSource,
    pub range: Range,
    pub saw: bool,
    pub pulse: bool,
    pub sub: u8,
    pub noise: u8,
    pub hpf: usize,
    pub cutoff: u8,
    pub resonance: u8,
    pub vcf_env: u8,
    pub vcf_env_polarity: EnvPolarity,
    pub vcf_lfo: u8,
    pub vcf_key: u8,
    pub vca_mode: VcaMode,
    pub vca_level: u8,
    pub attack: u8,
    pub decay: u8,
    pub sustain: u8,
    pub release: u8,
    pub chorus: ChorusMode,
}

impl Default for Patch {
    fn default() -> Self {
        Self {
            lfo_rate: 24,
            lfo_delay: 255,
            dco_lfo: 0,
            pwm: 0,
            pwm_source: PwmSource::Manual,
            range: Range::Feet8,
            saw: true,
            pulse: false,
            sub: 0,
            noise: 0,
            hpf: 0,
            cutoff: 255,
            resonance: 0,
            vcf_env: 0,
            vcf_env_polarity: EnvPolarity::Positive,
            vcf_lfo: 0,
            vcf_key: 0,
            vca_mode: VcaMode::Gate,
            vca_level: 128,
            attack: 12,
            decay: 180,
            sustain: 128,
            release: 180,
            chorus: ChorusMode::Off,
        }
    }
}

impl Patch {
    pub fn from_memory(sliders: [u8; 16], switches: [u8; 2], range: Range) -> Self {
        let [
            vcf_env,
            vcf_lfo,
            vcf_key,
            vca_level,
            attack,
            release,
            decay,
            sustain,
            cutoff,
            noise,
            sub,
            resonance,
            pwm,
            lfo_rate,
            dco_lfo,
            lfo_delay,
        ] = sliders;
        let [low, high] = switches;
        let bit = |byte: u8, n: u8| byte >> n & 1 == 1;
        Self {
            lfo_rate,
            lfo_delay,
            dco_lfo,
            pwm,
            pwm_source: match low >> 1 & 3 {
                0 => PwmSource::Lfo,
                1 => PwmSource::Manual,
                _ => PwmSource::Env,
            },
            range,
            saw: bit(high, 2),
            pulse: bit(high, 1),
            sub: if bit(high, 3) { sub } else { 0 },
            noise,
            hpf: [1, 0, 2, 3][usize::from(low >> 3 & 3)],
            cutoff,
            resonance,
            vcf_env,
            vcf_env_polarity: if bit(low, 0) {
                EnvPolarity::Negative
            } else {
                EnvPolarity::Positive
            },
            vcf_lfo,
            vcf_key,
            vca_mode: if bit(low, 5) {
                VcaMode::Env
            } else {
                VcaMode::Gate
            },
            vca_level,
            attack,
            decay,
            sustain,
            release,
            chorus: match (bit(high, 0), bit(high, 4)) {
                (false, false) => ChorusMode::Off,
                (true, false) => ChorusMode::I,
                (false, true) => ChorusMode::II,
                (true, true) => ChorusMode::Both,
            },
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn factory_strings_2_reads_as_the_manual_prints_it() {
        let sliders = [
            0, 0, 255, 73, 162, 167, 0, 255, 177, 0, 0, 0, 149, 59, 0, 255,
        ];
        let patch = Patch::from_memory(sliders, [40, 150], Range::Feet8);
        assert_eq!(
            (patch.saw, patch.pulse, patch.sub, patch.hpf),
            (true, true, 0, 0)
        );
        assert_eq!(patch.pwm_source, PwmSource::Lfo);
        assert_eq!(patch.vca_mode, VcaMode::Env);
        assert_eq!(patch.chorus, ChorusMode::II);
    }
}
