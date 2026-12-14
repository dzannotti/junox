use junox_lab::cases::tones;
use junox_lab::ensemble::ensembles;
use junox_lab::motion::{Metric, motions};
use junox_lab::parallel;

fn chosen<T>(mut items: Vec<T>, keep: impl Fn(&T) -> bool) -> Vec<T> {
    items.retain(keep);
    items
}

fn main() {
    let only = std::env::args().nth(2);
    let wanted = |file: &str| only.as_ref().is_none_or(|o| file.contains(o.as_str()));
    println!(
        "{:34} {:>7} {:>7} {:>7} {:>13} {:>7}",
        "file", "cents", "level", "rms dB", "worst dB (h)", "null"
    );
    for line in parallel(chosen(tones(), |c| wanted(c.file)), |tone| {
        let m = tone.run();
        format!(
            "{:34} {:7.2} {:7.2} {:7.2} {:7.2} ({:3}) {:7.1}",
            tone.file, m.cents, m.level_db, m.harmonic_rms_db, m.worst.1, m.worst.0, m.null_db
        )
    }) {
        println!("{line}");
    }
    let settle = std::env::args().any(|a| a == "--settle");
    println!("\n{:38} {:>6}", "file", "rms");
    for line in parallel(chosen(motions(), |c| wanted(c.file)), |motion| {
        let (motion, error) = if settle {
            motion.settle()
        } else {
            (motion.clone(), motion.run())
        };
        let unit = match motion.metric {
            Metric::Db => "dB",
            Metric::PercentOfOpenPulse => "% ",
            Metric::Cents => "c ",
        };
        let values = if settle {
            format!("{:.3?}", motion.unknown_values())
        } else {
            String::new()
        };
        format!("{:38} {error:6.2} {unit} {values}", motion.file)
    }) {
        println!("{line}");
    }
    println!("\n{:38} {:>6}", "file", "null");
    for line in parallel(chosen(ensembles(), |c| wanted(c.file)), |case| {
        let m = if settle { case.settle() } else { case.run() };
        format!(
            "{:38} {:6.1} dB  level {:5.2} dB  chorus phase {:.4}",
            case.file, m.null_db, m.level_db, m.chorus_phase
        )
    }) {
        println!("{line}");
    }
}
