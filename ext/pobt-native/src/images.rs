//! Image handles. The canvas loads images by path, so every image POB draws
//! is a file: POB's own PNG/JPG/WebP files as they are, and the images made
//! here (art slices, tinted copies, decoded DDS) in the cache directory.
//!
//! SimpleGraphic multiplies images by the draw colour; a canvas cannot, so
//! a tinted copy is made in the background the first time a colour is used,
//! and the plain image is drawn until it is ready.

use std::{
    collections::{HashMap, HashSet},
    hash::{DefaultHasher, Hash, Hasher},
    path::{Path, PathBuf},
    sync::{Arc, Mutex, OnceLock, mpsc},
};

use image::{RgbaImage, imageops};

pub struct ImageInfo {
    /// The file the canvas draws; `None` while it is not ready or failed.
    pub uri: Option<Arc<str>>,
    /// The file the pixels come from (for tinting).
    pub file: Option<PathBuf>,
    pub width: u32,
    pub height: u32,
    /// The images of a texture array's layers after the first.
    pub layers: Vec<u32>,
}

#[derive(Default)]
struct Registry {
    images: Vec<ImageInfo>,
    arts: Vec<Option<Arc<RgbaImage>>>,
    tints: HashMap<(u32, u32), Arc<str>>,
    pending: HashSet<(u32, u32)>,
}

static REGISTRY: OnceLock<Mutex<Registry>> = OnceLock::new();
static WORKER: OnceLock<Mutex<mpsc::Sender<Job>>> = OnceLock::new();

fn registry() -> std::sync::MutexGuard<'static, Registry> {
    REGISTRY.get_or_init(Default::default).lock().unwrap_or_else(|e| e.into_inner())
}

pub fn cache_dir() -> PathBuf {
    // In the user's home (`%LOCALAPPDATA%`, `~/Library/Caches`, `~/.cache`), which `nsh.json` lets the canvas read
    // (`${homeDir}`): the canvas leaves out an image anywhere else, as the system's temporary folder on macOS.
    let base = std::env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .or_else(dirs::cache_dir)
        .unwrap_or_else(std::env::temp_dir);
    let dir = base.join("pobt").join("cache");
    let _ = std::fs::create_dir_all(&dir);
    dir
}

/// The canvas's URI of a file: its absolute path, with forward slashes.
pub fn uri_of(path: &Path) -> Arc<str> {
    let abs = if path.is_absolute() {
        path.to_path_buf()
    } else {
        std::env::current_dir().map(|d| d.join(path)).unwrap_or_else(|_| path.to_path_buf())
    };
    Arc::from(abs.to_string_lossy().replace('\\', "/").as_str())
}

fn hash_of(parts: impl Hash) -> u64 {
    let mut h = DefaultHasher::new();
    parts.hash(&mut h);
    h.finish()
}

fn canvas_loads(path: &Path) -> bool {
    let ext = path.extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase();
    matches!(ext.as_str(), "png" | "jpg" | "jpeg" | "webp" | "bmp" | "gif")
}

/// Decodes any image POB uses into RGBA.
pub fn decode(path: &Path) -> Option<RgbaImage> {
    let name = path.to_string_lossy().to_ascii_lowercase();
    if name.ends_with(".zst") || name.ends_with(".dds") {
        return crate::dds::decode(path);
    }
    image::open(path).ok().map(|i| i.to_rgba8())
}

fn push(reg: &mut Registry, info: ImageInfo) -> u32 {
    reg.images.push(info);
    reg.images.len() as u32
}

fn file_info(file: PathBuf, w: u32, h: u32) -> ImageInfo {
    ImageInfo { uri: Some(uri_of(&file)), file: Some(file), width: w, height: h, layers: Vec::new() }
}

