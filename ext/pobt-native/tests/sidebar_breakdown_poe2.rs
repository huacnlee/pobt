// A sidebar stat's breakdown on Path of Building for PoE2 (service/calcs.lua `stat`): skipped without POB2_DIR. The
// lines POB breaks down say so, and a line's breakdown is POB's (its calculation and the sources summed into it). And
// where the build goes for the game's build planner (service/overview.lua `planner`).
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

#[test]
fn sidebar_breakdown_poe2() {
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
    let lines = call("sidebar", json!({}))["lines"].as_array().unwrap().clone();
    let life = lines
        .iter()
        .position(|l| l["left"].as_str().is_some_and(|t| t.contains("Total Life")))
        .expect("no Total Life line");
    assert_eq!(lines[life]["detail"], true, "{}", lines[life]);
    let parts = call("calcs.stat", json!({ "index": life + 1 }))["parts"].as_array().unwrap().clone();
    println!("{}", Value::Array(parts.clone()));
    assert!(!parts.is_empty(), "no breakdown");
    // the sources summed into it: a table of rows
    assert!(
        parts.iter().any(|p| p["type"] == "TABLE" && !p["rows"].as_array().unwrap().is_empty()),
        "no sources"
    );
    // the sidebar is left as it was: the next read is the same
    let again = call("calcs.stat", json!({ "index": life + 1 }))["parts"].as_array().unwrap().len();
    assert_eq!(again, parts.len());

    // the game's build planner: where POB writes the build for it (not written here: that is the game's own folder)
    let planner = call("overview.planner", json!({}));
    assert_eq!(planner["available"], true, "{planner}");
    let path = planner["path"].as_str().unwrap();
    assert!(path.contains("BuildPlanner") && path.ends_with(".build"), "{path}");
    assert!(planner.get("written").is_none());
}
