// The build review (service/review.lua) on Path of Building for PoE2: skipped without POB2_DIR. A new build with
// Fireball alone, raised to level 70: naked and unsupported.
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

fn findings(r: &Value) -> &Vec<Value> {
    r["findings"].as_array().unwrap()
}

fn find<'a>(r: &'a Value, id: &str) -> Option<&'a Value> {
    findings(r).iter().find(|f| f["id"] == id)
}

fn show(r: &Value) {
    for f in findings(r) {
        println!("{:6} {:12} {} | {}", f["severity"].as_str().unwrap(), f["area"].as_str().unwrap(), f["message"].as_str().unwrap(), f["fix"].as_str().unwrap());
    }
}

// Every finding is whole, and they come worst first.
fn check_shape(r: &Value) {
    let rank = |s: &str| match s {
        "high" => 3,
        "medium" => 2,
        "low" => 1,
        _ => panic!("severity {s}"),
    };
    let mut last = 3;
    for f in findings(r) {
        for k in ["id", "severity", "area", "message", "fix", "code", "fixCode"] {
            assert!(f[k].as_str().is_some_and(|s| !s.is_empty()), "{k} in {f}");
        }
        assert!(f["args"].is_array(), "{f}");
        let s = rank(f["severity"].as_str().unwrap());
        assert!(s <= last, "not worst first: {}", r["findings"]);
        last = s;
    }
}

fn wait_ready(dir: std::ffi::OsString) {
    assert_eq!(start(PathBuf::from(dir)), "");
    while status().contains("\"loading\"") {
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
}

#[test]
fn review_poe2() {
    let Some(dir) = std::env::var_os("POB2_DIR") else {
        eprintln!("skipped: no POB2_DIR");
        return;
    };
    wait_ready(dir);
    call("new", json!({}));
    let g = call("skills.newGroup", json!({}))["group"].as_u64().unwrap();
    call("skills.setGem", json!({ "group": g, "id": "Metadata/Items/Gems/SkillGemFireball" }));
    call("settle", json!({}));
    call("act", json!({ "path": ["controls", "characterLevel"], "value": "70" }));
    call("settle", json!({}));

    let r = call("review.read", json!({}));
    show(&r);
    check_shape(&r);
    assert_eq!(r["level"], 70);
    // naked and unsupported: every resistance short, the main skill alone, the gear slots empty, no pantheon in PoE2
    assert_eq!(find(&r, "resist:FireResist").map(|f| f["severity"].clone()), Some(json!("high")), "{}", r["findings"]);
    assert_eq!(find(&r, "main:supports").map(|f| f["args"][1].clone()), Some(json!(0)), "{}", r["findings"]);
    let empty = find(&r, "gear:empty").unwrap_or_else(|| panic!("{}", r["findings"]));
    assert!(empty["args"][0].as_array().unwrap().contains(&json!("Boots")), "{empty}");
    assert!(find(&r, "pantheon").is_none(), "{}", r["findings"]);
    assert!(find(&r, "pool:low").is_some(), "{}", r["findings"]);
}
