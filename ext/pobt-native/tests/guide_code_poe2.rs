// The build codes of the build guides (src/leveling/core/guide-page.ts `pobXml`) opened by Path of Building: its class
// and ascendancy, every gem known, the tree in one piece, a loadout a stage. Skipped without POB2_DIR; one game a process
// (guide_code.rs is the other's). The codes are made by `bun`, which must be there.
#[path = "guide_code_shared/mod.rs"]
mod shared;

#[test]
fn guide_code_poe2() {
    shared::opened("POB2_DIR", "poe2");
}
