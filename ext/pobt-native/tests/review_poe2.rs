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
    // a build with no skill in use, which one that is takes away
    let r = call("review.read", json!({}));
    check_shape(&r);
    assert_eq!(find(&r, "main:none").map(|f| f["code"].clone()), Some(json!("skillNone")), "{}", r["findings"]);
    let g = call("skills.newGroup", json!({}))["group"].as_u64().unwrap();
    call("skills.setGem", json!({ "group": g, "id": "Metadata/Items/Gems/SkillGemFireball" }));
    call("settle", json!({}));
    call("act", json!({ "path": ["controls", "characterLevel"], "value": "70" }));
    call("settle", json!({}));

    let r = call("review.read", json!({}));
    show(&r);
    check_shape(&r);
    assert_eq!(r["level"], 70);
    assert!(find(&r, "main:none").is_none(), "{}", r["findings"]);
    // naked and unsupported: every resistance short, the main skill alone, the gear slots empty, no pantheon in PoE2
    assert_eq!(find(&r, "resist:FireResist").map(|f| f["severity"].clone()), Some(json!("high")), "{}", r["findings"]);
    assert_eq!(find(&r, "main:supports").map(|f| f["args"][1].clone()), Some(json!(0)), "{}", r["findings"]);
    let empty = find(&r, "gear:empty").unwrap_or_else(|| panic!("{}", r["findings"]));
    assert!(empty["args"][0].as_array().unwrap().contains(&json!("Boots")), "{empty}");
    assert!(find(&r, "pantheon").is_none(), "{}", r["findings"]);
    assert!(find(&r, "pool:low").is_some(), "{}", r["findings"]);

    // a main skill with no damage (Malice, an aura) while another has some: named, and made the main one by its action
    open("tactician-malice");
    let before = state();
    let r = call("review.read", json!({}));
    show(&r);
    check_shape(&r);
    assert!(state() == before, "the review changed the build");
    let f = find(&r, "main:noDamage").unwrap_or_else(|| panic!("{}", r["findings"])).clone();
    assert_eq!(f["args"][0], "Malice");
    assert!(find(&r, "main:barrage").is_none());
    call(f["action"]["op"].as_str().unwrap(), f["action"]["args"].clone());
    call("settle", json!({}));
    let r = call("review.read", json!({}));
    assert!(find(&r, "main:noDamage").is_none(), "{}", r["findings"]);

    // Barrage's repeats, counted in every shot
    open("deadeye-snipe");
    let before = state();
    let r = call("review.read", json!({}));
    show(&r);
    check_shape(&r);
    assert!(state() == before, "the review changed the build");
    let f = find(&r, "main:barrage").unwrap_or_else(|| panic!("{}", r["findings"]));
    let n = |i: usize| f["args"][i].as_str().unwrap().replace(',', "").parse::<f64>().unwrap();
    assert!(n(1) > n(2) * 5.0 && n(2) > 0.0, "{f}");
    // more Spirit reserved than there is, by how much: over, reserved, total
    let f = findings(&r).iter().find(|f| f["code"] == "spiritOver").unwrap_or_else(|| panic!("{}", r["findings"]));
    let n = |i: usize| f["args"][i].as_f64().unwrap();
    assert!(n(0) > 0.0 && n(1) - n(2) == n(0), "{f}");
    assert!(find(&r, "main:noDamage").is_none(), "{}", r["findings"]);

    // a minion's damage is damage
    for build in builds() {
        open(&build);
        let r = call("review.read", json!({}));
        for id in ["main:noDamage", "main:barrage"] {
            if let Some(f) = find(&r, id) {
                println!("{build}: {}", f["message"]);
            }
        }
        let out = call("sidebar", json!({}));
        let dps = out["lines"].as_array().unwrap().iter().any(|l| l["left"].as_str().is_some_and(|s| s.contains("DPS")));
        assert!(!dps || find(&r, "main:noDamage").is_none(), "{build}: {}", r["findings"]);
    }
}

fn corpus() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/golden/corpus/poe2")
}

fn builds() -> Vec<String> {
    let mut list: Vec<String> =
        std::fs::read_dir(corpus()).unwrap().filter_map(|f| Some(f.unwrap().file_name().to_str()?.strip_suffix(".xml")?.to_string())).collect();
    list.sort();
    list
}

fn open(build: &str) {
    call("open", json!({ "xml": std::fs::read_to_string(corpus().join(format!("{build}.xml"))).unwrap(), "name": build }));
    call("settle", json!({}));
}

/// The build and what is shown of it; its XML's lines sorted, as POB writes an item's variant bases in no order.
fn state() -> (Value, Value, Vec<String>) {
    let mut xml: Vec<String> = call("export", json!({}))["xml"].as_str().unwrap().lines().map(str::to_string).collect();
    xml.sort();
    (call("summary", json!({}))["revision"].clone(), call("sidebar", json!({})), xml)
}
