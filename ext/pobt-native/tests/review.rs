// The build review (service/review.lua) on a real Path of Building for PoE1: skipped without POB_DIR. The test build
// is level 95 with no pantheon chosen; set by hand to level 40, its passives need more than the level has.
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
fn review_poe1() {
    let Some(dir) = std::env::var_os("POB_DIR") else {
        eprintln!("skipped: no POB_DIR");
        return;
    };
    let xml = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/../../src/editor/testdata/build.xml")).unwrap();
    wait_ready(dir);
    call("open", json!({ "xml": xml }));

    let r = call("review.read", json!({}));
    show(&r);
    check_shape(&r);
    assert_eq!(r["level"], 95);
    assert!(find(&r, "pantheon").is_some(), "{}", r["findings"]);

    // a level under what the passives need: POB's own "Required Level"
    call("act", json!({ "path": ["controls", "characterLevel"], "value": "40" }));
    call("settle", json!({}));
    let r = call("review.read", json!({}));
    println!("-- level 40");
    show(&r);
    check_shape(&r);
    let over = find(&r, "points:over").unwrap_or_else(|| panic!("{}", r["findings"]));
    assert_eq!(over["severity"], "high");
    assert!(find(&r, "pantheon").is_none(), "{}", r["findings"]);

    // a main skill with no damage while another has some: a build that deals damage, each of its groups made the main one
    let xml = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/tests/golden/corpus/poe1/chieftain-earthquake.xml")).unwrap();
    call("open", json!({ "xml": xml }));
    call("settle", json!({}));
    assert!(find(&call("review.read", json!({})), "main:noDamage").is_none());
    let groups = call("skills.read", json!({}))["groups"].as_array().unwrap().len();
    let mut seen = 0;
    for g in 1..=groups {
        call("skills.setMain", json!({ "group": g }));
        call("settle", json!({}));
        let revision = call("summary", json!({}))["revision"].clone();
        let r = call("review.read", json!({}));
        assert_eq!(call("summary", json!({}))["revision"], revision);
        assert_eq!(call("sidebar", json!({}))["mainSocketGroup"]["sel"], g);
        assert!(find(&r, "main:barrage").is_none());
        let Some(f) = find(&r, "main:noDamage").cloned() else { continue };
        println!("{}", f["message"]);
        seen += 1;
        call(f["action"]["op"].as_str().unwrap(), f["action"]["args"].clone());
        call("settle", json!({}));
        let r = call("review.read", json!({}));
        assert!(find(&r, "main:noDamage").is_none(), "{}", r["findings"]);
    }
    assert!(seen > 0, "no group of the build is without damage");
}
