use std::io::{self, Write};

use junox_engine::{Engine, Phases};
use junox_lab::audio::HARDWARE_RATE;
use junox_lab::factory::FACTORY;

fn main() -> io::Result<()> {
    let words: Vec<String> = std::env::args().skip(1).collect();
    let [place, gate_s, length_s, chords @ ..] = words.as_slice() else {
        panic!("usage: render PLACE GATE_S LENGTH_S KEY[,KEY...] ...");
    };
    let patch = FACTORY.iter().find(|p| p.place == place).unwrap().patch;
    let samples = |s: &str| (s.parse::<f64>().unwrap() * HARDWARE_RATE) as usize;
    let (gate, length) = (samples(gate_s), samples(length_s));
    let mut sound = io::BufWriter::new(io::stdout().lock());
    for chord in chords {
        let keys: Vec<u8> = chord.split(',').map(|k| k.parse().unwrap()).collect();
        let mut engine = Engine::new(HARDWARE_RATE, patch, Phases::default(), 1).without_hiss();
        for _ in 0..samples("0.5") {
            engine.frame();
        }
        for &key in &keys {
            engine.note_on(key);
        }
        for i in 0..length {
            if i == gate {
                keys.iter().for_each(|&key| engine.note_off(key));
            }
            for sample in engine.frame() {
                sound.write_all(&(sample as f32).to_le_bytes())?;
            }
        }
    }
    sound.flush()
}
