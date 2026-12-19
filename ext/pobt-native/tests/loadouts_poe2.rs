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
}
