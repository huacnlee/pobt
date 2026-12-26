// Respec advice (service/respec.lua) on Path of Building: skipped without POB_DIR. Golden builds, with masteries, cluster
// jewels and Full DPS among them.
mod respec_shared;
use respec_shared::{ready, respec};

#[test]
fn respec_poe1() {
    if !ready("POB_DIR") {
        return;
    }
    let mut plans = 0;
    for (build, goal, points) in [
        ("chieftain-earthquake", "dps", 4),
        ("pathfinder-poisonous-concoction", "no_loss", 5),
        ("raider-cyclone-cast-on-crit", "ehp", 4),
        ("necromancer-raise-spectre", "dps", 3),
    ] {
        let r = respec("poe1", build, goal, points, 700);
        plans += usize::from(!r["plan"].is_null());
    }
    assert!(plans >= 2, "hardly a build can be respecced");
}
