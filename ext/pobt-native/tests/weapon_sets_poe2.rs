// PoE2's weapon sets on Path of Building for PoE2 (0.25, Path of Exile 2 1.0): skipped without POB2_DIR. Its builds
// number the set in use (1 to 3, a third with "Gain an additional Weapon Set") where older ones flagged the second;
// the Items page and the Overview read it, switch it, and the tree allocates passives to a set (POB's `allocMode`),
// colouring them as POB does.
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

fn hint<'a>(o: &'a Value, kind: &str) -> Option<&'a Value> {
    o["hints"].as_array().unwrap().iter().find(|h| h["kind"] == kind)
}

#[test]
fn weapon_sets_poe2() {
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
    if !xml.contains(r#"name="Weapon 1 Set 3""#) {
        eprintln!("skipped: this Path of Building has no third weapon set");
        return;
    }
    // a bow in set 1 and another in set 3, which is in use
    let xml = xml
        .replace(
            r#"<Items activeItemSet="1" showStatDifferences="true" weaponSet="1">"#,
            "<Items activeItemSet=\"1\" showStatDifferences=\"true\" weaponSet=\"3\">\n<Item id=\"1\">Rarity: NORMAL\nCrude Bow\nCrude Bow</Item>\n<Item id=\"2\">Rarity: NORMAL\nShortbow\nShortbow</Item>",
        )
        .replace(r#"<ItemSet id="1" title="Default" weaponSet="1">"#, r#"<ItemSet id="1" title="Default" weaponSet="3">"#)
        .replace(r#"<Slot itemId="0" itemPbURL="" name="Weapon 1"/>"#, r#"<Slot itemId="1" itemPbURL="" name="Weapon 1"/>"#)
        .replace(r#"<Slot itemId="0" itemPbURL="" name="Weapon 1 Set 3"/>"#, r#"<Slot itemId="2" itemPbURL="" name="Weapon 1 Set 3"/>"#);
    call("open", json!({ "xml": xml }));
    call("settle", json!({}));

    let items = call("items.read", json!({}));
    assert_eq!(items["weaponSet"], 3, "{}", items["weaponSet"]);
    assert_eq!(items["weaponSets"], 3);
    let shown: Vec<&str> = items["slots"].as_array().unwrap().iter().map(|s| s["name"].as_str().unwrap()).collect();
    assert!(shown.contains(&"Weapon 1 Set 3"), "{shown:?}");
    // equipping a bow goes to the set in use
    let bow = items["items"].as_array().unwrap().iter().find(|i| i["id"] == 1).unwrap();
    assert_eq!(bow["equipSlot"], "Weapon 1 Set 3");
    // the set in use holds a weapon: nothing to switch to
    let o = call("overview.read", json!({}));
    assert!(hint(&o, "weaponSet").is_none(), "{}", o["hints"]);
    // POB's points line has each set's points between the passives' and the ascendancy's: the hint still reads them
    let points = hint(&o, "points").unwrap_or_else(|| panic!("{}", o["hints"]));
    assert!(points["points"].as_str().unwrap().contains("/ 8"), "{points}");

    call("items.setWeaponSet", json!({ "set": 2 }));
    call("settle", json!({}));
    assert_eq!(call("items.read", json!({}))["weaponSet"], 2);
    // set 2 holds nothing, set 1 holds a bow
    let o = call("overview.read", json!({}));
    let w = hint(&o, "weaponSet").unwrap_or_else(|| panic!("{}", o["hints"]));
    assert_eq!((w["set"].as_i64(), w["from"].as_i64()), (Some(1), Some(2)));
    call("items.setWeaponSet", json!({ "set": 1 }));
    call("settle", json!({}));
    let o = call("overview.read", json!({}));
    // set 3, no longer in use, still counted while it holds a weapon
    let w = hint(&o, "weaponSet").unwrap_or_else(|| panic!("{}", o["hints"]));
    assert_eq!(w["set"], 3);
    assert_eq!(call("items.read", json!({}))["weaponSets"], 3);

    // the tree: no weapon set passives yet, three sets, POB's colours
    let tree = call("tree.read", json!({}));
    let sets = &tree["weaponSets"];
    assert_eq!(sets["mode"], 0, "{sets}");
    assert_eq!(sets["count"], 3, "{sets}");
    assert_eq!(sets["colours"].as_array().unwrap().len(), 3);
    assert!(sets["nodes"].as_array().unwrap().is_empty());
    // a passive next to the class's start, allocated for weapon set 2
    let alloc: Vec<u64> = tree["alloc"].as_array().unwrap().iter().map(|v| v.as_u64().unwrap()).collect();
    let geo = call("tree.geometry", json!({}));
    let ids = geo["nodes"]["id"].as_array().unwrap();
    let kinds = geo["nodes"]["t"].as_array().unwrap();
    let normal = |id: u64| ids.iter().position(|x| x.as_u64() == Some(id)).map(|i| kinds[i].as_u64().unwrap() <= 1).unwrap_or(false);
    let (xs, ys) = (geo["nodes"]["x"].as_array().unwrap(), geo["nodes"]["y"].as_array().unwrap());
    let at = |i: usize| (xs[i].as_f64().unwrap(), ys[i].as_f64().unwrap());
    let start = at(ids.iter().position(|x| x.as_u64() == Some(alloc[0])).unwrap());
    let mut near: Vec<usize> = (0..ids.len()).filter(|&i| normal(ids[i].as_u64().unwrap())).collect();
    near.sort_by(|&i, &j| {
        let d = |k: usize| (at(k).0 - start.0).hypot(at(k).1 - start.1);
        d(i).total_cmp(&d(j))
    });
    let next = near
        .iter()
        .take(40)
        .map(|&i| ids[i].as_u64().unwrap())
        .find(|&id| call("tree.node", json!({ "id": id }))["reachable"] == true && call("tree.node", json!({ "id": id }))["path"].as_array().unwrap().len() == 1)
        .unwrap_or_else(|| panic!("no passive next to {alloc:?}"));
    call("tree.allocMode", json!({ "set": 2 }));
    let node = call("tree.node", json!({ "id": next }));
    assert!(node["reachable"].as_bool().unwrap(), "{node}");
    assert_eq!(call("tree.click", json!({ "id": next }))["done"], true);
    call("settle", json!({}));
    let sets = call("tree.read", json!({}))["weaponSets"].clone();
    assert_eq!(sets["mode"], 2, "{sets}");
    assert_eq!(sets["nodes"], json!([[next, 2]]), "{sets}");
    // kept with the build as POB keeps it
    let saved = call("export", json!({}))["xml"].as_str().unwrap().to_string();
    assert!(saved.contains(&format!(r#"<WeaponSet2 nodes="{next}"/>"#)), "{}", saved.lines().filter(|l| l.contains("WeaponSet")).collect::<Vec<_>>().join("\n"));
    // and freed as the main tree's would be
    assert_eq!(call("tree.click", json!({ "id": next }))["done"], true);
    call("settle", json!({}));
    assert!(call("tree.read", json!({}))["weaponSets"]["nodes"].as_array().unwrap().is_empty());

    call("tree.allocMode", json!({ "set": 0 }));

    // an attribute passive asks which attribute, as POB's popup does, and takes the one chosen
    let attribute = near
        .iter()
        .take(200)
        .map(|&i| ids[i].as_u64().unwrap())
        .find(|&id| geo["nodes"]["name"][ids.iter().position(|x| x.as_u64() == Some(id)).unwrap()] == "Attribute" && call("tree.node", json!({ "id": id }))["reachable"] == true)
        .expect("no attribute passive in reach");
    let asked = call("tree.click", json!({ "id": attribute }));
    assert_eq!(asked["kind"], "attribute", "{asked}");
    let options = asked["masteries"].as_array().unwrap();
    let strength = options.iter().find(|o| o["label"].as_str().unwrap().starts_with("Strength")).unwrap_or_else(|| panic!("{asked}"));
    call("tree.mastery", json!({ "id": attribute, "effect": strength["id"], "kind": "attribute" }));
    call("settle", json!({}));
    let tree = call("tree.read", json!({}));
    assert!(tree["alloc"].as_array().unwrap().iter().any(|v| v.as_u64() == Some(attribute)), "{}", tree["alloc"]);
    let node = call("tree.node", json!({ "id": attribute }));
    let text = node["lines"].as_array().unwrap().iter().filter_map(|l| l["text"].as_str()).collect::<Vec<_>>().join("\n");
    assert!(text.contains("Strength"), "{text}");
}
