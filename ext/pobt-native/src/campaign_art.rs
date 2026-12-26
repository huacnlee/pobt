//! The Leveling tab's pictures of Path of Exile 2: an area's painting (its loading screen), the world map's icons and
//! those of what quests give, read from the player's own client (never written to) and kept as small files in the
//! cache until the client changes. POBT ships none of them: with no client here, the tab draws its own.

use std::collections::BTreeMap;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use image::{RgbaImage, imageops};

use crate::patch::{Files, Store, apply, index::Index};

/// How wide a painting is kept, in pixels.
const WIDTH: u32 = 1280;

/// A picture asked for by its kind and name (`painting/OldForest`, `map/Boss`, `reward/Book`): its file in the game,
/// and the one it is kept as. None when it is no such name.
fn files_of(wanted: &str) -> Option<(String, String)> {
    let (kind, name) = wanted.split_once('/')?;
    if name.is_empty() || !name.bytes().all(|b| b.is_ascii_alphanumeric()) {
        return None;
    }
    let (path, ext) = match kind {
        "painting" => (format!("Art/Textures/Interface/LoadingImages/{name}.dds"), "jpg"),
        "map" => (format!("Art/Textures/Interface/2D/2DArt/UIImages/InGame/WorldMap/WorldMapContent{name}.dds"), "png"),
        "reward" => (format!("Art/2DItems/QuestItems/Reward{name}.dds"), "png"),
        _ => return None,
    };
    Some((path, format!("{kind}-{name}.{ext}")))
}

/// A loading screen's painting alone: without the dark edges around it and the game's loading bar under it.
fn painting(img: &RgbaImage) -> RgbaImage {
    let (w, h) = img.dimensions();
    let (x, y) = (w / 10, h / 25);
    let cut = imageops::crop_imm(img, x, y, w - 2 * x, h * 62 / 100).to_image();
    let (cw, ch) = cut.dimensions();
    if cw <= WIDTH {
        return cut;
    }
    imageops::resize(&cut, WIDTH, (ch * WIDTH / cw).max(1), imageops::FilterType::Triangle)
}

fn keep(dds: Vec<u8>, wanted: &str, to: &Path) -> io::Result<()> {
    let bad = || io::Error::other(format!("{wanted} is not a picture POBT reads"));
    let img = crate::dds::decode_bytes(dds).ok_or_else(bad)?;
    // written whole, then named: a file cut short is never found
    let part = to.with_extension("part");
    if wanted.starts_with("painting/") {
        image::DynamicImage::ImageRgba8(painting(&img)).to_rgb8().save_with_format(&part, image::ImageFormat::Jpeg)
    } else {
        img.save_with_format(&part, image::ImageFormat::Png)
    }
    .map_err(io::Error::other)?;
    std::fs::rename(&part, to)
}

/// The pictures of `wanted` the client in `root` has, kept in a folder of `cache`: the file of each. None when the
/// client is not Path of Exile 2's, or cannot be read.
fn read(root: &Path, cache: &Path, wanted: &[String]) -> Option<BTreeMap<String, PathBuf>> {
    let dir = cache.join(apply::stamp(root)?);
    let mut found = BTreeMap::new();
    let mut missing = Vec::new();
    for w in wanted {
        let Some((path, name)) = files_of(w) else { continue };
        let file = dir.join(&name);
        if file.is_file() {
            found.insert(w.clone(), file);
        } else {
            missing.push((w, path, file));
        }
    }
    if missing.is_empty() {
        return Some(found);
    }
    let open = || -> io::Result<(Store, Index)> {
        let mut store = Store::open(root, false)?;
        let index = Index::parse(&store.read("_.index.bin")?)?;
        Ok((store, index))
    };
    let (mut store, index) = open().inspect_err(|e| log::debug!("leveling: {}: {e}", root.display())).ok()?;
    index.find("data/balance/baseitemtypes.datc64")?;
    std::fs::create_dir_all(&dir).ok()?;
    let mut files = Files::new(&mut store, index);
    for (w, path, file) in missing {
        if !files.has(&path) {
            continue;
        }
        match files.read(&path).and_then(|dds| keep(dds, w, &file)) {
            Ok(()) => {
                found.insert(w.clone(), file);
            }
            Err(e) => log::warn!("leveling: {path}: {e}"),
        }
    }
    Some(found)
}

/// The pictures of `wanted` (JSON `["painting/OldForest", …]`), from the first Path of Exile 2 client found where it is
/// often installed: JSON `{ name: file }` of those it has, `{}` with no client.
pub fn art(wanted: &str) -> String {
    // one at a time: two pages asking at once would read the same files twice
    static READING: Mutex<()> = Mutex::new(());
    let _reading = READING.lock().unwrap_or_else(|e| e.into_inner());
    let wanted: Vec<String> = serde_json::from_str(wanted).unwrap_or_default();
    let cache = crate::images::cache_dir().join("campaign");
    let installs = apply::find_installs();
    let Some(found) = installs.iter().find_map(|root| read(Path::new(root), &cache, &wanted)) else { return "{}".into() };
    // what an earlier version of a client had
    let now: Vec<String> = installs.iter().filter_map(|root| apply::stamp(Path::new(root))).collect();
    for old in std::fs::read_dir(&cache).into_iter().flatten().flatten() {
        if !now.iter().any(|stamp| old.file_name().to_string_lossy() == stamp.as_str()) {
            let _ = std::fs::remove_dir_all(old.path());
        }
    }
    let uris: BTreeMap<String, String> = found.into_iter().map(|(w, file)| (w, crate::images::uri_of(&file).to_string())).collect();
    serde_json::to_string(&uris).unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_picture_is_of_a_known_kind_and_a_plain_name() {
        assert_eq!(files_of("map/Boss").unwrap().1, "map-Boss.png");
        assert!(files_of("painting/OldForest").unwrap().0.ends_with("LoadingImages/OldForest.dds"));
        for bad in ["map/", "map/../Boss", "map/a.b", "other/Boss", "Boss", ""] {
            assert!(files_of(bad).is_none(), "{bad}");
        }
    }

    #[test]
    fn a_painting_loses_its_edges_and_its_loading_bar() {
        assert_eq!(painting(&RgbaImage::new(2844, 1600)).dimensions(), (1280, 557));
        assert_eq!(painting(&RgbaImage::new(1000, 500)).dimensions(), (800, 310));
    }

    /// Reads a client's own (`cargo test campaign_art -- --ignored`, with `POE_DIRS` the game's folder).
    #[test]
    #[ignore]
    fn a_clients_pictures() {
        let root = std::env::var("POE_DIRS").unwrap();
        let cache = std::env::temp_dir().join("pobt-campaign-art");
        let wanted: Vec<String> = ["painting/OldForest", "map/Boss", "reward/Book", "map/NoSuch"].map(String::from).to_vec();
        let start = std::time::Instant::now();
        let first = read(Path::new(&root), &cache, &wanted).unwrap();
        println!("{:?} {first:?}", start.elapsed());
        assert_eq!(first.len(), 3);
        for file in first.values() {
            assert!(image::open(file).is_ok());
        }
        assert_eq!(read(Path::new(&root), &cache, &wanted).unwrap(), first);
    }
}
