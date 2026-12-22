// A build Path of Building cannot finish making (here, a tree version it has none of) is refused, with what went
// wrong, and the builds opened after it open as they would have (service.lua `opened`): POB makes every build in its
// one build object, which the refused one left half made. On a real POB: skipped without POB_DIR or POB2_DIR.
use pobt_native::host::service::{request, start, status};
use serde_json::{Value, json};
use std::path::PathBuf;

fn block<F: std::future::Future>(f: F) -> F::Output {
    tokio::runtime::Builder::new_current_thread().build().unwrap().block_on(f)
}

fn answer(op: &str, args: Value) -> Value {
    let answer = block(request(op.into(), args.to_string()));
    serde_json::from_str(&answer).unwrap_or_else(|_| panic!("{op}: {answer}"))
}

fn ok(op: &str, args: Value) -> Value {
    let v = answer(op, args);
    assert!(v.get("err").is_none(), "{op}: {v}");
    v["ok"].clone()
}

/// A build of POB's own tree version made one POB has no tree of.
fn unknown_tree(xml: &str) -> String {
    let at = xml.find("treeVersion=\"").expect("a build with a tree") + "treeVersion=\"".len();
    format!("{}9_99{}", &xml[..at], &xml[at..])
}

fn run(dir: std::ffi::OsString, good: &str) {
    assert_eq!(start(PathBuf::from(dir)), "");
    while status().contains("\"loading\"") {
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
    assert!(status().contains("\"ready\""), "{}", status());
    let opened = ok("open", json!({ "xml": good, "name": "Good" }));
    let level = opened["level"].clone();
    for round in 0..2 {
        let refused = answer("open", json!({ "xml": unknown_tree(good), "name": "Unknown tree" }));
        let err = refused["err"].as_str().unwrap_or_else(|| panic!("an unknown tree opened: {refused}"));
        assert!(err.starts_with("Path of Building did not open the build"), "{err}");
        let again = ok("open", json!({ "xml": good, "name": "Good" }));
        assert_eq!(again["level"], level, "round {round}: {again}");
        let summary = ok("summary", json!({}));
        assert!(summary["revision"].as_u64().unwrap() > 0, "round {round}: {summary}");
    }
}

#[test]
fn open_after_a_refused_build() {
    if let Some(dir) = std::env::var_os("POB_DIR") {
        let good = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/../../src/editor/testdata/build.xml")).unwrap();
        run(dir, &good);
    } else if let Some(dir) = std::env::var_os("POB2_DIR") {
        let good = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/tests/golden/corpus/poe2/titan-supercharged-slam.xml")).unwrap();
        run(dir, &good);
    } else {
        eprintln!("skipped: no POB_DIR nor POB2_DIR");
    }
}
