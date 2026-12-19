// An item's tooltip on Path of Building for PoE2 (service/items.lua `tooltip`): skipped without POB2_DIR. POB's
// stat comparisons come apart from the item's own lines, as rows (the difference, the stat, its percent, better or
// worse), with the header art of the item's rarity.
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
fn items_tooltip_poe2() {
    let Some(dir) = std::env::var_os("POB2_DIR") else {
        eprintln!("skipped: no POB2_DIR");
        return;
    };
    assert_eq!(start(PathBuf::from(dir)), "");
    while status().contains("\"loading\"") {
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
    call("new", json!({}));
    let xml = call("export", json!({}))["xml"].as_str().unwrap().to_string();
    // a crude bow equipped, a better one in the bag
    let xml = xml
        .replace(
            r#"<Items activeItemSet="1" showStatDifferences="true" weaponSet="1">"#,
            "<Items activeItemSet=\"1\" showStatDifferences=\"true\" weaponSet=\"1\">\n<Item id=\"1\">Rarity: NORMAL\nCrude Bow\nCrude Bow</Item>\n<Item id=\"2\">Rarity: RARE\nDoom Arc\nCrude Bow\n+50 to maximum Life</Item>",
        )
        .replace(r#"<Slot itemId="0" itemPbURL="" name="Weapon 1"/>"#, r#"<Slot itemId="1" itemPbURL="" name="Weapon 1"/>"#);
    call("open", json!({ "xml": xml }));
    call("settle", json!({}));

    let tip = call("items.tooltip", json!({ "id": 2, "slot": "Weapon 1" }));
    println!("{tip}");
    let lines = tip["lines"].as_array().unwrap();
    assert!(lines.iter().any(|l| l["text"].as_str().is_some_and(|t| t.contains("Doom Arc"))), "no name");
    // the comparisons not among the lines, but apart
    assert!(!lines.iter().any(|l| l["text"].as_str().is_some_and(|t| t.contains("will give you"))), "a comparison in the lines");
    let compares = tip["compares"].as_array().unwrap();
    assert!(!compares.is_empty(), "no comparison");
    let first = &compares[0];
    assert!(first["header"][0].as_str().unwrap().contains("will give you"), "{first}");
    let rows = first["rows"].as_array().unwrap();
    assert!(!rows.is_empty());
    for r in rows.iter().filter(|r| r.get("group").is_none()) {
        let v = r["value"].as_str().unwrap();
        assert!(v.starts_with('+') || v.starts_with('-'), "{r}");
        assert!(!r["label"].as_str().unwrap().is_empty(), "{r}");
        assert!(r["good"].is_boolean(), "{r}");
    }
    // the rare header art
    let header = &tip["header"];
    for part in ["left", "middle", "right"] {
        assert!(header[part]["uri"].as_str().is_some_and(|u| !u.is_empty()), "{header}");
    }
}
