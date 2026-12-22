// The tree's node power on the pool of workers against POB's PowerBuilder alone (pool/mod.rs), on Path of Exile's
// Path of Building: the test build. Skipped without POB_DIR.
mod pool;

use serde_json::json;

#[test]
fn pool_poe1() {
    if !pool::started("POB_DIR") {
        return;
    }
    let xml = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/../../src/editor/testdata/build.xml")).unwrap();
    pool::call("open", json!({ "xml": xml }));
    pool::compare_all("PoE1");
    // the last passive allocated taken away
    let alloc = pool::call("tree.read", json!({}))["alloc"].as_array().unwrap().clone();
    pool::after_a_change("PoE1", alloc.last().unwrap().as_u64().unwrap());
    pool::given_build("PoE1");
}
