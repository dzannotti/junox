pub mod audio;
pub mod cases;
pub mod ensemble;
pub mod factory;
pub mod measure;
pub mod motion;
pub mod session;

use std::thread;

pub fn parallel<T: Send, R: Send>(items: Vec<T>, run: impl Fn(T) -> R + Sync) -> Vec<R> {
    let run = &run;
    thread::scope(|scope| {
        let jobs: Vec<_> = items
            .into_iter()
            .map(|item| scope.spawn(move || run(item)))
            .collect();
        jobs.into_iter().map(|job| job.join().unwrap()).collect()
    })
}