/// Converts a file the canvas cannot load into PNGs in the cache, one per
/// array layer, keyed by the file and its time.
fn convert(path: &Path) -> Vec<(PathBuf, u32, u32)> {
    let stamp = std::fs::metadata(path).and_then(|m| m.modified()).ok();
    let key = hash_of((path, stamp));
    let out = |layer: usize| cache_dir().join(format!("conv-{key:016x}-{layer}.png"));
    let index = cache_dir().join(format!("conv-{key:016x}.layers"));
    if let Some(count) = std::fs::read_to_string(&index).ok().and_then(|s| s.trim().parse::<usize>().ok()) {
        let cached: Vec<_> = (0..count)
            .filter_map(|l| image::image_dimensions(out(l)).ok().map(|(w, h)| (out(l), w, h)))
            .collect();
        if cached.len() == count {
            return cached;
        }
    }
    let layers = if path.to_string_lossy().to_ascii_lowercase().contains(".dds") {
        crate::dds::decode_layers(path).unwrap_or_default()
    } else {
        decode(path).into_iter().collect()
    };
    let mut result = Vec::new();
    for (l, img) in layers.iter().enumerate() {
        if img.save(out(l)).is_ok() {
            result.push((out(l), img.width(), img.height()));
        }
    }
    let _ = std::fs::write(&index, result.len().to_string());
    result
}

/// A canvas-loadable file under the granted cache (`${homeDir}/…/pobt/cache`): PoB's TreeData lives outside
/// `capabilities.fs.read`, and the canvas refuses those paths (connectors, jewel rings, …).
fn mirror_for_canvas(path: &Path) -> Option<(PathBuf, u32, u32)> {
    let (w, h) = image::image_dimensions(path).ok()?;
    let cache = cache_dir();
    if path.starts_with(&cache) {
        return Some((path.to_path_buf(), w, h));
    }
    let stamp = std::fs::metadata(path).and_then(|m| m.modified()).ok();
    let ext = path.extension().and_then(|e| e.to_str()).unwrap_or("png");
    let out = cache.join(format!("file-{:016x}.{ext}", hash_of((path, stamp))));
    if !out.exists() {
        std::fs::copy(path, &out).ok()?;
    }
    Some((out, w, h))
}

/// `imgHandle:Load`: the handle id (1-based), its size (0 if missing) and
/// its number of array layers.
pub fn load(path: &Path) -> (u32, u32, u32, u32) {
    let files = if canvas_loads(path) {
        mirror_for_canvas(path).into_iter().collect()
    } else {
        convert(path)
    };
    let mut reg = registry();
    let Some((first, w, h)) = files.first().cloned() else {
        let id = push(&mut reg, ImageInfo { uri: None, file: None, width: 0, height: 0, layers: Vec::new() });
        return (id, 0, 0, 1);
    };
    let layers: Vec<u32> = files[1..].iter().map(|(f, w, h)| push(&mut reg, file_info(f.clone(), *w, *h))).collect();
    let count = layers.len() as u32 + 1;
    let mut info = file_info(first, w, h);
    info.layers = layers;
    let id = push(&mut reg, info);
    (id, w, h, count)
}

