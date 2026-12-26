// Respec advice (service/respec.lua) on Path of Building for PoE2: skipped without POB2_DIR. Golden builds, two of them with
// passives of a weapon set, one with passives waiting for conditions the configuration has off.
mod respec_shared;
use respec_shared::{ready, respec};
use serde_json::Value;

#[test]
fn respec_poe2() {
    if !ready("POB2_DIR") {
        return;
    }
    let mut plans: Vec<Value> = Vec::new();
    let mut waiting = 0;
    for (build, goal, points) in [
        ("titan-shield-wall", "dps", 4),
        ("blood-mage-entangle", "no_loss", 5),
        ("pathfinder-viper-strike", "ehp", 4),
        ("lich-hexblast", "dps", 3),
    ] {
        let r = respec("poe2", build, goal, points, 700);
        waiting += r["waiting"].as_array().unwrap().len();
        if !r["plan"].is_null() {
            plans.push(r["plan"].clone());
        }
    }
    assert!(plans.len() >= 2, "hardly a build can be respecced");
    assert!(waiting > 0, "no passive of the corpus waits for a condition");
}
