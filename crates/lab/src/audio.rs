use std::fs;
use std::io;
use std::path::{Path, PathBuf};

pub const HARDWARE_RATE: f64 = 44_100.0;

pub type Stereo = [Vec<f64>; 2];

pub fn hardware(name: &str) -> Stereo {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../research/samples/juno60-hardware")
        .join(name)
        .with_extension("flac");
    read_flac(&path)
}

fn read_flac(path: &Path) -> Stereo {
    let mut reader =
        claxon::FlacReader::open(path).unwrap_or_else(|e| panic!("{}: {e}", path.display()));
    let info = reader.streaminfo();
    assert_eq!(
        (f64::from(info.sample_rate), info.channels),
        (HARDWARE_RATE, 2)
    );
    let scale = 1.0 / f64::from(1u32 << (info.bits_per_sample - 1));
    let mut out = [Vec::new(), Vec::new()];
    for (i, sample) in reader.samples().enumerate() {
        out[i % 2].push(f64::from(sample.expect("valid FLAC frame")) * scale);
    }
    out
}

pub fn write_wav(path: &Path, audio: &Stereo, rate: u32) -> io::Result<()> {
    let data: Vec<u8> = audio[0]
        .iter()
        .zip(&audio[1])
        .flat_map(|(l, r)| [*l as f32, *r as f32])
        .flat_map(f32::to_le_bytes)
        .collect();
    let mut out = Vec::with_capacity(44 + data.len());
    out.extend(b"RIFF");
    out.extend((36 + data.len() as u32).to_le_bytes());
    out.extend(b"WAVEfmt ");
    out.extend(16u32.to_le_bytes());
    out.extend(3u16.to_le_bytes());
    out.extend(2u16.to_le_bytes());
    out.extend(rate.to_le_bytes());
    out.extend((rate * 8).to_le_bytes());
    out.extend(8u16.to_le_bytes());
    out.extend(32u16.to_le_bytes());
    out.extend(b"data");
    out.extend((data.len() as u32).to_le_bytes());
    out.extend(data);
    fs::write(path, out)
}
