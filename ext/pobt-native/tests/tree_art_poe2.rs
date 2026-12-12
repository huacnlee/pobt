// The passive tree's art (service/tree.lua `art`) on Path of Building for PoE2's latest tree: skipped without
// POB2_DIR. PoE2's trees came as texture arrays (`ddsCoords`) until 1_0, which comes as sprite sheets
// (`spriteCoords`, WebP) and no `ddsCoords`: its art is still PoE2's, the class's background, each node's icon
// and frame, the connectors, the unallocated icons dimmed as POB dims them (halfGray).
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
fn tree_art_poe2_latest() {
    let Some(dir) = std::env::var_os("POB2_DIR") else {
        eprintln!("skipped: no POB2_DIR");
        return;
    };
    assert_eq!(start(PathBuf::from(dir)), "");
    while status().contains("\"loading\"") {
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
    call("new", json!({}));
    let art = call("tree.art", json!({}));
    println!("tree {}", art["key"]);

    let sprites = art["sprites"].as_array().unwrap();
    let images = art["images"].as_array().unwrap();
    // PoE2's art: drawn at its own scale, the background and the class's art there
    assert!(art["artScale"].as_f64().is_some(), "artScale: {}", art["artScale"]);
    assert!(art["background"].as_u64().unwrap() > 0, "no background");
    assert!(!art["classArt"].as_array().unwrap().is_empty(), "no class art");
    for i in images {
        let p = i["path"].as_str().unwrap();
        assert!(i["w"].as_u64().unwrap() > 0, "{i}");
        let file = if i["absolute"].as_bool() == Some(true) { PathBuf::from(p) } else { PathBuf::from(art["root"].as_str().unwrap()).join(p) };
        assert!(file.exists(), "{}", file.display());
    }

    // nearly every node an icon and a frame, its icon unallocated dimmed
    let nodes = &art["nodes"];
    let ids = nodes["id"].as_array().unwrap();
    let count = |col: &str| nodes[col].as_array().unwrap().iter().filter(|s| s.as_u64().unwrap_or(0) > 0).count();
    let (on, off, frame) = (count("baseOn"), count("baseOff"), count("frameOff"));
    println!("{} nodes: {on} icons, {off} unallocated, {frame} frames; {} sprites, {} images", ids.len(), sprites.len(), images.len());
    assert!(on * 10 > ids.len() * 8, "{on} icons of {}", ids.len());
    assert!(frame * 10 > ids.len() * 8, "{frame} frames of {}", ids.len());
    let dim = |s: &Value| sprites[s.as_u64().unwrap() as usize - 1].get(7).and_then(Value::as_u64) == Some(1);
    // (a socket's art is its frame's, one for each state, not dimmed)
    let col = |c: &str| nodes[c].as_array().unwrap().clone();
    let (base_on, base_off, frame_off) = (col("baseOn"), col("baseOff"), col("frameOff"));
    let icons = (0..ids.len()).filter(|&i| base_on[i].as_u64().unwrap() > 0 && frame_off[i].as_u64().unwrap() > 0);
    for (a, b) in icons.map(|i| (&base_on[i], &base_off[i])) {
        assert!(!dim(a), "an allocated icon dimmed");
        assert!(dim(b), "an unallocated icon not dimmed");
    }

    // connectors, each with its art
    let conn = art["connectors"].as_array().unwrap();
    assert!(conn.len() > 1000, "{} connectors", conn.len());
    let conn_art = art["connArt"].as_array().unwrap();
    let drawn = conn
        .iter()
        .filter(|c| {
            let c = c.as_array().unwrap();
            let kind = c[2].as_u64().unwrap() as usize;
            let set = c[if kind == 0 { 10 } else { 17 }].as_u64().unwrap_or(0) as usize;
            conn_art.get(set * 10 + kind).and_then(|a| a[0].as_u64()).unwrap_or(0) > 0
        })
        .count();
    assert_eq!(drawn, conn.len(), "{drawn} of {} connectors with art", conn.len());
}
