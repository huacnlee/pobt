// The weapon sets a socket group is used in (service/skills.lua: PoE2's "Set 1: Set 2: Set 3:" boxes) on Path of
// Building for PoE2: skipped without POB2_DIR.
use pobt_native::host::service::{request, start, status};
use serde_json::{json, Value};
use std::path::PathBuf;

fn block<F: std::future::Future>(f: F) -> F::Output {
    tokio::runtime::Builder::new_current_thread().build().unwrap().block_on(f)
}

fn call(op: &str, args: Value) -> Value {
    let answer = block(request(op.into(), args.to_string()));
    let v: Value = serde_json::from_str(&answer).unwrap_or_else(|_| panic!("{op}: {answer}"));
    assert!(v.get("err").is_none(), "{op}: {answer}");
    v["ok"].clone()
}

#[test]
fn weapon_sets_of_a_group_poe2() {
    let Some(dir) = std::env::var_os("POB2_DIR") else {
        eprintln!("skipped: no POB2_DIR");
        return;
    };
    assert_eq!(start(PathBuf::from(dir)), "");
    while status().contains("\"loading\"") {
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
    call("new", json!({}));
    let g = call("skills.newGroup", json!({}))["group"].as_u64().unwrap();
    call("skills.setGem", json!({ "group": g, "id": "Metadata/Items/Gems/SkillGemFireball" }));
    call("settle", json!({}));

    let v = call("skills.read", json!({ "group": g }));
    println!("weaponSetCount {} group {} set1 {}", v["weaponSetCount"], v["groups"][g as usize - 1], v["detail"]["set1"]);
    assert_eq!(v["weaponSetCount"], 2);
    // a new group: used in both sets
    assert_eq!(v["groups"][g as usize - 1]["weaponSets"], json!([1, 2]));
    assert_eq!(v["detail"]["set1"]["shown"], true);
    assert_eq!(v["detail"]["set2"]["kind"], "check");

    // turned off in the second set: the first alone
    call("skills.setWeaponSet", json!({ "group": g, "set": 2, "on": false }));
    let v = call("skills.read", json!({ "group": g }));
    assert_eq!(v["groups"][g as usize - 1]["weaponSets"], json!([1]));
    assert_eq!(v["detail"]["set2"]["checked"], false);

    // POB keeps one set on: the first cannot be turned off too
    call("skills.setWeaponSet", json!({ "group": g, "set": 1, "on": false }));
    let v = call("skills.read", json!({ "group": g }));
    assert_eq!(v["groups"][g as usize - 1]["weaponSets"], json!([1]));
}
