// Opening a build POB refuses, or one of another game version, on Path of Exile 1's Path of Building (versions/mod.rs):
// skipped without POB_DIR.
mod versions;

#[test]
fn poe1() {
    versions::versions("POB_DIR", "PathOfBuilding", "Witch");
}
