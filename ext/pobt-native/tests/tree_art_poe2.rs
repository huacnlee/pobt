// The passive tree's art (service/tree.lua `art`) on Path of Building for PoE2's latest tree: skipped without
// POB2_DIR. PoE2's trees came as texture arrays (`ddsCoords`) until 1_0, which comes as sprite sheets
// (`spriteCoords`, WebP) and no `ddsCoords`, and as texture arrays again in 0.28.1: its art is still PoE2's, the class's background, each node's icon
// and frame, the connectors, the unallocated icons dimmed as POB dims them (its dimmed copies, or halfGray).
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

/// Whether the art of `tree` (`TreeData/<version>/tree.json`) has a picture named `name`.
fn has_picture(tree: &Value, name: &str) -> bool {
    let sheets = ["ddsCoords", "spriteCoords"].iter().filter_map(|k| tree[k].as_object()).flat_map(|s| s.values());
    tree["assets"].get(name).is_some() || sheets.into_iter().any(|s| s.get(name).is_some())
}

#[test]
fn tree_art_poe2_latest() {
    let Some(dir) = std::env::var_os("POB2_DIR") else {
        eprintln!("skipped: no POB2_DIR");
        return;
    };
    let dir = PathBuf::from(dir);
    assert_eq!(start(dir.clone()), "");
    while status().contains("\"loading\"") {
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
    call("new", json!({}));
    let art = call("tree.art", json!({}));
    println!("tree {}", art["key"]);

    let sprites = art["sprites"].as_array().unwrap();
    let images = art["images"].as_array().unwrap();
    // PoE2's art: drawn at its own scale, the class's art there, and the background where the tree has one
    assert!(art["artScale"].as_f64().is_some(), "artScale: {}", art["artScale"]);
    // (the official 1_0 has no picture of the background, its earlier trees do)
    let version = art["key"].as_str().unwrap().split(':').next().unwrap();
    let tree: Value = serde_json::from_slice(&std::fs::read(dir.join("TreeData").join(version).join("tree.json")).unwrap()).unwrap();
    let has = has_picture(&tree, "Background2");
    assert_eq!(art["background"].as_u64().unwrap() > 0, has, "the background");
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
    let image = |s: &Value| sprites[s.as_u64().unwrap() as usize - 1][0].as_u64().unwrap();
    // the tree's own dimmed copies of its icons, where it has them, else the icon marked to be drawn dimmed
    let dimmed_copies = tree["ddsCoords"].as_object().is_some_and(|c| c.keys().any(|f| f.starts_with("skills-disabled")));
    // (a socket's art is its frame's, one for each state, not dimmed)
    let col = |c: &str| nodes[c].as_array().unwrap().clone();
    let (base_on, base_off, frame_off) = (col("baseOn"), col("baseOff"), col("frameOff"));
    let icons = (0..ids.len()).filter(|&i| base_on[i].as_u64().unwrap() > 0 && frame_off[i].as_u64().unwrap() > 0);
    for (a, b) in icons.map(|i| (&base_on[i], &base_off[i])) {
        assert!(!dim(a), "an allocated icon dimmed");
        if dimmed_copies {
            assert!(!dim(b) && image(a) != image(b), "an unallocated icon not of the dimmed copies");
        } else {
            assert!(dim(b), "an unallocated icon not dimmed");
        }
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

    // the plain geometry (what the paths over the art follow: weapon sets, a click's path) lays each connection as POB
    // does: what POB draws as an orbit's arc is an arc, through both nodes
    let geo = call("tree.geometry", json!({}));
    let mut arcs = std::collections::HashMap::new();
    for e in geo["edges"].as_array().unwrap() {
        let e = e.as_array().unwrap();
        let (a, b) = (e[0].as_u64().unwrap(), e[1].as_u64().unwrap());
        arcs.insert((a.min(b), a.max(b)), e.len() == 7);
    }
    let orbit_pairs: std::collections::HashSet<_> = conn
        .iter()
        .map(|c| c.as_array().unwrap())
        .filter(|c| c[2].as_u64().unwrap() > 0)
        .map(|c| {
            let (a, b) = (c[0].as_u64().unwrap(), c[1].as_u64().unwrap());
            (a.min(b), a.max(b))
        })
        .collect();
    // and about the same centre as POB's arc quad (origin + U + V: the corner of the kite across from its origin)
    let mut centres = std::collections::HashMap::new();
    for e in geo["edges"].as_array().unwrap() {
        let e = e.as_array().unwrap();
        if e.len() == 7 {
            let (a, b) = (e[0].as_u64().unwrap(), e[1].as_u64().unwrap());
            centres.insert((a.min(b), a.max(b)), (e[2].as_f64().unwrap(), e[3].as_f64().unwrap(), e[4].as_f64().unwrap()));
        }
    }
    let mut off = vec![];
    for c in conn.iter().map(|c| c.as_array().unwrap()).filter(|c| c[2].as_u64().unwrap() > 0) {
        let (a, b) = (c[0].as_u64().unwrap(), c[1].as_u64().unwrap());
        let f = |i: usize| c[i].as_f64().unwrap();
        let (ox, oy) = (f(3) + f(5) * f(9) / f(9).max(1e-9) + f(7), f(4) + f(6) + f(8));
        if let Some((cx, cy, r)) = centres.get(&(a.min(b), a.max(b))) {
            let d = (ox - cx).hypot(oy - cy);
            if d > 2.0 {
                off.push((a, b, d.round(), *r));
            }
        }
    }
    println!("{} arcs off POB's centre: {:?}", off.len(), &off[..off.len().min(8)]);
    let straight: Vec<_> = orbit_pairs.iter().filter(|p| arcs.get(p) == Some(&false)).collect();
    println!("{} orbit connectors, {} drawn straight", orbit_pairs.len(), straight.len());
    assert!(straight.is_empty(), "orbit connectors laid straight: {:?}", &straight[..straight.len().min(10)]);

    // the socketed jewels' art: 1_0 has none of its own, so an earlier tree's jewel-sockets array, each picture a
    // part of its layer at the size a socket draws it
    let named = &art["named"];
    for name in ["Emerald", "Sapphire", "Ruby", "Diamond", "Time-Lost Emerald", "From Nothing"] {
        let s = named[name].as_u64().unwrap_or(0);
        assert!(s > 0, "no art for {name}");
        let sp = sprites[s as usize - 1].as_array().unwrap();
        let (u0, v0, u1, v1) = (sp[1].as_f64().unwrap(), sp[2].as_f64().unwrap(), sp[3].as_f64().unwrap(), sp[4].as_f64().unwrap());
        assert!(0.0 <= u0 && u0 < u1 && u1 <= 1.0 && 0.0 <= v0 && v0 < v1 && v1 <= 1.0, "{name}: {sp:?}");
        assert!(sp[5].as_f64().unwrap() > 0.0, "{name}: {sp:?}");
    }

    // POBT_JEWEL_BUILD (a PoE2 build with jewels socketed in allocated sockets): each drawn, with art
    if let Some(path) = std::env::var_os("POBT_JEWEL_BUILD") {
        let xml = std::fs::read_to_string(path).unwrap();
        call("open", json!({ "xml": xml }));
        call("settle", json!({}));
        let art = call("tree.art", json!({}));
        let jewels = call("tree.read", json!({}))["jewels"].clone();
        println!("jewels {jewels}");
        let jewels = jewels.as_array().unwrap();
        assert!(!jewels.is_empty(), "no jewels");
        for j in jewels {
            let overlay = j[1].as_str().unwrap();
            assert!(art["named"][overlay].as_u64().unwrap_or(0) > 0, "no art for {overlay}");
        }

        // its ascendancy shown in the class's portrait at the centre, as the game shows it: every one of its nodes,
        // shifted, inside the portrait (its art is drawn 1500 each side of its centre; the class starts are on its rim)
        let state = call("tree.read", json!({}));
        let shift = &state["ascShift"];
        println!("ascShift {shift}");
        let id = shift["id"].as_str().expect("no ascendancy shift");
        let (dx, dy) = (shift["dx"].as_f64().unwrap(), shift["dy"].as_f64().unwrap());
        let geo = call("tree.geometry", json!({}));
        let asc = geo["asc"].as_array().unwrap().iter().position(|a| a["id"] == id).expect("no such ascendancy") as u64 + 1;
        let nodes = &geo["nodes"];
        let (xs, ys, ascs) = (nodes["x"].as_array().unwrap(), nodes["y"].as_array().unwrap(), nodes["asc"].as_array().unwrap());
        let mut moved = 0;
        for i in 0..xs.len() {
            if ascs[i].as_u64() != Some(asc) {
                continue;
            }
            let (x, y) = (xs[i].as_f64().unwrap() + dx, ys[i].as_f64().unwrap() + dy);
            assert!(x.hypot(y) < 1491.0, "an ascendancy node at ({x}, {y}), outside the portrait");
            moved += 1;
        }
        assert!(moved > 5, "{moved} nodes of {id}");
    }
}
