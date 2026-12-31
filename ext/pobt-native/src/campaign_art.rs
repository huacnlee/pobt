//! The game's own pictures: an area's painting (its loading screen; the home's ground), the pieces of its windows (the
//! equipment's, the skills'), and the Leveling tab's of Path of Exile 2: the world map (each act's
//! land, title plate, medallions, bosses' portraits, icons) and what quests give, read from the player's own client
//! (never written to) and kept as small files in the cache until the client changes. POBT ships none of them: with no client
//! here, the screens draw their own.

use std::collections::{BTreeMap, BTreeSet};
use std::io;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;

use image::{RgbaImage, imageops};

use crate::patch::{Files, Store, apply, dat::Table, index::Index};

/// How wide a painting and an act's land are kept, in pixels.
const WIDTH: u32 = 1280;
const LAND_WIDTH: u32 = 1600;
/// A screen's ground is enlarged to this once, with care, rather than by the canvas at each frame; a card's is as high
/// as a card on a sharp screen.
const SCENE_WIDTH: u32 = 2560;
const CARD_WIDTH: u32 = 960;

const UI: &str = "Art/Textures/Interface/2D/2DArt/UIImages/InGame";

/// A picture asked for by its kind and name (`painting/OldForest`, `map/Boss`, `act/1BloatedMiller`, `reward/Book`):
/// its file in the game, and the one it is kept as. None when it is no such name.
fn files_of(wanted: &str) -> Option<(String, String)> {
    let (kind, name) = wanted.split_once('/')?;
    if kind == "ui" {
        // a piece of the game's own windows, by its place in the interface's folder (`SkillPanel/SkillPanelExpandGem`)
        let plain = |part: &str| !part.is_empty() && part.bytes().all(|b| b.is_ascii_alphanumeric());
        return name.split('/').all(plain).then(|| (format!("{UI}/{name}.dds"), format!("ui-{}.png", name.replace('/', "-"))));
    }
    if kind == "socket" {
        // what is set in an item's socket, by its name (`socket/Iron Rune`): which picture is the client's to say
        // (`socket_art`)
        let named = !name.is_empty() && name.chars().all(|c| c.is_alphanumeric() || " '-,".contains(c));
        let kept: String = name.chars().map(|c| if c.is_alphanumeric() { c } else { '-' }).collect();
        return named.then(|| (String::new(), format!("socket-{kept}.png")));
    }
    if name.is_empty() || !name.bytes().all(|b| b.is_ascii_alphanumeric()) {
        return None;
    }
    let (path, ext) = match kind {
        "painting" => (format!("Art/Textures/Interface/LoadingImages/{name}.dds"), "jpg"),
        // the same painting as large as it is, for a screen's ground
        "scene" => (format!("Art/Textures/Interface/LoadingImages/{name}.dds"), "jpg"),
        // and small, for a card
        "card" => (format!("Art/Textures/Interface/LoadingImages/{name}.dds"), "jpg"),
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
    // the number tells these from the ones kept with less care before
    let made = if matches!(kind, "scene" | "painting") { "2" } else { "" };
    Some((path, format!("{kind}{made}-{name}.{ext}")))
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
fn painting(img: &RgbaImage, width: u32) -> RgbaImage {
    let (w, h) = img.dimensions();
    let (x, y) = (w / 10, h / 25);
    within(imageops::crop_imm(img, x, y, w - 2 * x, h * 62 / 100).to_image(), width)
}

/// `img` as wide as `width`, larger or smaller, its fine detail kept clear.
fn crisp(img: &RgbaImage, width: u32) -> RgbaImage {
    let (w, h) = img.dimensions();
    imageops::unsharpen(&imageops::resize(img, width, (h * width / w).max(1), imageops::FilterType::Lanczos3), 0.9, 2)
}

fn keep(dds: Vec<u8>, wanted: &str, to: &Path) -> io::Result<()> {
    let bad = || io::Error::other(format!("{wanted} is not a picture POBT reads"));
    let img = crate::dds::decode_bytes(dds).ok_or_else(bad)?;
    // written whole, then named: a file cut short is never found
    let part = to.with_extension("part");
    let jpeg = |img| -> image::ImageResult<()> {
        let to = io::BufWriter::new(std::fs::File::create(&part)?);
        let encoder = image::codecs::jpeg::JpegEncoder::new_with_quality(to, 93);
        image::DynamicImage::ImageRgba8(img).to_rgb8().write_with_encoder(encoder)
    };
    match wanted.split('/').next() {
        Some("painting") => jpeg(crisp(&painting(&img, u32::MAX), WIDTH)),
        Some("card") => jpeg(crisp(&painting(&img, u32::MAX), CARD_WIDTH)),
        Some("scene") => jpeg(crisp(&painting(&img, u32::MAX), SCENE_WIDTH)),
        Some("land") => jpeg(within(img, LAND_WIDTH)),
        Some("node") => medallion(&img).save_with_format(&part, image::ImageFormat::Png),
        _ => img.save_with_format(&part, image::ImageFormat::Png),
    }
    .map_err(io::Error::other)?;
    std::fs::rename(&part, to)
}

/// What a client answers of the pictures asked for: the file of each it has, none for one it has not. One left out could
/// not be read now (the client is being updated, its files are held by another program): worth asking again later.
type Answer = BTreeMap<String, Option<PathBuf>>;

/// How long a client's files must have been left alone before they are read: a download, a patch or a repair writes them
/// for a while, and is neither read half done nor held up.
const QUIET: Duration = Duration::from_secs(60);

/// Whether the client in `root` changed less than `quiet` ago (or its files are away, as while one is replaced).
fn changing(root: &Path, quiet: Duration) -> bool {
    let changed = apply::changed(root).map(|at| at.elapsed().unwrap_or_default());
    changed.is_none_or(|ago| ago < quiet)
}

/// The picture the game draws in an item's socket for each thing that goes in one (runes, soul cores, idols), by its
/// name: its `CustomSocketArt` (an item, then a picture), which names most of them.
fn socket_art(files: &mut Files) -> io::Result<BTreeMap<String, String>> {
    let items = Table::parse(files.read("data/balance/baseitemtypes.datc64")?)?;
    let sockets = Table::parse(files.read("data/balance/customsocketart.datc64")?)?;
    let of = |row| {
        let name = items.string(sockets.key(row, 0)?, apply::BASE_NAME)?;
        let art = sockets.string(row, 16)?;
        // the same picture twice as large, where the client has it
        let art = art.strip_prefix("Art/2DArt/UIImages/InGame/")?;
        let path = [format!("{UI}/4K/{art}.dds"), format!("{UI}/{art}.dds")].into_iter().find(|p| files.has(p))?;
        Some((name, path))
    };
    Ok((0..sockets.rows).filter_map(of).collect())
}

/// The pictures of `wanted` from the client in `root`, kept in a folder of `cache`. None when the client is not the
/// game's asked for (`poe2`, or Path of Exile's).
///
/// Nothing here can hold the game up: its files are opened to read only, shared with every other use of them (writing,
/// renaming and deleting too), and closed before a picture is made of what was read.
fn read(root: &Path, cache: &Path, wanted: &[String], poe2: bool, quiet: Duration) -> Option<Answer> {
    let mut answer = Answer::new();
    let Some(stamp) = apply::stamp(root) else { return Some(answer) };
    let dir = cache.join(&stamp);
    let mut missing = Vec::new();
    for w in wanted {
        let Some((path, name)) = files_of(w) else {
            answer.insert(w.clone(), None);
            continue;
        };
        let file = dir.join(&name);
        if file.is_file() {
            answer.insert(w.clone(), Some(file));
        } else {
            missing.push((w, path, file));
        }
    }
    if missing.is_empty() || changing(root, quiet) {
        return Some(answer);
    }
    let later = |e: io::Error| log::info!("leveling: {} cannot be read now: {e}", root.display());
    // the file closed before the index is unpacked
    let index = Store::open(root, false).and_then(|mut store| store.read("_.index.bin")).and_then(|bytes| Index::parse(&bytes));
    let Ok(index) = index.map_err(later) else { return Some(answer) };
    if index.find("data/balance/baseitemtypes.datc64").is_some() != poe2 {
        return None;
    }
    let mut raw = Vec::new();
    {
        let Ok(mut store) = Store::open(root, false).map_err(later) else { return Some(answer) };
        let mut files = Files::new(&mut store, index);
        let mut sockets = BTreeMap::new();
        if missing.iter().any(|(w, ..)| w.starts_with("socket/")) {
            match socket_art(&mut files) {
                Ok(found) => sockets = found,
                Err(e) => log::warn!("leveling: the sockets' pictures: {e}"),
            }
        }
        for (w, path, file) in missing {
            let path = w.strip_prefix("socket/").map_or(path, |name| sockets.remove(name).unwrap_or_default());
            if path.is_empty() || !files.has(&path) {
                answer.insert(w.clone(), None);
                continue;
            }
            match files.read(&path) {
                Ok(dds) => raw.push((w, dds, file)),
                Err(e) => log::warn!("leveling: {path}: {e}"),
            }
        }
    }
    // the client changed meanwhile: what was read may be half of each
    if apply::stamp(root).as_ref() != Some(&stamp) {
        return Some(Answer::new());
    }
    if let Err(e) = std::fs::create_dir_all(&dir) {
        log::warn!("leveling: {}: {e}", dir.display());
        return Some(answer);
    }
    for (w, dds, file) in raw {
        match keep(dds, w, &file) {
            Ok(()) => {
                answer.insert(w.clone(), Some(file));
            }
            Err(e) => log::warn!("leveling: {e}"),
        }
    }
    Some(answer)
}

/// The pictures of `wanted` (JSON `["painting/OldForest", …]`), from the clients found of Path of Exile 2 (`poe2`) or
/// Path of Exile, where they are
/// often installed: JSON `{ name: file }`, "" for a picture no client has, and nothing of one that could not be read
/// now, as with no such client.
pub fn art(wanted: &str, poe2: bool) -> String {
    // one at a time: two pages asking at once would read the same files twice. The clients that are Path of Exile's
    // are kept, until they change: not opened again for every ask.
    static OTHERS: Mutex<BTreeSet<String>> = Mutex::new(BTreeSet::new());
    let mut others = OTHERS.lock().unwrap_or_else(|e| e.into_inner());
    let mut left: Vec<String> = serde_json::from_str(wanted).unwrap_or_default();
    let cache = crate::images::cache_dir().join("campaign");
    let installs = apply::find_installs();
    let mut answers: BTreeMap<String, String> = BTreeMap::new();
    for root in &installs {
        let version = format!("{root}|{poe2}|{}", apply::stamp(Path::new(root)).unwrap_or_default());
        if others.contains(&version) {
            continue;
        }
        let Some(answer) = read(Path::new(root), &cache, &left, poe2, QUIET) else {
            others.insert(version);
            continue;
        };
        for (w, file) in answer {
            answers.insert(w, file.map(|f| crate::images::uri_of(&f).to_string()).unwrap_or_default());
        }
        left.retain(|w| answers.get(w).is_none_or(String::is_empty));
        if left.is_empty() {
            break;
        }
    }
    // what an earlier version of a client had
    let now: Vec<String> = installs.iter().filter_map(|root| apply::stamp(Path::new(root))).collect();
    if now.len() == installs.len() {
        for old in std::fs::read_dir(&cache).into_iter().flatten().flatten() {
            if !now.iter().any(|stamp| old.file_name().to_string_lossy() == stamp.as_str()) {
                let _ = std::fs::remove_dir_all(old.path());
            }
        }
    }
    serde_json::to_string(&answers).unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::patch::{bundle, index::path_hash};

    #[test]
    fn a_picture_is_of_a_known_kind_and_a_plain_name() {
        assert_eq!(files_of("map/Boss").unwrap().1, "map-Boss.png");
        assert!(files_of("painting/OldForest").unwrap().0.ends_with("LoadingImages/OldForest.dds"));
        assert!(files_of("act/1BloatedMiller").unwrap().0.ends_with("Act1/WorldMapContentBloatedMiller.dds"));
        assert_eq!(files_of("node/Town").unwrap().1, "node-Town.png");
        assert_eq!(files_of("socket/Kolr's Hunt").unwrap().1, "socket-Kolr-s-Hunt.png");
        for bad in ["socket/", "socket/../a", "ui/../Boss", "ui/a//b", "ui/", "map/", "map/../Boss", "map/a.b", "other/Boss", "Boss", ""] {
            assert!(files_of(bad).is_none(), "{bad}");
        }
    }

    #[test]
    fn a_painting_loses_its_edges_and_its_loading_bar() {
        assert_eq!(painting(&RgbaImage::new(2844, 1600), WIDTH).dimensions(), (1280, 557));
        assert_eq!(painting(&RgbaImage::new(1000, 500), WIDTH).dimensions(), (800, 310));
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
        let first = read(Path::new(&root), &cache, &wanted, true, QUIET).unwrap();
        println!("{:?} {first:?}", start.elapsed());
        assert_eq!((first.len(), &first["map/NoSuch"]), (wanted.len(), &None));
        for file in first.values().flatten() {
            assert!(image::open(file).is_ok());
        }
        assert_eq!(read(Path::new(&root), &cache, &wanted, true, QUIET).unwrap(), first);
    }

    /// A client's folder of one picture and the table Path of Exile 2 is known by, in one of the two forms it comes in.
    fn client(name: &str, ggpk: bool) -> (PathBuf, PathBuf) {
        let dir = std::env::temp_dir().join(format!("pobt-campaign-{name}-{ggpk}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let root = dir.join("game");
        std::fs::create_dir_all(&root).unwrap();
        write(&root, ggpk);
        (root, dir.join("cache"))
    }

    fn write(root: &Path, ggpk: bool) {
        let mut dds = vec![0u8; 128];
        dds[..4].copy_from_slice(b"DDS ");
        // 4 x 4, uncompressed, 32 bits a pixel
        for (at, v) in [(4, 124u32), (12, 4), (16, 4), (76, 32), (80, 0x41), (88, 32), (92, 0xff), (96, 0xff00), (100, 0xff0000), (104, 0xff000000)] {
            dds[at..at + 4].copy_from_slice(&v.to_le_bytes());
        }
        dds.extend([200u8; 64]);
        let picture = files_of("map/Boss").unwrap().0;
        let mut raw = Vec::new();
        let mut put = |v: u32| raw.extend_from_slice(&v.to_le_bytes());
        put(1);
        put(3);
        raw.extend_from_slice(b"Art");
        raw.extend_from_slice(&(dds.len() as u32).to_le_bytes());
        raw.extend_from_slice(&2u32.to_le_bytes());
        for (path, size) in [(picture.as_str(), dds.len() as u32), ("data/balance/baseitemtypes.datc64", 0)] {
            raw.extend_from_slice(&path_hash(path).to_le_bytes());
            for v in [0u32, 0, size] {
                raw.extend_from_slice(&v.to_le_bytes());
            }
        }
        let (index, art) = (bundle::encode(&raw), bundle::encode(&dds));
        if ggpk {
            let path = root.join("Content.ggpk");
            crate::patch::ggpk::tests::small(&path, &index);
            crate::patch::ggpk::Ggpk::open(&path, true).unwrap().write("Bundles2/Art.bundle.bin", &art).unwrap();
        } else {
            std::fs::create_dir_all(root.join("Bundles2")).unwrap();
            std::fs::write(root.join("Bundles2/_.index.bin"), index).unwrap();
            std::fs::write(root.join("Bundles2/Art.bundle.bin"), art).unwrap();
        }
    }

    fn index_file(root: &Path, ggpk: bool) -> PathBuf {
        root.join(if ggpk { "Content.ggpk" } else { "Bundles2/_.index.bin" })
    }

    fn every(root: &Path) -> Vec<(PathBuf, Vec<u8>)> {
        let mut all = Vec::new();
        for dir in [root.to_path_buf(), root.join("Bundles2")] {
            for e in std::fs::read_dir(dir).into_iter().flatten().flatten().filter(|e| e.path().is_file()) {
                all.push((e.path(), std::fs::read(e.path()).unwrap()));
            }
        }
        all.sort();
        all
    }

    fn asked() -> Vec<String> {
        ["map/Boss", "map/NoSuch"].map(String::from).to_vec()
    }

    #[test]
    fn both_forms_of_a_client_are_read_and_left_as_they_are() {
        for ggpk in [false, true] {
            let (root, cache) = client("forms", ggpk);
            let before = every(&root);
            let answer = read(&root, &cache, &asked(), true, Duration::ZERO).unwrap();
            assert_eq!(image::open(answer["map/Boss"].as_ref().unwrap()).unwrap().to_rgba8().dimensions(), (4, 4));
            assert_eq!(answer["map/NoSuch"], None);
            assert_eq!(every(&root), before);
        }
    }

    /// The game runs, a patcher writes: their handles and POBT's are open together.
    #[test]
    fn a_client_in_use_is_read_and_its_files_stay_free() {
        for ggpk in [false, true] {
            let (root, cache) = client("used", ggpk);
            let file = index_file(&root, ggpk);
            let game = std::fs::OpenOptions::new().read(true).write(true).open(&file).unwrap();
            assert!(read(&root, &cache, &asked(), true, Duration::ZERO).unwrap()["map/Boss"].is_some());
            drop(game);
            // what POBT opens: another program still writes, renames and replaces the file
            let mut store = Store::open(&root, false).unwrap();
            store.read("_.index.bin").unwrap();
            drop(std::fs::OpenOptions::new().write(true).open(&file).unwrap());
            let aside = file.with_extension("old");
            std::fs::rename(&file, &aside).unwrap();
            std::fs::rename(&aside, &file).unwrap();
        }
    }

    #[cfg(windows)]
    #[test]
    fn a_client_held_by_another_program_is_asked_again() {
        use std::os::windows::fs::OpenOptionsExt;
        for ggpk in [false, true] {
            let (root, cache) = client("held", ggpk);
            let held = std::fs::OpenOptions::new().read(true).write(true).share_mode(0).open(index_file(&root, ggpk)).unwrap();
            assert_eq!(read(&root, &cache, &asked(), true, Duration::ZERO), Some(Answer::new()));
            drop(held);
            assert_eq!(read(&root, &cache, &asked(), true, Duration::ZERO).unwrap().len(), 2);
        }
    }

    #[test]
    fn a_client_being_updated_is_left_alone_and_read_anew_after() {
        for ggpk in [false, true] {
            let (root, cache) = client("updated", ggpk);
            let file = index_file(&root, ggpk);
            // just written
            assert_eq!(read(&root, &cache, &asked(), true, QUIET), Some(Answer::new()));
            let first = read(&root, &cache, &asked(), true, Duration::ZERO).unwrap();
            // cut short, as by a download that stopped: at every length, nothing found and nothing worse
            let whole = std::fs::read(&file).unwrap();
            for part in 0..=20 {
                std::fs::write(&file, &whole[..(whole.len() - 1) * part / 20]).unwrap();
                let answer = read(&root, &cache, &asked(), true, Duration::ZERO).unwrap_or_default();
                assert!(!answer.contains_key("map/Boss") || ggpk, "{part}");
            }
            // away, while it is replaced
            std::fs::remove_file(&file).unwrap();
            assert_eq!(read(&root, &cache, &asked(), true, Duration::ZERO), Some(Answer::new()));
            // whole again, another version: its own folder of pictures
            let _ = std::fs::remove_file(root.join("Content.ggpk"));
            write(&root, ggpk);
            let again = std::fs::File::options().write(true).open(&file).unwrap();
            again.set_modified(std::time::SystemTime::now() + Duration::from_secs(5)).unwrap();
            drop(again);
            let second = read(&root, &cache, &asked(), true, Duration::ZERO).unwrap();
            assert!(second["map/Boss"].is_some());
            assert_ne!(second["map/Boss"], first["map/Boss"]);
        }
    }

    /// Whatever bytes a damaged client has: an error, not a crash nor all the memory.
    #[test]
    fn a_damaged_client_gives_no_picture() {
        let (root, cache) = client("damaged", true);
        let file = index_file(&root, true);
        let whole = std::fs::read(&file).unwrap();
        for at in (0..whole.len() - 4).step_by(3) {
            let mut bytes = whole.clone();
            bytes[at..at + 4].copy_from_slice(&[0xff, 0xff, 0xff, 0x7f]);
            std::fs::write(&file, bytes).unwrap();
            let _ = read(&root, &cache, &asked(), true, Duration::ZERO);
        }
    }
}