/// The pictures of image `id` (a texture array's layers, or its one picture) packed into a few pages, so the canvas
/// loads those rather than a file a layer: JSON `{ pages: [{ uri, w, h }], cells: [[page, x, y, w, h]] }`, a cell a
/// layer in order, `page` 1-based. The pages are made once into the cache, named by the layers' files.
pub fn atlas(id: u32) -> Option<String> {
    static MADE: OnceLock<Mutex<HashMap<u32, String>>> = OnceLock::new();
    let made = MADE.get_or_init(Default::default);
    if let Some(json) = made.lock().unwrap().get(&id) {
        return Some(json.clone());
    }
    let files: Vec<(PathBuf, u32, u32)> = {
        let reg = registry();
        let info = reg.images.get(id.wrapping_sub(1) as usize)?;
        let mut list = vec![(info.file.clone()?, info.width, info.height)];
        for l in &info.layers {
            let i = reg.images.get(l.wrapping_sub(1) as usize)?;
            list.push((i.file.clone()?, i.width, i.height));
        }
        list
    };
    // v2: pages kept under the canvas's 64 MB an image
    let key = hash_of(("v2", &files));
    let index = cache_dir().join(format!("atlas-{key:016x}.json"));
    let json = match std::fs::read_to_string(&index) {
        Ok(json) => json,
        Err(_) => {
            // a grid of cells of the largest layer's size, 2 pixels apart so the canvas's filtering keeps to a cell;
            // a page under 4096 a side, as the canvas loads no image of 64 MB (4096 × 4096 × 4) or more
            const MAX: u32 = 4095;
            const PAD: u32 = 2;
            let cw = files.iter().map(|f| f.1).max()?.max(1);
            let ch = files.iter().map(|f| f.2).max()?.max(1);
            let cols = ((MAX + PAD) / (cw + PAD)).max(1);
            let rows = ((MAX + PAD) / (ch + PAD)).max(1);
            let per = (cols * rows) as usize;
            let mut pages = Vec::new();
            let mut cells = Vec::new();
            for (p, chunk) in files.chunks(per).enumerate() {
                let n = chunk.len() as u32;
                let (used_cols, used_rows) = (n.min(cols), n.div_ceil(cols));
                let (pw, ph) = (used_cols * (cw + PAD) - PAD, used_rows * (ch + PAD) - PAD);
                let mut page = RgbaImage::new(pw, ph);
                for (i, (file, w, h)) in chunk.iter().enumerate() {
                    let (x, y) = ((i as u32 % cols) * (cw + PAD), (i as u32 / cols) * (ch + PAD));
                    if let Some(img) = decode(file) {
                        imageops::replace(&mut page, &img, x as i64, y as i64);
                    }
                    cells.push(serde_json::json!([p + 1, x, y, w, h]));
                }
                let out = cache_dir().join(format!("atlas-{key:016x}-{p}.png"));
                page.save(&out).ok()?;
                pages.push(serde_json::json!({ "uri": &*uri_of(&out), "w": pw, "h": ph }));
            }
            let json = serde_json::json!({ "pages": pages, "cells": cells }).to_string();
            // written last: a page missing makes it again
            let _ = std::fs::write(&index, &json);
            json
        }
    };
    made.lock().unwrap().insert(id, json.clone());
    Some(json)
}

