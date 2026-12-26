// Supports that wait for something the configuration has off (service/conditions.lua) on Path of Building for PoE2: skipped
// without POB2_DIR. The golden corpus's builds, the build unchanged by asking.
use pobt_native::host::service::{request, start, status};
use serde_json::{Value, json};
use std::path::{Path, PathBuf};

fn block<F: std::future::Future>(f: F) -> F::Output {
    tokio::runtime::Builder::new_current_thread().build().unwrap().block_on(f)
}

fn call(op: &str, args: Value) -> Value {
    let answer = block(request(op.into(), args.to_string()));
    let v: Value = serde_json::from_str(&answer).unwrap_or_else(|_| panic!("{op}: {answer}"));
    assert!(v.get("err").is_none(), "{op}: {answer}");
    v["ok"].clone()
}

/// The build's XML, its lines sorted: POB writes the lines of an item's variant bases in no order of its own.
fn lines() -> Vec<String> {
    let mut lines: Vec<String> = call("export", json!({}))["xml"].as_str().unwrap().lines().map(str::to_string).collect();
    lines.sort();
    lines
}

fn supports(build: &str) -> Vec<(u64, Value)> {
    let file = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/golden/corpus/poe2").join(format!("{build}.xml"));
    call("open", json!({ "xml": std::fs::read_to_string(file).unwrap(), "name": build }));
    call("settle", json!({}));
    let before = (call("summary", json!({}))["revision"].clone(), call("sidebar", json!({})), lines());
    let groups = call("skills.read", json!({}))["groups"].as_array().unwrap().len() as u64;
    let mut out = Vec::new();
    for g in 1..=groups {
        for s in call("conditions.supports", json!({ "group": g }))["supports"].as_array().into_iter().flatten() {
            println!("{build} {g} {s}");
            out.push((g, s.clone()));
        }
    }
    call("settle", json!({}));
    let after = (call("summary", json!({}))["revision"].clone(), call("sidebar", json!({})), lines());
    assert_eq!(before.0, after.0, "{build}: the revision");
    assert_eq!(before.1, after.1, "{build}: the sidebar");
    assert!(before.2 == after.2, "{build}: asking changed the build");
    out
}

#[test]
fn supports_waiting_for_the_configuration() {
    let Some(dir) = std::env::var_os("POB2_DIR") else {
        eprintln!("skipped: no POB2_DIR");
        return;
    };
    assert_eq!(start(PathBuf::from(dir)), "");
    while status().contains("\"loading\"") {
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
    let find = |list: &[(u64, Value)], name: &str| list.iter().find(|(_, s)| s["name"] == name).unwrap_or_else(|| panic!("no {name}")).1.clone();

    let wall = supports("titan-shield-wall");
    let bleed = find(&wall, "Bleed IV");
    assert_eq!(bleed["reason"], "condition");
    assert_eq!(bleed["conditions"], json!(["Is the enemy Bleeding?"]));
    assert!(bleed["share"].as_f64().unwrap().abs() < 0.5 && bleed["met"].as_f64().unwrap() > 20.0, "{bleed}");

    // each is named by what it waits for
    for build in ["blood-mage-entangle", "lich-hexblast", "martial-artist-whirling-assault"] {
        for (_, s) in supports(build) {
            if s["reason"] == "condition" {
                assert!(!s["conditions"].as_array().unwrap().is_empty(), "{s}");
                assert!(s["met"].as_f64().unwrap() > s["share"].as_f64().unwrap(), "{s}");
            }
        }
    }
}
