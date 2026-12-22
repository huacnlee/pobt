// Planning N points of the tree (service/power.lua `plan*`) on Path of Building for PoE2: skipped without POB2_DIR. A
// new build planned for Life, the build unchanged by planning; then the plan allocated, as one change.
use pobt_native::host::service::{request, start, status};
use serde_json::{Value, json};
use std::path::PathBuf;

fn block<F: std::future::Future>(f: F) -> F::Output {
    tokio::runtime::Builder::new_current_thread().build().unwrap().block_on(f)
}

fn call(op: &str, args: Value) -> Value {
    let answer = block(request(op.into(), args.to_string()));
    let v: Value = serde_json::from_str(&answer).unwrap_or_else(|_| panic!("{op}: {answer}"));
    assert!(v.get("err").is_none(), "{op}: {v}");
    v["ok"].clone()
}

/// Plans `points` points for stat `stat` to the end, a step a request as the page does: its last answer and its steps.
fn plan(stat: usize, points: u32) -> (Value, usize) {
    call("power.planStart", json!({ "stat": stat, "points": points }));
    let mut steps = 0;
    let mut last = 0.0;
    loop {
        steps += 1;
        let s = call("power.planStep", json!({}));
        assert!(s.get("stale").is_none(), "{s}");
        let p = s["progress"].as_f64().unwrap();
        assert!((0.0..=100.0).contains(&p) && p >= last, "{s}");
        last = p;
        if s["done"] == true {
            return (s, steps);
        }
        // POB answers other requests between steps
        call("summary", json!({}));
    }
}

/// The build as far as a plan could change it: its allocated passives, its revision, its sidebar.
fn snapshot() -> (Vec<u64>, Value, Value) {
    let mut alloc: Vec<u64> = call("tree.read", json!({}))["alloc"].as_array().unwrap().iter().map(|v| v.as_u64().unwrap()).collect();
    alloc.sort();
    (alloc, call("summary", json!({}))["revision"].clone(), call("sidebar", json!({})))
}

/// What every plan holds to: steps within the budget, each gaining, totals adding up, the nodes of each step new.
fn check(s: &Value, points: u32, alloc: &[u64]) {
    let steps = s["steps"].as_array().unwrap();
    let mut spent = 0;
    let mut total = 0.0;
    let mut seen = std::collections::HashSet::new();
    for st in steps {
        let nodes = st["nodes"].as_array().unwrap();
        let cost = st["cost"].as_u64().unwrap();
        assert_eq!(nodes.len() as u64, cost, "{st}");
        assert_eq!(nodes.last().unwrap()["id"], st["id"], "{st}");
        for n in nodes {
            let id = n["id"].as_u64().unwrap();
            assert!(!alloc.contains(&id) && seen.insert(id), "{st}");
        }
        let gain = st["gain"].as_f64().unwrap();
        assert!(gain > 0.0, "{st}");
        total += gain;
        assert!((st["total"].as_f64().unwrap() - total).abs() <= 1e-6 * total.abs().max(1.0), "{st}");
        assert!(st["gainStr"].as_str().unwrap().starts_with('^'), "{st}");
        spent += cost;
    }
    assert_eq!(s["spent"].as_u64().unwrap(), spent);
    assert!(spent <= points as u64);
}

#[test]
fn plan_points_poe2() {
    let Some(dir) = std::env::var_os("POB2_DIR") else {
        eprintln!("skipped: no POB2_DIR");
        return;
    };
    assert_eq!(start(PathBuf::from(dir)), "");
    while status().contains("\"loading\"") {
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
    call("new", json!({}));
    call("settle", json!({}));

    let stats = call("power.read", json!({}))["stats"].as_array().unwrap().clone();
    let life = stats.iter().position(|s| s["stat"] == "Life").unwrap() + 1;
    let before = snapshot();
    let t = std::time::Instant::now();
    let (s, steps) = plan(life, 8);
    println!("life (8) in {:?}, {steps} steps: base {} spent {}", t.elapsed(), s["base"], s["spent"]);
    for st in s["steps"].as_array().unwrap() {
        println!("  {} ({}): {} {} -> {}", st["name"], st["cost"], st["gainStr"], st["totalStr"], st["valueStr"]);
    }
    check(&s, 8, &before.0);
    assert!(!s["steps"].as_array().unwrap().is_empty(), "{s}");
    let first = &s["steps"].as_array().unwrap()[0];
    let node = call("tree.node", json!({ "id": first["id"] }));
    assert_eq!(node["path"].as_array().unwrap().len() as u64, first["cost"].as_u64().unwrap(), "{node}");
    assert_eq!(snapshot(), before);

    // the whole plan allocated, as one change
    let picked: Vec<Value> = s["steps"].as_array().unwrap().iter().map(|st| json!(st["nodes"].as_array().unwrap().iter().map(|n| n["id"].clone()).collect::<Vec<_>>())).collect();
    let r = call("power.planApply", json!({ "steps": picked }));
    assert_eq!(r["done"], true, "{r}");
    call("settle", json!({}));
    let after = snapshot();
    let mut want = before.0.clone();
    for ids in &picked {
        want.extend(ids.as_array().unwrap().iter().map(|v| v.as_u64().unwrap()));
    }
    want.sort();
    assert_eq!(after.0, want);
    let lines = after.2["lines"].as_array().unwrap();
    let life_line = lines.iter().find(|l| l["left"].as_str().is_some_and(|t| t.contains("Life:"))).unwrap();
    // as planned, the attribute passives on the way allocated as Strength
    let planned = s["steps"].as_array().unwrap().last().unwrap()["valueStr"].as_str().unwrap();
    println!("life after: {life_line}, planned {planned}");
    assert!(life_line["right"].as_str().unwrap().ends_with(planned), "{life_line} {planned}");
}
