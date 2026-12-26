// The app itself looks for its Path of Building's updates in the build that is released, though no test does: `native`
// (lib.rs), which POBT and POBT Pro both start by, says so first. In a process of its own: it is for good.
use pobt_native::settings::{app_starts, is_app, never_updated};

#[test]
fn the_released_app_updates_path_of_building() {
    let dir = std::env::temp_dir();
    assert!(!is_app() && never_updated(&dir));
    app_starts();
    assert!(is_app());
    // a development run leaves the developer's alone
    let asked = std::env::var_os("POBT_POB_UPDATES").is_some();
    assert_eq!(never_updated(&dir), cfg!(debug_assertions) && !asked);
}
