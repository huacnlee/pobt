// A build's loadouts on Path of Building for PoE2 (service/loadouts.lua): skipped without POB2_DIR. Listed as POB's
// loadout drop-down has them, the one in use known; a new one (empty or a copy) is in use once made; renamed;
// switched between; deleted, the last one staying.
use pobt_native::host::service::{request, start, status};
use serde_json::{Value, json};
use std::path::PathBuf;

fn block<F: std::future::Future>(f: F) -> F::Output {
    tokio::runtime::Builder::new_current_thread().build().unwrap().block_on(f)
}

fn call(op: &str, args: Value) -> Value {
    let a = block(request(op.into(), args.to_string()));
    let v: Value = serde_json::from_str(&a).unwrap_or_else(|_| panic!("{op}: {a}"));
    assert!(v.get("err").is_none(), "{op}: {v}");
    v["ok"].clone()
}

fn names(r: &Value) -> Vec<String> {
    r["loadouts"].as_array().unwrap().iter().map(|l| l["title"].as_str().unwrap().to_string()).collect()
}

#[test]
fn loadouts_poe2() {
    let Some(dir) = std::env::var_os("POB2_DIR") else {
        eprintln!("skipped: no POB2_DIR");
        return;
    };
    assert_eq!(start(PathBuf::from(dir)), "");
    while status().contains("\"loading\"") {
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
    call("new", json!({}));
    // POBT_LOADOUTS_BUILD: a build of the user's in place of a new one
    if let Some(path) = std::env::var_os("POBT_LOADOUTS_BUILD") {
        call("open", json!({ "xml": std::fs::read_to_string(path).unwrap() }));
        call("settle", json!({}));
    }
    let r = call("loadouts.read", json!({}));
    assert_eq!(r["available"], true, "{r}");
    println!("new build: {r}");
    let first = r["loadouts"][0]["name"].as_str().unwrap().to_string();

    // a copy of the first, in use once made
    call("loadouts.new", json!({ "name": "Endgame", "copy": first }));
    call("settle", json!({}));
    let r = call("loadouts.read", json!({}));
    assert!(names(&r).contains(&"Endgame".to_string()), "{r}");
    assert_eq!(r["active"], "Endgame", "{r}");

    // an empty one
    call("loadouts.new", json!({ "name": "Campaign" }));
    call("settle", json!({}));
    let r = call("loadouts.read", json!({}));
    assert_eq!(r["active"], "Campaign", "{r}");

    // switched back, renamed, deleted
    call("loadouts.switch", json!({ "name": "Endgame" }));
    call("settle", json!({}));
    assert_eq!(call("loadouts.read", json!({}))["active"], "Endgame");
    call("loadouts.rename", json!({ "name": "Campaign", "to": "Act 1" }));
    let r = call("loadouts.read", json!({}));
    assert!(names(&r).contains(&"Act 1".to_string()) && !names(&r).contains(&"Campaign".to_string()), "{r}");
    call("loadouts.delete", json!({ "name": "Act 1" }));
    call("settle", json!({}));
    let r = call("loadouts.read", json!({}));
    assert!(!names(&r).contains(&"Act 1".to_string()), "{r}");
    println!("after: {r}");

    // another build brought in: as a new version (in use once the build is opened again), then in place of the one in
    // use with the configuration kept
    call("new", json!({}));
    let first = call("export", json!({}))["xml"].as_str().unwrap().to_string();
    let other = first.replace("level=\"1\"", "level=\"42\"");
    let r = call("loadouts.import", json!({ "xml": other, "mode": "add", "name": "Imported", "config": false }));
    call("open", json!({ "xml": r["xml"], "name": "imported" }));
    call("settle", json!({}));
    let l = call("loadouts.read", json!({}));
    assert_eq!(l["active"], "Imported", "{l}");
    assert_eq!(l["loadouts"].as_array().unwrap().len(), 2, "{l}");
    let r = call("loadouts.import", json!({ "xml": other, "mode": "replace", "config": false }));
    let xml = r["xml"].as_str().unwrap();
    assert!(xml.contains("level=\"42\""), "the level of the build brought in");
    call("open", json!({ "xml": xml, "name": "imported" }));
    call("settle", json!({}));
    let l = call("loadouts.read", json!({}));
    assert_eq!(l["loadouts"].as_array().unwrap().len(), 2, "{l}");
}
