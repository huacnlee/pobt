// A rare named by a placeholder ("Item", as some tools write one they had no name of) is called by its base
// (prelude.lua's item hook), and its text, written again, reads back as the same item: on a real Path of Building,
// skipped without POB_DIR.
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

fn jewel(items: &Value) -> Value {
    let list = items["items"].as_array().unwrap();
    list.iter().find(|i| i["base"] == "Cobalt Jewel" && i["rarity"] == "RARE" && i["title"].is_null()).cloned().unwrap_or_else(|| panic!("no nameless Cobalt Jewel: {items}"))
}

#[test]
fn rare_placeholder() {
    let Some(dir) = std::env::var_os("POB_DIR") else {
        eprintln!("skipped: no POB_DIR");
        return;
    };
    let xml = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/../../src/editor/testdata/build.xml")).unwrap();
    let xml = xml.replace("\r\n", "\n").replacen("\nCarrion Dew\n", "\nItem\n", 1);
    assert!(xml.contains("\nItem\nCobalt Jewel"));

    assert_eq!(start(PathBuf::from(dir)), "");
    while status().contains("\"loading\"") {
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
    call("open", json!({ "xml": xml }));
    let before = call("summary", json!({}));
    let item = jewel(&call("items.read", json!({})));
    assert_eq!(item["name"], "Cobalt Jewel", "{item}");

    // written again and read back: the same item, the same numbers
    let saved = call("export", json!({}))["xml"].as_str().unwrap().to_string();
    assert!(saved.contains("Cobalt Jewel\nCobalt Jewel"), "its base on both lines");
    assert!(!saved.contains("\nItem\n"));
    call("open", json!({ "xml": saved }));
    let again = jewel(&call("items.read", json!({})));
    assert_eq!(again["name"], "Cobalt Jewel", "{again}");
    let after = call("summary", json!({}));
    for k in ["className", "ascendClassName", "level", "points"] {
        assert_eq!(after[k], before[k], "{k}");
    }
}