/// Parts of image files multiplied by a colour each, as SimpleGraphic multiplies what it draws by the draw colour:
/// the tree page's node power heat map and trees compared (PassiveTreeView's SetDrawColor before a node's base art),
/// which a canvas drawing could only make with a composite operation a node. `cells` are `[file, x, y, w, h,
/// 0xRRGGBB]` (the file's pixels, the file a canvas URI); JSON `{ pages: [{ uri, w, h }], cells: [[page, x, y, w, h]
/// | null] }`, a cell each in order (`page` 1-based; null for a file that cannot be read), packed in rows into pages
/// under 4096 a side, made once into the cache, named by what they hold.
pub fn tinted(cells: &[(String, u32, u32, u32, u32, u32)]) -> Option<String> {
    // the files' times too: a file changed (another POB) makes them again
    let stamps: Vec<_> = {
        let mut files: Vec<&str> = cells.iter().map(|c| c.0.as_str()).collect();
        files.sort_unstable();
        files.dedup();
        files.into_iter().map(|f| (f, std::fs::metadata(f).and_then(|m| m.modified()).ok())).collect()
    };
    let key = hash_of(("tint-v1", cells, stamps));
    let index = cache_dir().join(format!("tinted-{key:016x}.json"));
    if let Ok(json) = std::fs::read_to_string(&index) {
        return Some(json);
    }
    let mut sources: HashMap<&str, Option<RgbaImage>> = HashMap::new();
    for c in cells {
        sources.entry(c.0.as_str()).or_insert_with(|| decode(Path::new(&c.0)));
    }
    // the part of its file each cell is, within the file
    let parts: Vec<Option<(u32, u32, u32, u32)>> = cells
        .iter()
        .map(|(file, x, y, w, h, _)| {
            let src = sources.get(file.as_str())?.as_ref()?;
            let (x, y) = ((*x).min(src.width()), (*y).min(src.height()));
            let (w, h) = ((*w).min(src.width() - x), (*h).min(src.height() - y));
            (w > 0 && h > 0).then_some((x, y, w, h))
        })
        .collect();
    // rows of cells, tallest first, 2 pixels apart so the canvas's filtering keeps to a cell
    const MAX: u32 = 4095;
    const PAD: u32 = 2;
    let mut order: Vec<usize> = (0..cells.len()).filter(|&i| parts[i].is_some()).collect();
    order.sort_by_key(|&i| std::cmp::Reverse(parts[i].unwrap().3));
    let mut placed: Vec<Option<(usize, u32, u32)>> = vec![None; cells.len()];
    let mut sizes: Vec<(u32, u32)> = Vec::new();
    let (mut page, mut x, mut y, mut row) = (0usize, 0u32, 0u32, 0u32);
    for &i in &order {
        let (_, _, w, h) = parts[i].unwrap();
        let (w, h) = (w.min(MAX), h.min(MAX));
        if x > 0 && x + w > MAX {
            (x, y, row) = (0, y + row + PAD, 0);
        }
        if y > 0 && y + h > MAX {
            (page, x, y, row) = (page + 1, 0, 0, 0);
        }
        if sizes.len() <= page {
            sizes.push((0, 0));
        }
        placed[i] = Some((page, x, y));
        sizes[page] = (sizes[page].0.max(x + w), sizes[page].1.max(y + h));
        x += w + PAD;
        row = row.max(h);
    }
    let mut pages: Vec<RgbaImage> = sizes.iter().map(|&(w, h)| RgbaImage::new(w.max(1), h.max(1))).collect();
    let mut out_cells = Vec::with_capacity(cells.len());
    for (i, (file, _, _, _, _, rgb)) in cells.iter().enumerate() {
        let (Some((sx, sy, w, h)), Some((p, x, y))) = (parts[i], placed[i]) else {
            out_cells.push(serde_json::Value::Null);
            continue;
        };
        let (w, h) = (w.min(MAX), h.min(MAX));
        let src = sources[file.as_str()].as_ref()?;
        let m = [rgb >> 16 & 255, rgb >> 8 & 255, rgb & 255].map(|c| c as f32 / 255.0);
        let mut part = imageops::crop_imm(src, sx, sy, w, h).to_image();
        for px in part.pixels_mut() {
            for c in 0..3 {
                px.0[c] = (px.0[c] as f32 * m[c]).round() as u8;
            }
        }
        imageops::replace(&mut pages[p], &part, x as i64, y as i64);
        out_cells.push(serde_json::json!([p + 1, x, y, w, h]));
    }
    let mut out_pages = Vec::with_capacity(pages.len());
    for (p, img) in pages.iter().enumerate() {
        let out = cache_dir().join(format!("tinted-{key:016x}-{p}.png"));
        img.save(&out).ok()?;
        out_pages.push(serde_json::json!({ "uri": &*uri_of(&out), "w": img.width(), "h": img.height() }));
    }
    let json = serde_json::json!({ "pages": out_pages, "cells": out_cells }).to_string();
    // written last: a page missing makes them again
    let _ = std::fs::write(&index, &json);
    Some(json)
}

/// `NewArtHandle`: CPU-side pixels to slice images from.
pub fn art_load(path: &Path) -> Option<(u32, u32, u32)> {
    let img = decode(path)?;
    let (w, h) = img.dimensions();
    let mut reg = registry();
    reg.arts.push(Some(Arc::new(img)));
    Some((reg.arts.len() as u32, w, h))
}

fn art(id: u32) -> Option<Arc<RgbaImage>> {
    registry().arts.get(id.checked_sub(1)? as usize).cloned().flatten()
}

fn save_generated(key: u64, make: impl FnOnce() -> RgbaImage) -> (u32, u32, u32) {
    let out = cache_dir().join(format!("art-{key:016x}.png"));
    let (w, h) = match image::image_dimensions(&out) {
        Ok(d) => d,
        Err(_) => {
            let img = make();
            let _ = img.save(&out);
            img.dimensions()
        }
    };
    let mut reg = registry();
    let id = push(&mut reg, file_info(out, w, h));
    (id, w, h)
}

