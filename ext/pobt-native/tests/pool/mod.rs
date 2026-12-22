// power_pool.rs and power_pool_poe2.rs: the tree's node power on the pool of workers (host/pool.rs,
// service/pool.lua) against POB's own PowerBuilder alone, on a real Path of Building: every node's power and the most
// of each stat the same, and the heat map and report the page gets. Each stat is calculated alone (no worker), then on
// the pool twice (the workers starting, then started); then the tree changes and both run again (the workers load the
// build anew). Timings are printed (`-- --nocapture`); `POBT_TEST_POOL_BUILD` (a build's XML) runs them on that build
// as well, and `POBT_TEST_POOL_SIZE` sets the workers (4).
use pobt_native::host::service::{request, start, status};
use serde_json::{Value, json};
use std::{path::PathBuf, time::Instant};

fn block<F: std::future::Future>(f: F) -> F::Output {
    tokio::runtime::Builder::new_current_thread().build().unwrap().block_on(f)
}

pub fn call(op: &str, args: Value) -> Value {
    let answer = block(request(op.into(), args.to_string()));
    let v: Value = serde_json::from_str(&answer).unwrap_or_else(|_| panic!("{op}: {answer}"));
    assert!(v.get("err").is_none(), "{op}: {v}");
    v["ok"].clone()
}

/// Starts the service on the POB of `var`; false (skipped) without it.
pub fn started(var: &str) -> bool {
    let Some(dir) = std::env::var_os(var) else {
        eprintln!("skipped: no {var}");
        return false;
    };
    assert_eq!(start(PathBuf::from(dir)), "");
    while status().contains("\"loading\"") {
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
    assert!(status().contains("\"ready\""), "{}", status());
    true
}

/// The calculation of stat `stat` to its end, a step a request as the page does: its last answer and how long.
fn run(stat: usize, depth: &Value) -> (Value, f64) {
    let t = Instant::now();
    call("power.start", json!({ "stat": stat, "depth": depth }));
    loop {
        let s = call("power.step", json!({}));
        assert!(s.get("stale").is_none(), "{s}");
        if s["done"] == true {
            return (s, t.elapsed().as_secs_f64());
        }
        let p = s["progress"].as_f64().unwrap();
        assert!((0.0..=100.0).contains(&p), "{s}");
    }
}

/// Stat `stat` (1-based) within `depth` alone, then on the pool: no node's power differs by more than 1e-6.
fn same(label: &str, stat: usize, depth: Value, warm: bool) {
    let size = std::env::var("POBT_TEST_POOL_SIZE").ok().and_then(|s| s.parse().ok()).unwrap_or(4);
    call("pool.size", json!({ "size": 0 }));
    let (alone, t_alone) = run(stat, &depth);
    call("pool.snapshot", json!({}));
    call("pool.size", json!({ "size": size }));
    let mut times = vec![];
    let mut last = Value::Null;
    for _ in 0..if warm { 2 } else { 1 } {
        let (pooled, t) = run(stat, &depth);
        times.push(t);
        let c = call("pool.compare", json!({}));
        println!("{label}: {} values, {} differ in a bit, {} by more than 1e-6 {}", c["compared"], c["differ"], c["mismatch"], c["examples"]);
        assert!(c["compared"].as_u64().unwrap() > 100, "{c}");
        assert_eq!(c["mismatch"], 0, "{label}: {c}");
        last = pooled;
    }
    // what the page gets: the heat map's colours and the report, the same
    assert_eq!(alone["heat"], last["heat"], "{label}: the heat map");
    assert_eq!(alone["report"], last["report"], "{label}: the report");
    let times: Vec<String> = times.iter().map(|t| format!("{t:.2}s")).collect();
    println!("{label}: alone {t_alone:.2}s, on {size} workers and the service {}", times.join(" then "));
}

/// Every stat the comparison is run on: Offence/Defence, Full DPS, Life, and with a depth, of the build open.
pub fn compare_all(game: &str) {
    let r = call("power.read", json!({}));
    let stats = r["stats"].as_array().unwrap().clone();
    let pos = |name: &str| stats.iter().position(|s| s["stat"] == name).map(|i| i + 1);
    same(&format!("{game} offence/defence"), 1, Value::Null, true);
    if let Some(full) = pos("FullDPS") {
        same(&format!("{game} full DPS"), full, Value::Null, false);
        same(&format!("{game} full DPS (depth 5)"), full, json!(5), false);
    }
    if let Some(life) = pos("Life") {
        same(&format!("{game} life"), life, Value::Null, false);
    }
}

/// The tree changed (a passive allocated or taken away by a click on it, as the page does): the workers load the build
/// anew, and both agree again.
pub fn after_a_change(game: &str, id: u64) {
    call("tree.click", json!({ "id": id }));
    call("settle", json!({}));
    same(&format!("{game} after a change"), 1, Value::Null, false);
}

/// A larger build of `POBT_TEST_POOL_BUILD`, if given, for the timings.
pub fn given_build(game: &str) {
    let Some(path) = std::env::var_os("POBT_TEST_POOL_BUILD") else { return };
    let xml = std::fs::read_to_string(path).unwrap();
    if block(request("open".into(), json!({ "xml": xml }).to_string())).contains("\"err\"") {
        println!("POBT_TEST_POOL_BUILD is not a build of {game}'s Path of Building");
        return;
    }
    call("settle", json!({}));
    compare_all(&format!("{game} (given build)"));
}
