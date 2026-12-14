use junox_lab::cases::tones;
use junox_lab::ensemble::ensembles;
use junox_lab::motion::motions;
use junox_lab::parallel;

fn none_fail(failures: Vec<Option<String>>) {
    let failures: Vec<String> = failures.into_iter().flatten().collect();
    assert!(failures.is_empty(), "\n{}", failures.join("\n"));
}

#[test]
fn held_notes_match_the_recordings() {
    none_fail(parallel(tones(), |tone| {
        let m = tone.run();
        (!tone.limit.holds(&m)).then(|| {
            format!(
                "{}: {:.2} cents, {:.2} dB, {:.2} dB rms, worst {:?}",
                tone.file, m.cents, m.level_db, m.harmonic_rms_db, m.worst
            )
        })
    }));
}

#[test]
fn moving_notes_match_the_recordings() {
    none_fail(parallel(motions(), |motion| {
        let rms = motion.run();
        (rms > motion.limit_rms)
            .then(|| format!("{}: {rms:.2} over {}", motion.file, motion.limit_rms))
    }));
}

#[test]
fn chorus_nulls_against_the_recordings() {
    none_fail(parallel(ensembles(), |case| {
        let m = case.run();
        (m.null_db > case.limit_null_db).then(|| format!("{}: {:.1} dB", case.file, m.null_db))
    }));
}
