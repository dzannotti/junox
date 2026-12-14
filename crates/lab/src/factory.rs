use std::sync::LazyLock;

use junox_engine::{Patch, Range};

pub struct Preset {
    pub place: &'static str,
    pub name: &'static str,
    pub patch: Patch,
}

pub static FACTORY: LazyLock<Vec<Preset>> = LazyLock::new(|| {
    include_str!("../../../web/factory.txt")
        .lines()
        .map(parse)
        .collect()
});

fn parse(line: &'static str) -> Preset {
    let mut words = line.splitn(4, ' ');
    let mut word = || words.next().unwrap();
    let (place, feet, memory, name) = (word(), word(), word(), word());
    let byte = |i: usize| u8::from_str_radix(&memory[2 * i..2 * i + 2], 16).unwrap();
    let range = match feet {
        "16" => Range::Feet16,
        "8" => Range::Feet8,
        "4" => Range::Feet4,
        _ => panic!("no range {feet}"),
    };
    Preset {
        place,
        name,
        patch: Patch::from_memory(std::array::from_fn(byte), [byte(16), byte(17)], range),
    }
}