/// `imgHandle:LoadArtRectangle`.
pub fn art_rect(art_id: u32, x1: i64, y1: i64, x2: i64, y2: i64) -> Option<(u32, u32, u32)> {
    let src = art(art_id)?;
    let (x1, x2) = (x1.min(x2).max(0) as u32, x1.max(x2).max(0) as u32);
    let (y1, y2) = (y1.min(y2).max(0) as u32, y1.max(y2).max(0) as u32);
    let key = hash_of(("rect", Arc::as_ptr(&src) as usize, src.dimensions(), x1, y1, x2, y2, src.as_raw().len()));
    let key = key ^ hash_of(&src.as_raw()[..src.as_raw().len().min(4096)]);
    Some(save_generated(key, || imageops::crop_imm(src.as_ref(), x1, y1, x2 - x1, y2 - y1).to_image()))
}

/// `imgHandle:LoadArtArcBand`: the quarter ring between two radii, above and
/// left of the centre, as SimpleGraphic cuts it.
pub fn art_arc(art_id: u32, xc: i64, yc: i64, rmin: i64, rmax: i64) -> Option<(u32, u32, u32)> {
    let src = art(art_id)?;
    let (rmin, rmax) = (rmin.min(rmax), rmin.max(rmax));
    let (x1, y1) = (xc - rmax, yc - rmax);
    if x1 < 0 || y1 < 0 {
        return None;
    }
    let (w, h) = ((xc - x1) as u32, (yc - y1) as u32);
    let key = hash_of(("arc", src.dimensions(), xc, yc, rmin, rmax)) ^ hash_of(&src.as_raw()[..src.as_raw().len().min(4096)]);
    Some(save_generated(key, || {
        let mut out = RgbaImage::new(w, h);
        let (rmin_sq, rmax_sq) = ((rmin * 2).pow(2), (rmax * 2).pow(2));
        let (width, height) = (w as i64 * 2, h as i64 * 2);
        for row in (1..height).step_by(2) {
            let dy = height - row;
            let mut col_lo = None;
            for x in (1..width).step_by(2) {
                let dx = width - x;
                if dx * dx + dy * dy <= rmax_sq {
                    col_lo = Some(x);
                    break;
                }
            }
            let Some(col_lo) = col_lo else { continue };
            let mut col_hi = width;
            for x in (col_lo..width).step_by(2) {
                let dx = width - x;
                if dx * dx + dy * dy < rmin_sq {
                    col_hi = x;
                    break;
                }
            }
            let y = (row / 2) as u32;
            for x in (col_lo / 2) as u32..(col_hi / 2) as u32 {
                let (sx, sy) = (x1 as u32 + x, y1 as u32 + y);
                if sx < src.width() && sy < src.height() {
                    out.put_pixel(x, y, *src.get_pixel(sx, sy));
                }
            }
        }
        out
    }))
}

pub fn size(id: u32) -> (u32, u32) {
    let reg = registry();
    reg.images.get(id.wrapping_sub(1) as usize).map(|i| (i.width, i.height)).unwrap_or((0, 0))
}

pub fn unload(_id: u32) {}

/// Quantises a colour channel for the tint cache.
fn q(c: f32) -> u32 {
    (c.clamp(0.0, 1.0) * 15.0).round() as u32
}

/// The file to draw layer `layer` (0-based) of image `id` with,
/// multiplied by `rgb`.
pub fn uri(id: u32, layer: u32, rgb: [f32; 3]) -> Option<(Arc<str>, u32, u32)> {
    let mut reg = registry();
    let mut info = reg.images.get(id.wrapping_sub(1) as usize)?;
    let mut id = id;
    if layer > 0 {
        id = *info.layers.get(layer as usize - 1)?;
        info = reg.images.get(id.wrapping_sub(1) as usize)?;
    }
    let base = info.uri.clone()?;
    let (w, h) = (info.width, info.height);
    let key = q(rgb[0]) << 10 | q(rgb[1]) << 5 | q(rgb[2]);
    if key == (15 << 10 | 15 << 5 | 15) {
        return Some((base, w, h));
    }
    if let Some(t) = reg.tints.get(&(id, key)) {
        return Some((t.clone(), w, h));
    }
    let file = info.file.clone();
    if reg.pending.insert((id, key)) {
        let _ = worker().send(Job { id, key, file });
    }
    Some((base, w, h))
}

