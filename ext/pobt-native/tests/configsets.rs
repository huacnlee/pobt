// The Config page's scenes (service/configsets.lua) on a real Path of Building: skipped without POB_DIR. Sets are made
// from presets, compared, exported and imported; the build is checked to be exactly as it was after each comparison.
use pobt_native::host::service::{request, start, status};
use serde_json::{Value, json};
use std::path::PathBuf;

// Both games use the same process-wide POB service.
static SERVICE: std::sync::Mutex<()> = std::sync::Mutex::new(());

fn block<F: std::future::Future>(f: F) -> F::Output {
    tokio::runtime::Builder::new_current_thread().build().unwrap().block_on(f)
}

fn answer(op: &str, args: Value) -> Value {
    let answer = block(request(op.into(), args.to_string()));
    serde_json::from_str(&answer).unwrap_or_else(|_| panic!("{op}: {answer}"))
}

fn call(op: &str, args: Value) -> Value {
    let v = answer(op, args);
    assert!(v.get("err").is_none(), "{op}: {v}");
    v["ok"].clone()
}

/// Everything the screens see of the build: its summary, sidebar and config page.
fn state() -> (Value, Value, Value) {
    (call("summary", json!({})), call("sidebar", json!({})), call("config.read", json!({})))
}

fn titles(read: &Value) -> Vec<String> {
    read["sets"].as_array().unwrap().iter().map(|s| s["title"].as_str().unwrap().to_string()).collect()
}

fn active(read: &Value) -> usize {
    read["sets"].as_array().unwrap().iter().position(|s| s["active"] == true).unwrap() + 1
}

#[test]
fn levelled_configurations() {
    let Some(dir) = std::env::var_os("POB2_DIR") else { return };
    let _guard = SERVICE.lock().unwrap();
    assert_eq!(start(PathBuf::from(dir)), "");
    while status().contains("\"loading\"") {
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
    call("new", json!({}));
    let original = call("summary", json!({}))["level"].clone();
    // a set from before any had a level, which the levelled copy must not change
    call("configsets.new", json!({"title": "Older"}));
    call("config.selectSet", json!({"index": 1}));
    for level in [0.0, 1.5, 101.0] {
        assert!(answer("configsets.copy", json!({"index": 1, "level": level}))["err"].is_string());
    }
    call("configsets.copy", json!({"index": 1, "level": 42, "title": "Campaign"}));
    call("settle", json!({}));
    assert_eq!(call("summary", json!({}))["level"], 42);
    let xml = call("export", json!({}))["xml"].clone();
    call("open", json!({"xml": xml}));
    let sets = call("configsets.read", json!({}));
    assert_eq!(sets["sets"][0]["level"], original);
    assert_eq!(sets["sets"][1]["level"], original);
    assert_eq!(sets["sets"][2]["level"], 42);
    let before = state();
    assert_eq!(call("configsets.compare", json!({}))["sets"][2]["level"], 42);
    assert_eq!(state(), before);
    for (index, level) in [(1, &original), (3, &json!(42)), (2, &original), (3, &json!(42))] {
        call("config.selectSet", json!({"index": index}));
        call("settle", json!({}));
        assert_eq!(call("summary", json!({}))["level"], *level);
    }
    // a set made while a levelled one is active keeps that level
    call("configsets.new", json!({"title": "Later"}));
    call("config.selectSet", json!({"index": 1}));
    call("config.selectSet", json!({"index": 4}));
    call("settle", json!({}));
    assert_eq!(call("summary", json!({}))["level"], 42);
}

#[test]
fn configsets() {
    let _guard = SERVICE.lock().unwrap();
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

    let read = call("configsets.read", json!({}));
    println!("read: {read}");
    assert_eq!(titles(&read).len(), 1);
    let presets = read["presets"].as_array().unwrap();
    assert!(presets.len() >= 5);
    for p in presets {
        assert!(p["dropped"].as_array().unwrap().is_empty(), "{p}");
    }

    // one set: compared, and the build as it was
    let before = state();
    let one = call("configsets.compare", json!({}));
    println!("one set: {one}");
    assert!(one["sets"][0]["dps"].as_f64().unwrap() > 0.0);
    assert_eq!(state(), before);

    // a mapping scene from a copy of the set: the copy keeps the build's own options
    let r = call("configsets.preset", json!({ "preset": "mapping", "title": "Mapping" }));
    assert!(r["dropped"].as_array().unwrap().is_empty(), "{r}");
    call("settle", json!({}));
    let read = call("configsets.read", json!({}));
    assert_eq!(titles(&read), ["Default", "Mapping"]);
    assert_eq!(active(&read), 2);
    let exported = call("configsets.export", json!({ "index": 2 }));
    println!("exported: {exported}");
    assert_eq!(exported["options"]["enemyIsBoss"], "None");
    assert_eq!(exported["options"]["conditionKilledRecently"], true);
    assert_eq!(exported["options"]["conditionCritRecently"], true);

    // back on the first set; the two compared, the build as it was
    call("config.selectSet", json!({ "index": 1 }));
    call("settle", json!({}));
    let before = state();
    let two = call("configsets.compare", json!({}));
    println!("two sets: {two}");
    let sets = two["sets"].as_array().unwrap();
    assert_eq!(sets.len(), 2);
    assert_eq!(sets[0]["active"], true);
    assert_ne!(sets[0]["dps"], sets[1]["dps"], "a boss and a map's monsters are not the same fight");
    assert_eq!(state(), before);
    // the active set's numbers are its own again after the other's
    let again = call("configsets.compare", json!({}));
    assert_eq!(again, two);

    // imported: a new set with the same options; what this POB does not know is dropped
    let mut options = exported["options"].clone();
    options["notAnOption"] = json!(1);
    let r = call("configsets.import", json!({ "title": "Imported", "options": options }));
    assert_eq!(r["dropped"], json!(["notAnOption"]), "{r}");
    call("settle", json!({}));
    let back = call("configsets.export", json!({ "index": 3 }));
    assert_eq!(back["options"], exported["options"]);
    let bad = answer("configsets.import", json!({ "title": "Bad", "options": { "enemyIsBoss": "Nobody" } }));
    assert_eq!(bad["ok"]["dropped"], json!(["enemyIsBoss"]), "{bad}");
    call("settle", json!({}));

    // POB's own rename, copy and delete
    call("configsets.rename", json!({ "index": 3, "title": "Mine" }));
    call("configsets.copy", json!({ "index": 3, "title": "Mine 2" }));
    call("configsets.delete", json!({ "index": 4 }));
    call("settle", json!({}));
    let read = call("configsets.read", json!({}));
    assert_eq!(titles(&read), ["Default", "Mapping", "Mine", "Mine 2"]);
    assert!(read["sets"][2]["changed"].as_u64().unwrap() >= 3);
    for _ in 0..3 {
        call("configsets.delete", json!({ "index": 2 }));
    }
    let last = answer("configsets.delete", json!({ "index": 1 }));
    assert!(last["err"].is_string(), "{last}");
    call("settle", json!({}));
    assert_eq!(titles(&call("configsets.read", json!({}))), ["Default"]);
}
