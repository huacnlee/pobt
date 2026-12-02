// The Overview's operations (service/overview.lua) on a real Path of Building: skipped without POB_DIR. The test build
// uses weapon set 1 while set 2 holds weapons, so the Overview hints at switching; switched, the hint goes. Sharing is
// only listed: an upload would publish the build.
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

fn hint<'a>(o: &'a Value, kind: &str) -> Option<&'a Value> {
    o["hints"].as_array().unwrap().iter().find(|h| h["kind"] == kind)
}

#[test]
fn overview() {
    let Some(dir) = std::env::var_os("POB_DIR") else {
        eprintln!("skipped: no POB_DIR");
        return;
    };
    let xml = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/../../src/editor/testdata/build.xml")).unwrap();
    assert_eq!(start(PathBuf::from(dir)), "");
    while status().contains("\"loading\"") {
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
    call("open", json!({ "xml": xml }));

    let o = call("overview.read", json!({}));
    if std::env::var_os("POBT_TEST_VERBOSE").is_some() {
        println!("{}", serde_json::to_string_pretty(&o).unwrap());
    }
    // POB's own numbers, formatted as its sidebar draws them
    assert!(!o["headline"].as_array().unwrap().is_empty(), "{}", o["headline"]);
    assert!(o["headline"][0]["value"].as_str().unwrap().starts_with('^'), "{}", o["headline"]);
    assert!(o["defence"].as_array().unwrap().iter().any(|d| d["stat"] == "Life"), "{}", o["defence"]);
    assert_eq!(o["resists"].as_array().unwrap().len(), 4, "{}", o["resists"]);
    assert!(!o["mainSkill"]["skill"].as_str().unwrap().is_empty(), "{}", o["mainSkill"]);
    assert!(o["gear"].as_array().unwrap().iter().any(|g| g["slot"] == "Belt"), "{}", o["gear"]);
    assert!(o["skills"].as_array().unwrap().iter().any(|s| s["main"] == true), "{}", o["skills"]);
    let weapons = hint(&o, "weaponSet").unwrap_or_else(|| panic!("{}", o["hints"]));
    assert_eq!(weapons["set"], 2);

    call("items.setWeaponSet", json!({ "set": 2 }));
    call("settle", json!({}));
    let o = call("overview.read", json!({}));
    assert!(hint(&o, "weaponSet").is_none(), "{}", o["hints"]);

    let sites = call("overview.shareSites", json!({}));
    println!("share to {sites}");
    assert!(sites["sites"].as_array().unwrap().iter().any(|s| s["id"] == "POBBin"), "{sites}");
    assert_eq!(call("overview.shareStatus", json!({}))["state"], "idle");
}