struct Job {
    id: u32,
    key: u32,
    file: Option<PathBuf>,
}

fn worker() -> mpsc::Sender<Job> {
    WORKER
        .get_or_init(|| {
            let (tx, rx) = mpsc::channel::<Job>();
            std::thread::Builder::new()
                .name("pobt-tint".into())
                .spawn(move || {
                    let mut decoded: HashMap<PathBuf, Arc<RgbaImage>> = HashMap::new();
                    while let Ok(job) = rx.recv() {
                        let Some(file) = job.file else { continue };
                        let out = cache_dir().join(format!(
                            "tint-{:016x}-{:04x}.png",
                            hash_of((&file, std::fs::metadata(&file).and_then(|m| m.modified()).ok())),
                            job.key
                        ));
                        if !out.exists() {
                            let src = match decoded.get(&file) {
                                Some(s) => s.clone(),
                                None => {
                                    let Some(img) = decode(&file) else { continue };
                                    if decoded.len() > 32 {
                                        decoded.clear();
                                    }
                                    let img = Arc::new(img);
                                    decoded.insert(file.clone(), img.clone());
                                    img
                                }
                            };
                            let m = [(job.key >> 10) & 31, (job.key >> 5) & 31, job.key & 31].map(|c| c as f32 / 15.0);
                            let mut img = (*src).clone();
                            for p in img.pixels_mut() {
                                for c in 0..3 {
                                    p.0[c] = (p.0[c] as f32 * m[c]).round() as u8;
                                }
                            }
                            if img.save(&out).is_err() {
                                continue;
                            }
                        }
                        let mut reg = registry();
                        reg.tints.insert((job.id, job.key), uri_of(&out));
                        reg.pending.remove(&(job.id, job.key));
                    }
                })
                .expect("tint worker");
            Mutex::new(tx)
        })
        .lock()
        .unwrap()
        .clone()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tinted_cells_are_their_parts_multiplied_by_their_colours() {
        let dir = std::env::temp_dir().join(format!("pobt-tinted-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let file = dir.join("sheet.png");
        let mut sheet = RgbaImage::new(8, 4);
        for (x, _, p) in sheet.enumerate_pixels_mut() {
            *p = if x < 4 { image::Rgba([200, 100, 50, 255]) } else { image::Rgba([255, 255, 255, 128]) };
        }
        sheet.save(&file).unwrap();
        let uri = uri_of(&file).to_string();
        let cells = vec![
            (uri.clone(), 0, 0, 4, 4, 0xff0000),
            (uri.clone(), 4, 0, 4, 4, 0x808080),
            (dir.join("missing.png").to_string_lossy().into_owned(), 0, 0, 4, 4, 0xffffff),
        ];
        let json: serde_json::Value = serde_json::from_str(&tinted(&cells).unwrap()).unwrap();
        assert!(json["cells"][2].is_null());
        let page = image::open(json["pages"][0]["uri"].as_str().unwrap()).unwrap().to_rgba8();
        let at = |i: usize| {
            let c = &json["cells"][i];
            assert_eq!((c[0].as_u64(), c[3].as_u64(), c[4].as_u64()), (Some(1), Some(4), Some(4)));
            *page.get_pixel(c[1].as_u64().unwrap() as u32 + 1, c[2].as_u64().unwrap() as u32 + 1)
        };
        assert_eq!(at(0).0, [200, 0, 0, 255]);
        assert_eq!(at(1).0, [128, 128, 128, 128]);
        // made once: asked again, the same pages
        assert_eq!(tinted(&cells), tinted(&cells));
        let _ = std::fs::remove_dir_all(&dir);
    }
}
