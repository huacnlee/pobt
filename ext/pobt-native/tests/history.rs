// Undo and redo of the build's changes (service.lua `history`, `undo`, `redo`) on a real Path of Building: skipped
// without POB_DIR. A passive taken away is one step: undone it is back, redone it is gone again, and a new change
// clears what could be redone.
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

fn alloc() -> Vec<u64> {
    let mut a: Vec<u64> = call("tree.read", json!({}))["alloc"].as_array().unwrap().iter().map(|v| v.as_u64().unwrap()).collect();
    a.sort();
    a
}

fn counts() -> (u64, u64) {
    let h = call("history", json!({}));
    (h["undo"].as_u64().unwrap(), h["redo"].as_u64().unwrap())
}

#[test]
fn undo_redo() {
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
    call("settle", json!({}));
    assert_eq!(counts(), (0, 0), "a build just opened has nothing to undo");

    let before = alloc();
    let dps = call("summary", json!({}))["revision"].clone();
    let last = *before.last().unwrap();
    assert_eq!(call("tree.click", json!({ "id": last }))["done"], true);
    call("settle", json!({}));
    let after = alloc();
    assert_ne!(after, before);
    assert_eq!(counts(), (1, 0));

    call("undo", json!({}));
    call("settle", json!({}));
    assert_eq!(alloc(), before, "undone, the passive is back");
    assert_eq!(counts(), (0, 1));
    assert_ne!(call("summary", json!({}))["revision"], dps, "the build is calculated again");

    call("redo", json!({}));
    call("settle", json!({}));
    assert_eq!(alloc(), after, "redone, it is gone again");
    assert_eq!(counts(), (1, 0));

    // undone, then a change of another kind: nothing to redo any more
    call("undo", json!({}));
    call("settle", json!({}));
    assert_eq!(counts(), (0, 1));
    assert_eq!(call("tree.click", json!({ "id": last }))["done"], true);
    call("settle", json!({}));
    assert_eq!(counts().1, 0, "a new change clears what could be redone");

    // opening a build starts its history afresh
    call("open", json!({ "xml": xml }));
    call("settle", json!({}));
    assert_eq!(counts(), (0, 0));
}
