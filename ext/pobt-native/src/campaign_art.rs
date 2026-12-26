//! The Leveling tab's pictures of Path of Exile 2: an area's painting (its loading screen), the world map (each act's
//! land, title plate, medallions, bosses' portraits, icons) and what quests give, read from the player's own client
//! (never written to) and kept as small files in the cache until the client changes. POBT ships none of them: with no client here, the tab draws its own.

use std::collections::BTreeMap;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use image::{RgbaImage, imageops};

use crate::patch::{Files, Store, apply, index::Index};

/// How wide a painting and an act's land are kept, in pixels.
const WIDTH: u32 = 1280;
const LAND_WIDTH: u32 = 1600;

const UI: &str = "Art/Textures/Interface/2D/2DArt/UIImages/InGame";

/// A picture asked for by its kind and name (`painting/OldForest`, `map/Boss`, `act/1BloatedMiller`, `reward/Book`):
/// its file in the game, and the one it is kept as. None when it is no such name.
fn files_of(wanted: &str) -> Option<(String, String)> {
    let (kind, name) = wanted.split_once('/')?;
    if name.is_empty() || !name.bytes().all(|b| b.is_ascii_alphanumeric()) {
        return None;
    }
    let (path, ext) = match kind {
        "painting" => (format!("Art/Textures/Interface/LoadingImages/{name}.dds"), "jpg"),
        // an act's land and its title's plate, by the act's number
        "land" => (format!("{UI}/WorldMap/Act{name}/exileconworldmapact{name}.dds"), "jpg"),
        "plate" => (format!("{UI}/ActPopup/ActPopup{name}.dds"), "png"),
        // the world map's icons: every act's, an act's own (its number first: bosses' portraits among them), an area's
        // medallion by its kind
        "map" => (format!("{UI}/WorldMap/WorldMapContent{name}.dds"), "png"),
        "act" => {
            let (act, own) = name.split_at(1);
            (format!("{UI}/WorldMap/Act{act}/WorldMapContent{own}.dds"), "png")
        }
        "node" => (format!("{UI}/WorldMap/AreaNode{}.dds", if name == "Plain" { "" } else { name }), "png"),
        "reward" => (format!("Art/2DItems/QuestItems/Reward{name}.dds"), "png"),
        "passive" => (format!("Art/2DArt/SkillIcons/passives/{name}.dds"), "png"),
        _ => return None,
    };
    Some((path, format!("{kind}-{name}.{ext}")))
}

/// An area's medallion alone, without the wide empty room around it, as large as it is ever shown.
fn medallion(img: &RgbaImage) -> RgbaImage {
    let (w, h) = img.dimensions();
    if w != h {
        return img.clone();
    }
    let side = w * 66 / 100;
    let cut = imageops::crop_imm(img, (w - side) / 2, (h - side) / 2, side, side).to_image();
    imageops::resize(&cut, 192, 192, imageops::FilterType::Triangle)
}

/// `img` at most `width` wide.
fn within(img: RgbaImage, width: u32) -> RgbaImage {
    let (w, h) = img.dimensions();
    if w <= width { img } else { imageops::resize(&img, width, (h * width / w).max(1), imageops::FilterType::Triangle) }
}

/// A loading screen's painting alone: without the dark edges around it and the game's loading bar under it.
fn painting(img: &RgbaImage) -> RgbaImage {
    let (w, h) = img.dimensions();
    let (x, y) = (w / 10, h / 25);
    within(imageops::crop_imm(img, x, y, w - 2 * x, h * 62 / 100).to_image(), WIDTH)
}

fn keep(dds: Vec<u8>, wanted: &str, to: &Path) -> io::Result<()> {
    let bad = || io::Error::other(format!("{wanted} is not a picture POBT reads"));
    let img = crate::dds::decode_bytes(dds).ok_or_else(bad)?;
    // written whole, then named: a file cut short is never found
    let part = to.with_extension("part");
    let jpeg = |img| image::DynamicImage::ImageRgba8(img).to_rgb8().save_with_format(&part, image::ImageFormat::Jpeg);
    match wanted.split('/').next() {
        Some("painting") => jpeg(painting(&img)),
        Some("land") => jpeg(within(img, LAND_WIDTH)),
        Some("node") => medallion(&img).save_with_format(&part, image::ImageFormat::Png),
        _ => img.save_with_format(&part, image::ImageFormat::Png),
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
        assert!(files_of("act/1BloatedMiller").unwrap().0.ends_with("Act1/WorldMapContentBloatedMiller.dds"));
        assert_eq!(files_of("node/Town").unwrap().1, "node-Town.png");
        for bad in ["map/", "map/../Boss", "map/a.b", "other/Boss", "Boss", ""] {
            assert!(files_of(bad).is_none(), "{bad}");
        }
    }

    #[test]
    fn a_painting_loses_its_edges_and_its_loading_bar() {
        assert_eq!(painting(&RgbaImage::new(2844, 1600)).dimensions(), (1280, 557));
        assert_eq!(painting(&RgbaImage::new(1000, 500)).dimensions(), (800, 310));
    }

    #[test]
    fn a_medallion_loses_the_room_around_it() {
        assert_eq!(medallion(&RgbaImage::new(424, 424)).dimensions(), (192, 192));
        assert_eq!(medallion(&RgbaImage::new(236, 313)).dimensions(), (236, 313));
        assert_eq!(within(RgbaImage::new(3000, 1600), LAND_WIDTH).dimensions(), (1600, 853));
    }

    /// Reads a client's own (`cargo test campaign_art -- --ignored`, with `POE_DIRS` the game's folder).
    #[test]
    #[ignore]
    fn a_clients_pictures() {
        let root = std::env::var("POE_DIRS").unwrap();
        let cache = std::env::temp_dir().join("pobt-campaign-art");
        let wanted: Vec<String> = ["painting/OldForest", "land/1", "plate/6", "map/Boss", "act/1BloatedMiller", "node/Town", "node/Player", "reward/Book", "passive/fireresistnode", "map/NoSuch"].map(String::from).to_vec();
        let start = std::time::Instant::now();
        let first = read(Path::new(&root), &cache, &wanted).unwrap();
        println!("{:?} {first:?}", start.elapsed());
        assert_eq!(first.len(), wanted.len() - 1);
        for file in first.values() {
            assert!(image::open(file).is_ok());
        }
        assert_eq!(read(Path::new(&root), &cache, &wanted).unwrap(), first);
    }
}
