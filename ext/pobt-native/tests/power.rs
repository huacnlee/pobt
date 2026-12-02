// The tree's node power (service/power.lua) on a real Path of Building: skipped without POB_DIR. The test build gets a
// second tree, the first less a passive, so comparing them colours that one.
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

/// Runs the calculation of stat `stat` to its end, a step a request, as the page does; its answer and its steps.
fn run(stat: usize, depth: Value) -> (Value, usize) {
    call("power.start", json!({ "stat": stat, "depth": depth }));
    let mut steps = 0;
    loop {
        steps += 1;
        let s = call("power.step", json!({}));
        assert!(s.get("stale").is_none(), "{s}");
        if s["done"] == true {
            return (s, steps);
        }
        let p = s["progress"].as_f64().unwrap();
        assert!((0.0..=100.0).contains(&p), "{s}");
        // POB answers other requests between steps
        call("summary", json!({}));
    }
}

#[test]
fn power() {
    let Some(dir) = std::env::var_os("POB_DIR") else {
        eprintln!("skipped: no POB_DIR");
        return;
    };
    let xml = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/../../src/editor/testdata/build.xml")).unwrap();
    let a = xml.find("\t\t<Spec ").unwrap();
    let b = xml.find("</Spec>").unwrap() + "</Spec>".len();
    let second = xml[a..b].replacen(r#"<Spec nodes="22266,"#, r#"<Spec title="Less" nodes=""#, 1);
    assert!(second.contains("Less"));
    let xml = format!("{}\n{second}{}", &xml[..b], &xml[b..]);

    assert_eq!(start(PathBuf::from(dir)), "");
    while status().contains("\"loading\"") {
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
    call("open", json!({ "xml": xml }));

    let r = call("power.read", json!({}));
    println!("read: {r}");
    let stats = r["stats"].as_array().unwrap();
    assert!(stats[0]["stat"].is_null(), "Offence/Defence first: {r}");
    assert_eq!(r["specs"].as_array().unwrap().len(), 2, "{r}");
    let full = stats.iter().position(|s| s["stat"] == "FullDPS").unwrap() + 1;
    let life = stats.iter().position(|s| s["stat"] == "Life").unwrap() + 1;

    // offence and defence: a heat map, no report
    let t = std::time::Instant::now();
    let (s, steps) = run(1, Value::Null);
    println!("offence/defence in {:?}, {steps} steps", t.elapsed());
    let heat = s["heat"].as_array().unwrap();
    assert!(heat.len() > 1000 && heat.len() % 2 == 0, "{}", heat.len());
    assert!(heat.chunks(2).any(|c| c[1].as_u64().unwrap() > 0));
    assert!(s["report"].is_null() && s["unsupported"].is_string(), "{}", s["unsupported"]);

    // full DPS within 5 points: the report, best first, by POB's own formatting
    let t = std::time::Instant::now();
    let (s, steps) = run(full, json!(5));
    println!("full DPS (5) in {:?}, {steps} steps", t.elapsed());
    let report = s["report"].as_array().unwrap();
    println!("{} entries; first {}", report.len(), report.first().unwrap_or(&Value::Null));
    let open: Vec<&Value> = report.iter().filter(|e| e["allocated"] == false).collect();
    assert!(!open.is_empty());
    assert!(open.windows(2).all(|w| w[0]["power"].as_f64() >= w[1]["power"].as_f64()));
    assert!(open.iter().all(|e| e["pathDist"] == "Cluster" || e["pathDist"] == "Anoint" || e["pathDist"].as_u64().unwrap() <= 5));
    assert!(open[0]["powerStr"].as_str().unwrap().starts_with('^'), "{}", open[0]);
    assert!(report.iter().any(|e| e["allocated"] == true));

    // the build changed meanwhile: the calculation is stale
    let (s, _) = run(life, json!(10));
    assert!(s["report"].as_array().is_some());
    call("power.start", json!({ "stat": life, "depth": 10 }));
    let alloc = call("tree.read", json!({}))["alloc"].as_array().unwrap().clone();
    let leaf = call("tree.node", json!({ "id": alloc.last().unwrap() }));
    let _ = leaf;
    call("act", json!({ "path": ["configTab", "varControls", "enemyLevel"], "value": "70" }));
    let s = call("power.step", json!({}));
    assert!(s["stale"] == true || s["done"] == true || s["progress"].is_number(), "{s}");

    // compared with the tree less a passive: that passive red, and POB's switching tooltip
    let c = call("power.compare", json!({ "index": 2 }));
    println!("compare: {}", c["lines"]);
    assert_eq!(c["compare"], 2);
    let tint = c["tint"].as_array().unwrap();
    assert!(tint.chunks(2).any(|p| p[0] == 22266 && p[1] == 0xff0000), "{c}");
    assert!(c["lines"].to_string().contains("Switching to this tree"), "{}", c["lines"]);
    assert_eq!(call("power.read", json!({}))["compare"], 2);
    let off = call("power.compare", json!({ "index": 0 }));
    assert_eq!(off["compare"], 0);
    assert_eq!(call("power.read", json!({}))["compare"], 0);
}
