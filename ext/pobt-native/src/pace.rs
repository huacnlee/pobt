//! How soon an account's site may be asked again in the background, by what its answers say of its limits
//! (`X-Rate-Limit-*`, `Retry-After`; `prices::limits_of`). Every answer an account's calls get is heard; only what no
//! one asked for waits its turn (`turn`).

use std::{
    collections::HashMap,
    sync::{LazyLock, Mutex},
    time::{Duration, Instant},
};

use crate::prices::{Limits, limits_of, wait_secs};

#[derive(Default)]
struct Site {
    limits: Limits,
    answered: Option<Instant>,
    /// The calls answered of the last hour, oldest first.
    sent: Vec<Instant>,
}

static SITES: LazyLock<Mutex<HashMap<String, Site>>> = LazyLock::new(Default::default);

/// The longest a call waits here; longer, it is not made.
const PATIENCE: f64 = 15.0;

/// `host` answered (`answer`, whatever it is).
pub fn heard(host: &str, answer: &Result<ureq::Response, ureq::Error>) {
    let r = match answer {
        Ok(r) => r,
        Err(ureq::Error::Status(_, r)) => r,
        Err(_) => return,
    };
    note(host, limits_of(|h| r.header(h).map(str::to_string)), Instant::now());
}

fn note(host: &str, limits: Limits, now: Instant) {
    let mut sites = SITES.lock().unwrap();
    let site = sites.entry(host.to_string()).or_default();
    site.limits = limits;
    site.answered = Some(now);
    site.sent.retain(|t| now.duration_since(*t) < Duration::from_secs(3600));
    site.sent.push(now);
}

/// The seconds before `host` takes `calls` more.
fn wait(host: &str, calls: usize, now: Instant) -> f64 {
    let sites = SITES.lock().unwrap();
    let Some(site) = sites.get(host) else { return 0.0 };
    let ago = |t: Instant| now.saturating_duration_since(t).as_secs_f64();
    // the calls to come but the last count as sent already
    let mut sent = vec![0.0; calls.saturating_sub(1)];
    sent.extend(site.sent.iter().rev().map(|t| ago(*t)));
    wait_secs(&site.limits, site.answered.map_or(0.0, ago), &sent)
}

/// Waits until `host` takes `calls` more, a few seconds at most; else `rateLimited:<seconds>`.
pub fn turn(host: &str, calls: usize) -> Result<(), String> {
    let secs = wait(host, calls, Instant::now());
    if secs > PATIENCE {
        return Err(format!("rateLimited:{}", secs.ceil() as u64));
    }
    std::thread::sleep(Duration::from_secs_f64(secs));
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn limits(pairs: &[(&str, &str)]) -> Limits {
        limits_of(|h| pairs.iter().find(|(k, _)| *k == h).map(|(_, v)| v.to_string()))
    }

    #[test]
    fn waits_as_the_site_says() {
        let now = Instant::now();
        assert_eq!(wait("a", 2, now), 0.0);
        // refused, for a time it says
        note("a", limits(&[("Retry-After", "90")]), now);
        assert_eq!(wait("a", 1, now), 90.0);
        assert_eq!(turn("a", 1), Err("rateLimited:90".into()));
        assert_eq!(wait("a", 1, now + Duration::from_secs(90)), 0.0);
        // its window nearly full
        note("b", limits(&[("X-Rate-Limit-Rules", "Ip"), ("X-Rate-Limit-Ip", "45:60:120"), ("X-Rate-Limit-Ip-State", "44:60:0")]), now);
        assert_eq!(wait("b", 1, now), 60.0);
        note("b", limits(&[("X-Rate-Limit-Rules", "Ip"), ("X-Rate-Limit-Ip", "45:60:120"), ("X-Rate-Limit-Ip-State", "3:60:0")]), now);
        assert_eq!(wait("b", 2, now), 0.0);
    }
}
