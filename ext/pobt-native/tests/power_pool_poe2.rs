// The tree's node power on the pool of workers against POB's PowerBuilder alone (pool/mod.rs), on Path of Exile 2's
// Path of Building: a new build with Fireball and a few spell passives (and the paths to them) allocated, as the Tree
// page allocates them. Skipped without POB2_DIR.
mod pool;

use serde_json::json;

#[test]
fn pool_poe2() {
    if !pool::started("POB2_DIR") {
        return;
    }
    pool::call("new", json!({}));
    let g = pool::call("skills.newGroup", json!({}))["group"].as_u64().unwrap();
    pool::call("skills.setGem", json!({ "group": g, "id": "Metadata/Items/Gems/SkillGemFireball" }));
    pool::call("settle", json!({}));
    let mut found: Vec<u64> =
        pool::call("tree.search", json!({ "text": "Spell Damage" }))["matches"].as_array().unwrap().iter().filter_map(|v| v.as_u64()).collect();
    found.sort();
    pool::call("tree.search", json!({ "text": "" }));
    let mut clicked = vec![];
    for id in found {
        if clicked.len() == 5 {
            break;
        }
        // an ascendancy's passive asks first: left alone
        if pool::call("tree.click", json!({ "id": id })).get("confirm").is_none() {
            clicked.push(id);
        }
    }
    pool::call("settle", json!({}));
    let alloc = pool::call("tree.read", json!({}))["alloc"].as_array().unwrap().len();
    println!("allocated {alloc} passives");
    assert!(alloc > 10, "{alloc}");
    // PoE2's POB levels a build levelled automatically after the passives change, with no new calculation: until the
    // build calculates again it calculates otherwise than the same build opened, and the service calculates alone
    // (pool.lua `check`). Opened again, as it is from its file, the workers calculate.
    pool::after_a_change("PoE2 (levelled since its calculation)", clicked[0]);
    let xml = pool::call("export", json!({}))["xml"].as_str().unwrap().to_string();
    pool::call("open", json!({ "xml": xml }));
    pool::compare_all("PoE2");
    pool::given_build("PoE2");
}
