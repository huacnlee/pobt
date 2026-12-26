//! Pictures of passives and of ascendancies ("ClassesDeadeye") outside the tree (the build guides), cut out of the art
//! of the passive tree in the user's Path of Building, each kept in the cache: Path of Exile's are parts of `skills-3.jpg` (`sprites.lua` says where), Path of
//! Exile 2's are layers of its `skills_*.dds.zst` (`tree.json`'s `ddsCoords`, counted from 1).

use std::{
    collections::HashMap,
    hash::{DefaultHasher, Hash, Hasher},
    path::{Path, PathBuf},
};

use image::RgbaImage;

/// The files of the pictures of `icons` (their paths as the tree's data has them), in `dir`'s tree of `version`
/// ("3_30"); `None` for one the tree has no picture of.
pub fn pictures(dir: &Path, version: &str, icons: &[String]) -> Vec<Option<PathBuf>> {
    let tree = dir.join("TreeData").join(version);
    let out: Vec<PathBuf> = icons.iter().map(|i| kept(&tree, i)).collect();
    let missing: Vec<usize> = (0..icons.len()).filter(|&i| !out[i].is_file()).collect();
    if !missing.is_empty() {
        let want: Vec<&str> = missing.iter().map(|&i| icons[i].as_str()).collect();
        let cut = if tree.join("sprites.lua").is_file() { from_sprites(&tree, &want) } else { from_layers(&tree, &want) };
        for (i, picture) in missing.into_iter().zip(cut) {
            if let Some(p) = picture {
                let _ = p.save(&out[i]);
            }
        }
    }
    out.into_iter().map(|p| p.is_file().then_some(p)).collect()
}

fn kept(tree: &Path, icon: &str) -> PathBuf {
    let mut h = DefaultHasher::new();
    (tree, icon).hash(&mut h);
    crate::images::cache_dir().join(format!("passive-{:016x}.png", h.finish()))
}

/// Where `icon` is in the largest section of `sprites.lua` that has it: x, y, width, height.
fn sprite(lua: &str, icon: &str) -> Option<[u32; 4]> {
    ["keystoneActive", "notableActive", "normalActive", "ascendancy"].iter().find_map(|section| {
        let from = lua.find(&format!("[\"{section}\"]"))?;
        // the next section's file starts after this one's coordinates
        let body = &lua[from..];
        let first = body.find("[\"filename\"]")? + 1;
        let end = body[first..].find("[\"filename\"]").map_or(body.len(), |e| first + e);
        let body = &body[..end];
        let at = &body[body.find(&format!("[\"{icon}\"]"))?..];
        let at = &at[..at.find('}')?];
        let number = |key: &str| {
            let rest = &at[at.find(&format!("[\"{key}\"]"))? + key.len() + 4..];
            rest.trim_start_matches([' ', '=']).split(|c: char| !c.is_ascii_digit()).next()?.parse().ok()
        };
        Some([number("x")?, number("y")?, number("w")?, number("h")?])
    })
}

fn from_sprites(tree: &Path, icons: &[&str]) -> Vec<Option<RgbaImage>> {
    let lua = std::fs::read_to_string(tree.join("sprites.lua")).unwrap_or_default();
    // an ascendancy's own art is on a sheet of its own
    let mut sheets: HashMap<&str, Option<RgbaImage>> = HashMap::new();
    icons
        .iter()
        .map(|icon| {
            let [x, y, w, h] = sprite(&lua, icon)?;
            let file = if icon.starts_with("Classes") { "ascendancy-3.webp" } else { "skills-3.jpg" };
            let sheet = sheets.entry(file).or_insert_with(|| crate::images::decode(&tree.join(file))).as_ref()?;
            (w > 0 && h > 0 && x + w <= sheet.width() && y + h <= sheet.height()).then(|| image::imageops::crop_imm(sheet, x, y, w, h).to_image())
        })
        .collect()
}

