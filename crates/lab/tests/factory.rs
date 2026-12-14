use junox_lab::factory::FACTORY;
use junox_lab::parallel;
use junox_lab::session::Take;

#[test]
fn every_factory_patch_sounds() {
    let peaks = parallel(FACTORY.iter().collect(), |preset| {
        let [left, _] = Take::new(preset.patch, &[60]).gate(3.0, 3.0).record();
        let peak = left.iter().fold(0.0f64, |a, b| a.max(b.abs()));
        (preset.place, preset.name, peak)
    });
    let silent: Vec<_> = peaks
        .iter()
        .filter(|p| !(0.005..4.0).contains(&p.2))
        .collect();
    assert_eq!(peaks.len(), 112);
    assert!(silent.is_empty(), "{silent:?}");
}
