//! The passive tree's pictures for the web (`web/pack.mjs` runs it): what `ImgLoad`, `ImgUri`, `ImgAtlas` and
//! `ImgSmaller` answer the tree's art (service/tree.lua `art`) for the files of Path of Building's TreeData, made by the
//! app's own converters (`images`), into JSON. The pictures are left in the cache (`LOCALAPPDATA`: give it one of its own).
//!
//!     cargo run --release --example web_art -- <Path of Building folder> <out.json> <tree version>...
use pobt_native::images;
use serde_json::{Map, Value, json};
use std::path::Path;

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let [pob, out, versions @ ..] = args.as_slice() else { panic!("<POB folder> <out.json> <tree version>...") };
    let trees = Path::new(pob).join("TreeData");
    let mut made = Map::new();
    let mut pages = Vec::new();
    for folder in ["", "legion"].into_iter().chain(versions.iter().map(String::as_str)) {
        let mut files: Vec<_> = std::fs::read_dir(trees.join(folder)).into_iter().flatten().flatten().map(|e| e.path()).collect();
        files.sort();
        for file in files.iter().filter(|f| f.is_file()) {
            let name = file.file_name().unwrap().to_string_lossy().into_owned();
            if ![".png", ".jpg", ".webp", ".dds.zst"].iter().any(|e| name.ends_with(e)) {
                continue;
            }
            let (id, w, h, layers) = images::load(file);
            assert!(w > 0, "{}: cannot be read", file.display());
            // a texture array is drawn from its pages; a picture of one layer is a file of its own
            let atlas = if name.ends_with(".dds.zst") { images::atlas(id) } else { None };
            let atlas: Value = atlas.map(|a| serde_json::from_str(&a).unwrap()).unwrap_or_default();
            let uri = images::uri(id, 0, [1.0; 3]).map(|u| u.0.to_string()).unwrap();
            let mut page = |uri: &str, w: u64, h: u64| pages.push((uri.to_string(), w as u32, h as u32));
            match atlas["pages"].as_array() {
                Some(list) => list.iter().for_each(|p| page(p["uri"].as_str().unwrap(), p["w"].as_u64().unwrap(), p["h"].as_u64().unwrap())),
                None => page(&uri, w as u64, h as u64),
            }
            let path = if folder.is_empty() { format!("TreeData/{name}") } else { format!("TreeData/{folder}/{name}") };
            made.insert(path, json!({ "w": w, "h": h, "layers": layers, "uri": uri, "atlas": atlas }));
        }
    }
    let smaller: Vec<Vec<String>> = serde_json::from_str(&images::smaller_of(&pages)).unwrap();
    let pages: Map<String, Value> = pages.into_iter().zip(smaller).map(|((uri, _, _), s)| (uri, json!(s))).collect();
    std::fs::write(out, json!({ "files": made, "pages": pages }).to_string()).unwrap();
}
