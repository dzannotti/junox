use std::io::{self, Read, Write};

use junox_wasm::{junox_note_off, junox_note_on, junox_render, junox_set, junox_start, read_block};

fn main() -> io::Result<()> {
    let block: u32 = std::env::args().nth(1).map_or(128, |a| a.parse().unwrap());
    let mut score = String::new();
    io::stdin().read_to_string(&mut score)?;
    let mut sound = io::BufWriter::new(io::stdout().lock());
    for line in score.lines() {
        let words: Vec<&str> = line.split_whitespace().collect();
        let number = |i: usize| words[i].parse::<f64>().unwrap();
        match words[0] {
            "start" => junox_start(number(1), number(2) as u32),
            "set" => junox_set(number(1) as u32, number(2)),
            "on" => junox_note_on(number(1) as u32),
            "off" => junox_note_off(number(1) as u32),
            "play" => {
                let mut left = number(1) as u32;
                while left > 0 {
                    let frames = left.min(block);
                    junox_render(frames);
                    let sides = [0, 1].map(|side| read_block(side, frames as usize));
                    for (l, r) in sides[0].iter().zip(&sides[1]) {
                        sound.write_all(&l.to_le_bytes())?;
                        sound.write_all(&r.to_le_bytes())?;
                    }
                    left -= frames;
                }
            }
            other => panic!("unknown word {other}"),
        }
    }
    sound.flush()
}