fn from_layers(tree: &Path, icons: &[&str]) -> Vec<Option<RgbaImage>> {
    let mut out: Vec<Option<RgbaImage>> = vec![None; icons.len()];
    let json: serde_json::Value = std::fs::read(tree.join("tree.json")).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
    let Some(files) = json["ddsCoords"].as_object() else { return out };
    // each icon from the file with the largest pictures that has it
    let mut arts: Vec<&String> = files.keys().filter(|f| f.starts_with("skills_") || f.starts_with("ascendancy-background_")).collect();
    let side = |f: &str| f.split('_').nth(1).and_then(|s| s.parse::<u32>().ok()).unwrap_or(0);
    arts.sort_by_key(|f| std::cmp::Reverse(side(f)));
    for file in arts {
        let mut wanted: HashMap<usize, Vec<usize>> = HashMap::new();
        for (i, icon) in icons.iter().enumerate() {
            if out[i].is_none() && let Some(layer) = files[file][*icon].as_u64().filter(|&l| l > 0) {
                wanted.entry(layer as usize - 1).or_default().push(i);
            }
        }
        let Some(&last) = wanted.keys().max() else { continue };
        crate::dds::each_layer(&tree.join(file), |layer, picture| {
            for &i in wanted.get(&layer).into_iter().flatten() {
                out[i] = Some(picture.clone());
            }
            layer < last
        });
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_sprite_is_found_in_its_own_section() {
        let lua = r#"["normalActive"]= { ["filename"]= "a.jpg", ["coords"]= { ["Art/a.png"]= { ["x"]= 1, ["y"]= 2, ["w"]= 27, ["h"]= 28 } } },
["notableActive"]= { ["filename"]= "a.jpg", ["coords"]= { ["Art/a.png"]= {
["x"]= 300,
["y"]= 40,
["w"]= 38,
["h"]= 39
} } },
["keystoneActive"]= { ["filename"]= "a.jpg", ["coords"]= { ["Art/k.png"]= { ["x"]= 5, ["y"]= 6, ["w"]= 53, ["h"]= 54 } } },
["normalInactive"]= { ["filename"]= "b.jpg", ["coords"]= { ["Art/z.png"]= { ["x"]= 9, ["y"]= 9, ["w"]= 9, ["h"]= 9 } } }"#;
        assert_eq!(sprite(lua, "Art/a.png"), Some([300, 40, 38, 39]));
        assert_eq!(sprite(lua, "Art/k.png"), Some([5, 6, 53, 54]));
        assert_eq!(sprite(lua, "Art/z.png"), None);
    }

    /// Whether the Path of Building at `dir` has its trees' art, of any version: the one CI fetches
    /// (`scripts/fetch-pob.mjs`) has at most their `.lua` and `.json`.
    fn has_art(dir: &Path) -> bool {
        let files = |dir: &Path| std::fs::read_dir(dir).into_iter().flatten().flatten().map(|e| e.path());
        files(&dir.join("TreeData"))
            .flat_map(|version| files(&version))
            .any(|f| f.extension().is_some_and(|e| ["jpg", "webp", "zst"].iter().any(|art| e == *art)))
    }

    /// Every passive the build guides name has a picture in the installed Path of Building (`POB_DIR`, `POB2_DIR`);
    /// skipped for one without the trees' art.
    #[test]
    fn the_guides_passives_have_pictures() {
        let refs: serde_json::Value = serde_json::from_str(include_str!("../../../src/leveling/data/builds-ref.json")).unwrap();
        for (game, var) in [("poe1", "POB_DIR"), ("poe2", "POB2_DIR")] {
            let Some(dir) = std::env::var_os(var).map(PathBuf::from) else { continue };
            if !has_art(&dir) {
                eprintln!("skipped {game}: no passive tree art in {var} ({})", dir.display());
                continue;
            }
            let icons: Vec<String> = refs[game]["passives"].as_object().unwrap().values().map(|p| p["icon"].as_str().unwrap().to_string()).collect();
            let found = pictures(&dir, refs[game]["tree"].as_str().unwrap(), &icons);
            for (icon, file) in icons.iter().zip(found) {
                let (w, h) = image::image_dimensions(file.unwrap_or_else(|| panic!("{game}: no picture of {icon}"))).unwrap();
                assert!(w >= 20 && h >= 20, "{icon}: {w}x{h}");
            }
            // the picture at a guide's head
            let art: Vec<String> = refs[game]["classes"].as_object().unwrap().keys().map(|a| format!("Classes{a}")).collect();
            for (name, file) in art.iter().zip(pictures(&dir, refs[game]["tree"].as_str().unwrap(), &art)) {
                let (w, h) = image::image_dimensions(file.unwrap_or_else(|| panic!("{game}: no picture of {name}"))).unwrap();
                eprintln!("{name}: {w}x{h}");
                assert!(w >= 400 && h >= 400, "{name}: {w}x{h}");
            }
        }
    }
}
