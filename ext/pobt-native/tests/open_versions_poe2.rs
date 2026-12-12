// Opening a build POB refuses, or one of another game version, on Path of Exile 2's Path of Building (versions/mod.rs):
// skipped without POB2_DIR.
mod versions;

#[test]
fn poe2() {
    versions::versions("POB2_DIR", "PathOfBuilding2", "Witch");
}
