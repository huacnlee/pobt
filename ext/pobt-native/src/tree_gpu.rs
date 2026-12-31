//! The passive tree drawn by the GPU: what the editor recorded of it (src/editor/pages/tree/record.ts) stays in the
//! GPU's memory, and each frame draws it where the view is, so a pan or a zoom records and rasterizes nothing and is
//! as sharp as it rests.
//!
//! Its images are read off the render thread. The smallest copy of each comes first and stays; a finer one follows when
//! the view shows its pixels, or ahead of it while there is room, those most is drawn from first; it goes again when they
//! take more than [`BUDGET`] and the view has left it.

use std::{
    collections::HashMap,
    path::PathBuf,
    sync::{Arc, Mutex, mpsc},
    time::Duration,
};

use nsh_core::JsonValue;
use nsh_gpu::{GpuContext, GpuFrame, GpuRenderer, wgpu};

/// Something drawn, as record.ts writes it: `[a, b, c, d]`, four numbers each.
///
/// An image: `a` its corner and its side along the texture's U, `b` its side along V, its alpha and how much of the
/// texture its kite shows, `c` its part of the image in pixels of the full size, `d` 0, the image's index, and 1 for the
/// ground: one tile of it, repeated over the whole view.
///
/// A shape: `a` a line's ends, or a circle's centre and radius; `b` an arc's start and sweep, and the alpha; `c` its
/// colour; `d` 1 a line, 2 an arc, 3 a disc, then the line's width in points and in tree units, and whether its ends
/// are round.
type Item = [f32; 16];

const ITEM_BYTES: u64 = size_of::<Item>() as u64;

/// The most bytes of finer copies kept that the view does not show, and read ahead of a zoom.
const BUDGET: u64 = 448 << 20;

/// The most bytes handed to the GPU at once: a large image goes in bands, so no frame waits for all of it.
const BAND: usize = 4 << 20;

/// How many frames an image no recording has any more is kept: the marks come and go with the pointer.
const KEPT: u64 = 2000;

/// Threads reading images.
const READERS: usize = 3;

/// The levels of a copy that are made, at most.
const MAX_LEVELS: u32 = 10;

type Box2 = [f32; 4];

fn meets(a: &Box2, b: &Box2) -> bool {
    a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]
}

/// Whether, and where, an item is, in tree units; `slack`: a point of the screen in tree units.
fn bounds(i: &Item, slack: f32) -> Box2 {
    match i[12] as u32 {
        0 => {
            let xs = [i[0], i[0] + i[2], i[0] + i[4], i[0] + i[2] + i[4]];
            let ys = [i[1], i[1] + i[3], i[1] + i[5], i[1] + i[3] + i[5]];
            let min = |v: &[f32; 4]| v.iter().copied().fold(f32::INFINITY, f32::min);
            let max = |v: &[f32; 4]| v.iter().copied().fold(f32::NEG_INFINITY, f32::max);
            [min(&xs), min(&ys), max(&xs), max(&ys)]
        }
        1 => {
            let g = (i[13] * slack + i[14]) / 2.0;
            [i[0].min(i[2]) - g, i[1].min(i[3]) - g, i[0].max(i[2]) + g, i[1].max(i[3]) + g]
        }
        _ => {
            let g = i[2] + (i[13] * slack + i[14]) / 2.0;
            [i[0] - g, i[1] - g, i[0] + g, i[1] + g]
        }
    }
}

/// Items drawn in one call: `from..to` of the buffer, of one image (none: shapes).
#[derive(Debug, Clone, PartialEq)]
struct Batch {
    image: Option<usize>,
    from: u32,
    to: u32,
}

/// The side of a cell of the grid [`batches`] tells by what is over what, in tree units.
const CELL: f32 = 256.0;

/// `items` in an order that draws the same with fewer changes of image: an item joins the last batch of its image
/// unless something drawn since is where it is.
fn batches(items: &[Item]) -> (Vec<Item>, Vec<Batch>) {
    let mut lists: Vec<(Option<usize>, Vec<Item>)> = Vec::new();
    let mut last_of: HashMap<Option<usize>, usize> = HashMap::new();
    // the last batch with something in each cell
    let mut cells: HashMap<(i32, i32), usize> = HashMap::new();
    for item in items {
        let image = (item[12] == 0.0).then_some(item[13] as usize);
        // a shape's width follows the zoom: taken as wide as it is zoomed far out
        let b = bounds(item, 32.0);
        let span = |lo: f32, hi: f32| (lo / CELL).floor() as i32..=(hi / CELL).floor() as i32;
        let covered = || span(b[1], b[3]).flat_map(|y| span(b[0], b[2]).map(move |x| (x, y)));
        let over = covered().filter_map(|c| cells.get(&c).copied()).max();
        let batch = match last_of.get(&image) {
            Some(&at) if over.is_none_or(|o| o <= at) => at,
            _ => {
                lists.push((image, Vec::new()));
                last_of.insert(image, lists.len() - 1);
                lists.len() - 1
            }
        };
        lists[batch].1.push(*item);
        for c in covered() {
            let at = cells.entry(c).or_insert(batch);
            *at = (*at).max(batch);
        }
    }
    let mut out = Vec::with_capacity(items.len());
    let mut made = Vec::with_capacity(lists.len());
    for (image, list) in lists {
        let from = out.len() as u32;
        out.extend(list);
        made.push(Batch { image, from, to: out.len() as u32 });
    }
    (out, made)
}

/// What a prop holds: the images' files and the items. Anything not finite, or of an image that is not there, is left
/// out.
fn scene_of(value: &JsonValue) -> (Vec<Arc<[PathBuf]>>, Vec<Item>) {
    let images: Vec<Arc<[PathBuf]>> = value["images"]
        .as_array()
        .into_iter()
        .flatten()
        .map(|files| files.as_array().into_iter().flatten().filter_map(|f| f.as_str().map(PathBuf::from)).collect())
        .collect();
    let numbers: Vec<f32> =
        value["items"].as_array().into_iter().flatten().map(|n| n.as_f64().map_or(f32::NAN, |n| n as f32)).collect();
    let items = numbers
        .as_chunks::<16>()
        .0
        .iter()
        .filter(|i| i.iter().all(|n| n.is_finite()))
        .filter(|i| i[12] != 0.0 || images.get(i[13] as usize).is_some_and(|f| !f.is_empty()))
        .copied()
        .collect();
    (images, items)
}

/// A recording: the tree, or what is drawn over it.
#[derive(Default)]
struct Layer {
    images: Vec<Arc<[PathBuf]>>,
    items: Vec<Item>,
    batches: Vec<Batch>,
    /// Made for the items at the next frame.
    buffer: Option<wgpu::Buffer>,
}

impl Layer {
    fn set(&mut self, value: Option<&JsonValue>) {
        let (images, items) = value.map(scene_of).unwrap_or_default();
        let (items, batches) = batches(&items);
        *self = Layer { images, items, batches, buffer: None };
    }
}

/// A copy of an image in the GPU's memory.
struct Copy {
    group: wgpu::BindGroup,
    /// How many times it is halved.
    times: usize,
    bytes: u64,
}

/// An image: the smallest of its copies, and a finer one while there is reason for it.
#[derive(Default)]
struct Sheet {
    small: Option<Copy>,
    fine: Option<Copy>,
    /// The copies asked for and not come yet.
    asked: Vec<usize>,
    /// Those that could not be read: not asked again.
    failed: Vec<usize>,
    /// The last frame that showed it.
    seen: u64,
}

struct Wanted {
    files: Arc<[PathBuf]>,
    times: usize,
    levels: u32,
}

type Read = (Arc<[PathBuf]>, usize, Option<Copy>);

/// What the threads reading images make copies with.
#[derive(Clone)]
struct Maker {
    device: wgpu::Device,
    queue: wgpu::Queue,
    layout: wgpu::BindGroupLayout,
    sampler: wgpu::Sampler,
}

impl Maker {
    fn group(&self, texture: &wgpu::Texture, full: [f32; 2], texel: f32) -> wgpu::BindGroup {
        let sheet = self.device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("tree sheet"),
            size: 16,
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        self.queue.write_buffer(&sheet, 0, &bytes_of(&[full[0], full[1], texel, 0.0]));
        let view = texture.create_view(&wgpu::TextureViewDescriptor::default());
        self.device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("tree sheet"),
            layout: &self.layout,
            entries: &[
                wgpu::BindGroupEntry { binding: 0, resource: sheet.as_entire_binding() },
                wgpu::BindGroupEntry { binding: 1, resource: wgpu::BindingResource::TextureView(&view) },
                wgpu::BindGroupEntry { binding: 2, resource: wgpu::BindingResource::Sampler(&self.sampler) },
            ],
        })
    }

    /// The copy of `files` halved `times`, with levels down to the image halved `levels` times.
    fn read(&self, files: &[PathBuf], times: usize, levels: u32) -> Option<Copy> {
        let img = crate::images::decode(files.get(times)?)?;
        let (w, h) = img.dimensions();
        let most = self.device.limits().max_texture_dimension_2d;
        if w == 0 || h == 0 || w > most || h > most {
            return None;
        }
        let count = (levels.saturating_sub(times as u32) + 1).min(32 - w.max(h).leading_zeros());
        let texture = self.device.create_texture(&wgpu::TextureDescriptor {
            label: Some("tree art"),
            size: wgpu::Extent3d { width: w, height: h, depth_or_array_layers: 1 },
            mip_level_count: count,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: wgpu::TextureFormat::Rgba8Unorm,
            usage: wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST,
            view_formats: &[],
        });
        let mut data = img.into_raw();
        for p in data.as_chunks_mut::<4>().0 {
            let a = u32::from(p[3]);
            for c in &mut p[..3] {
                *c = ((u32::from(*c) * a + 127) / 255) as u8;
            }
        }
        let (mut lw, mut lh, mut bytes) = (w, h, 0);
        for level in 0..count {
            if level > 0 {
                (data, lw, lh) = halved(&data, lw, lh);
            }
            bytes += data.len() as u64;
            self.write(&texture, level, &data, lw, lh);
        }
        let texel = (1u32 << times) as f32;
        let group = self.group(&texture, [w as f32 * texel, h as f32 * texel], texel);
        Some(Copy { group, times, bytes })
    }

    fn write(&self, texture: &wgpu::Texture, level: u32, data: &[u8], w: u32, h: u32) {
        let row = w as usize * 4;
        let rows = (BAND / row).max(1);
        for (i, band) in data.chunks(rows * row).enumerate() {
            self.queue.write_texture(
                wgpu::TexelCopyTextureInfo {
                    texture,
                    mip_level: level,
                    origin: wgpu::Origin3d { x: 0, y: (i * rows) as u32, z: 0 },
                    aspect: wgpu::TextureAspect::All,
                },
                band,
                wgpu::TexelCopyBufferLayout { offset: 0, bytes_per_row: Some(w * 4), rows_per_image: None },
                wgpu::Extent3d { width: w, height: (band.len() / row) as u32, depth_or_array_layers: 1 },
            );
            if data.len() > BAND {
                // on its way now, rather than with the next frame
                self.queue.submit([]);
                std::thread::sleep(Duration::from_millis(1));
            }
            debug_assert!(i * rows < h as usize);
        }
    }
}

/// `data`, `w` × `h` pixels multiplied by their alpha, at half its size as a texture's next level is (rounded down).
fn halved(data: &[u8], w: u32, h: u32) -> (Vec<u8>, u32, u32) {
    let (nw, nh) = ((w / 2).max(1), (h / 2).max(1));
    let mut out = Vec::with_capacity((nw * nh * 4) as usize);
    let at = |x: u32, y: u32| ((y.min(h - 1) * w + x.min(w - 1)) * 4) as usize;
    for y in 0..nh {
        for x in 0..nw {
            let four = [at(x * 2, y * 2), at(x * 2 + 1, y * 2), at(x * 2, y * 2 + 1), at(x * 2 + 1, y * 2 + 1)];
            for c in 0..4 {
                out.push(((four.iter().map(|&p| u32::from(data[p + c])).sum::<u32>() + 2) / 4) as u8);
            }
        }
    }
    (out, nw, nh)
}

fn bytes_of(numbers: &[f32]) -> Vec<u8> {
    numbers.iter().flat_map(|n| n.to_le_bytes()).collect()
}

/// What is made with the device.
struct Gpu {
    shader: wgpu::ShaderModule,
    layout: wgpu::PipelineLayout,
    pipeline: Option<(wgpu::TextureFormat, wgpu::RenderPipeline)>,
    /// A layer's: the view, with how bright and how opaque the layer is.
    views: [(wgpu::Buffer, wgpu::BindGroup); LAYERS],
    /// A white pixel: what shapes are drawn with bound.
    blank: wgpu::BindGroup,
    ask: mpsc::Sender<Wanted>,
    come: Arc<Mutex<Vec<Read>>>,
}

/// The recordings, each over the one before: the tree, what the page notes on it (matches, a compared tree), what follows
/// the pointer, and what flares up once and fades.
const LAYERS: usize = 4;
const SCENE: usize = 0;
const FLARE: usize = 3;

/// The renderer of the `pobt/tree` GPU view. Props: `scene`, `notes`, `marks` and `flare` (recordings), `x`, `y` (the
/// tree's origin, in points), `scale` (points a tree unit), `dim` (how much darker the scene is, 0 to 1) and `glow` (how
/// much of the flare shows, 0 to 1): the numbers animate with nothing recorded again. `sum` is of `x`, `y` and `scale`
/// ([`sum_of`]): each comes by itself, and a frame drawn between two of them would have the tree at its new place in its
/// old size, so the view changes only once they agree. Emits `ready` with its first frame.
#[derive(Default)]
pub struct Tree {
    layers: [Layer; LAYERS],
    pan: [f32; 2],
    scale: f32,
    /// `x`, `y`, `scale` and `sum` as they came last.
    told: [f64; 4],
    dim: f32,
    glow: f32,
    gpu: Option<Gpu>,
    sheets: HashMap<Arc<[PathBuf]>, Sheet>,
    frame: u64,
}

/// What tells one view from another (TreeView.tsx `sum`): a step of the zoom moves it by far more than [`agree`] allows.
fn sum_of(x: f64, y: f64, scale: f64) -> f64 {
    x + y * 3.0 + scale * 1e6
}

/// Whether `sum` is of this `x`, `y` and `scale`, but for the rounding of single floats on the way.
fn agree([x, y, scale, sum]: [f64; 4]) -> bool {
    (sum_of(x, y, scale) - sum).abs() <= 0.01 + (x.abs() + y.abs() * 3.0 + scale.abs() * 1e6) * 1e-6
}

impl Tree {
    /// Takes one of the view's numbers, and the view with it once they are all of the same one.
    fn tell(&mut self, which: usize, value: f64) {
        self.told[which] = value;
        if agree(self.told) {
            self.pan = [self.told[0] as f32, self.told[1] as f32];
            self.scale = self.told[2] as f32;
        }
    }

    /// Keeps the copies that came.
    fn take_come(&mut self) {
        let Some(gpu) = &self.gpu else { return };
        for (files, times, copy) in std::mem::take(&mut *gpu.come.lock().unwrap()) {
            let Some(sheet) = self.sheets.get_mut(&files) else { continue };
            sheet.asked.retain(|t| *t != times);
            match copy {
                None => {
                    log::warn!("tree art: {:?} cannot be read", files.get(times));
                    sheet.failed.push(times);
                }
                Some(copy) if times + 1 == files.len() => sheet.small = Some(copy),
                Some(copy) => {
                    if sheet.fine.as_ref().is_none_or(|f| f.times > copy.times) {
                        sheet.fine = Some(copy);
                    }
                }
            }
        }
    }

    /// Asks for the copies the view (`area` of the tree, `px` pixels a unit) needs and has not got.
    fn choose(&mut self, area: &Box2, px: f32) {
        let Some(gpu) = &self.gpu else { return };
        // of each image: the most tree units one of its pixels covers in the view, and the least height of its parts
        // and how many are drawn of it
        let mut uses: HashMap<Arc<[PathBuf]>, (f32, f32, usize)> = HashMap::new();
        for layer in &self.layers {
            let mut of: Vec<(f32, f32, usize)> = vec![(0.0, f32::INFINITY, 0); layer.images.len()];
            for i in layer.items.iter().filter(|i| i[12] == 0.0) {
                let (unit, least, count) = &mut of[i[13] as usize];
                *count += 1;
                let (w, h) = ((i[10] - i[8]).abs().max(1.0), (i[11] - i[9]).abs().max(1.0));
                *least = least.min(h);
                if i[14] == 1.0 || meets(&bounds(i, 0.0), area) {
                    *unit = unit.max((i[2].hypot(i[3]) / w).max(i[4].hypot(i[5]) / h));
                }
            }
            for (files, (unit, least, count)) in layer.images.iter().zip(of) {
                let u = uses.entry(files.clone()).or_insert((0.0, f32::INFINITY, 0));
                *u = (u.0.max(unit), u.1.min(least), u.2 + count);
            }
        }
        let frame = self.frame;
        self.sheets.retain(|files, s| uses.contains_key(files) || frame - s.seen < KEPT);
        let fine: u64 = self.sheets.values().filter_map(|s| s.fine.as_ref()).map(|c| c.bytes).sum();
        // the whole image to read ahead of a zoom: how many are drawn of it
        let mut ahead: Option<(usize, Arc<[PathBuf]>, u32)> = None;
        let mut waiting = false;
        for (files, (unit, least, count)) in uses {
            let sheet = self.sheets.entry(files.clone()).or_insert_with(|| Sheet { seen: frame, ..Default::default() });
            let smallest = files.len() - 1;
            // no level so small that its parts run into each other
            let levels = if least.is_finite() { (least.log2() - 1.0).clamp(0.0, MAX_LEVELS as f32) as u32 } else { 0 };
            let ask = |sheet: &mut Sheet, times: usize| {
                if !sheet.asked.contains(&times) && !sheet.failed.contains(&times) {
                    sheet.asked.push(times);
                    let _ = gpu.ask.send(Wanted { files: files.clone(), times, levels: levels.max(smallest as u32) });
                }
            };
            if sheet.small.is_none() {
                ask(sheet, smallest);
            }
            if unit <= 0.0 {
                continue;
            }
            sheet.seen = self.frame;
            let times = ((1.0 / (unit * px)).log2().floor().max(0.0) as usize).min(smallest);
            let has = sheet.fine.as_ref().map_or(smallest, |f| f.times);
            if times < has {
                ask(sheet, times);
            }
            waiting |= !sheet.asked.is_empty();
            // each halving is a quarter of the bytes
            let whole = sheet.fine.as_ref().or(sheet.small.as_ref()).map_or(u64::MAX, |c| c.bytes << (2 * c.times));
            if has > 0
                && !sheet.failed.contains(&0)
                && fine.saturating_add(whole) <= BUDGET
                && ahead.as_ref().is_none_or(|(most, ..)| count > *most)
            {
                ahead = Some((count, files, levels.max(smallest as u32)));
            }
        }
        // One at a time, once the view has what it needs: the frame drawn when it comes asks for the next.
        if let Some((_, files, levels)) = ahead.filter(|_| !waiting)
            && let Some(sheet) = self.sheets.get_mut(&files)
        {
            sheet.asked.push(0);
            let _ = gpu.ask.send(Wanted { files, times: 0, levels });
        }
    }

    /// Lets the finer copies the view left longest go, while they are too much.
    fn forget(&mut self) {
        let mut total: u64 = self.sheets.values().filter_map(|s| s.fine.as_ref()).map(|c| c.bytes).sum();
        if total <= BUDGET {
            return;
        }
        let mut left: Vec<&mut Sheet> =
            self.sheets.values_mut().filter(|s| s.fine.is_some() && s.seen < self.frame).collect();
        left.sort_by_key(|s| s.seen);
        for s in left {
            if total <= BUDGET {
                break;
            }
            total -= s.fine.take().map_or(0, |c| c.bytes);
        }
    }
}

impl GpuRenderer for Tree {
    fn prepare(&mut self, cx: &GpuContext<'_>) {
        let device = cx.device();
        let uniform = |binding, visibility| wgpu::BindGroupLayoutEntry {
            binding,
            visibility,
            ty: wgpu::BindingType::Buffer {
                ty: wgpu::BufferBindingType::Uniform,
                has_dynamic_offset: false,
                min_binding_size: None,
            },
            count: None,
        };
        let view_layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("tree view"),
            entries: &[uniform(0, wgpu::ShaderStages::VERTEX_FRAGMENT)],
        });
        let sheet_layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("tree sheet"),
            entries: &[
                uniform(0, wgpu::ShaderStages::FRAGMENT),
                wgpu::BindGroupLayoutEntry {
                    binding: 1,
                    visibility: wgpu::ShaderStages::FRAGMENT,
                    ty: wgpu::BindingType::Texture {
                        sample_type: wgpu::TextureSampleType::Float { filterable: true },
                        view_dimension: wgpu::TextureViewDimension::D2,
                        multisampled: false,
                    },
                    count: None,
                },
                wgpu::BindGroupLayoutEntry {
                    binding: 2,
                    visibility: wgpu::ShaderStages::FRAGMENT,
                    ty: wgpu::BindingType::Sampler(wgpu::SamplerBindingType::Filtering),
                    count: None,
                },
            ],
        });
        let views = std::array::from_fn(|_| {
            let view = device.create_buffer(&wgpu::BufferDescriptor {
                label: Some("tree view"),
                size: 32,
                usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
                mapped_at_creation: false,
            });
            let group = device.create_bind_group(&wgpu::BindGroupDescriptor {
                label: Some("tree view"),
                layout: &view_layout,
                entries: &[wgpu::BindGroupEntry { binding: 0, resource: view.as_entire_binding() }],
            });
            (view, group)
        });
        let layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("tree"),
            bind_group_layouts: &[Some(&view_layout), Some(&sheet_layout)],
            immediate_size: 0,
        });
        let maker = Maker {
            device: device.clone(),
            queue: cx.queue().clone(),
            layout: sheet_layout,
            sampler: device.create_sampler(&wgpu::SamplerDescriptor {
                label: Some("tree art"),
                mag_filter: wgpu::FilterMode::Linear,
                min_filter: wgpu::FilterMode::Linear,
                mipmap_filter: wgpu::MipmapFilterMode::Linear,
                ..Default::default()
            }),
        };
        let white = device.create_texture(&wgpu::TextureDescriptor {
            label: Some("tree blank"),
            size: wgpu::Extent3d { width: 1, height: 1, depth_or_array_layers: 1 },
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: wgpu::TextureFormat::Rgba8Unorm,
            usage: wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST,
            view_formats: &[],
        });
        maker.write(&white, 0, &[255; 4], 1, 1);
        let blank = maker.group(&white, [1.0, 1.0], 1.0);

        let (ask, wanted) = mpsc::channel::<Wanted>();
        let wanted = Arc::new(Mutex::new(wanted));
        let come: Arc<Mutex<Vec<Read>>> = Arc::default();
        // They end with the renderer, which drops `ask`.
        for _ in 0..READERS {
            let (maker, wanted, come, waker) = (maker.clone(), wanted.clone(), come.clone(), cx.waker());
            std::thread::spawn(move || {
                loop {
                    let next = wanted.lock().unwrap().recv();
                    let Ok(Wanted { files, times, levels }) = next else { return };
                    let copy = maker.read(&files, times, levels);
                    come.lock().unwrap().push((files, times, copy));
                    waker.wake();
                }
            });
        }
        // What an earlier device made is not this one's.
        self.sheets.clear();
        for l in &mut self.layers {
            l.buffer = None;
        }
        self.gpu = Some(Gpu {
            shader: device.create_shader_module(wgpu::ShaderModuleDescriptor {
                label: Some("tree"),
                source: wgpu::ShaderSource::Wgsl(include_str!("tree_gpu.wgsl").into()),
            }),
            layout,
            pipeline: None,
            views,
            blank,
            ask,
            come,
        });
    }

    fn set_prop(&mut self, name: &str, value: Option<&JsonValue>) {
        let number = || value.and_then(JsonValue::as_f64).unwrap_or_default();
        match name {
            "scene" => self.layers[0].set(value),
            "notes" => self.layers[1].set(value),
            "marks" => self.layers[2].set(value),
            "flare" => self.layers[FLARE].set(value),
            "x" | "y" | "scale" | "sum" | "dim" | "glow" => self.set_animated_number(name, number()),
            _ => {}
        }
    }

    fn set_animated_number(&mut self, name: &str, value: f64) {
        match name {
            "x" => self.tell(0, value),
            "y" => self.tell(1, value),
            "scale" => self.tell(2, value),
            "sum" => self.tell(3, value),
            "dim" => self.dim = value.clamp(0.0, 1.0) as f32,
            "glow" => self.glow = value.clamp(0.0, 1.0) as f32,
            _ => {}
        }
    }

    fn render(&mut self, frame: &mut GpuFrame<'_>) {
        self.frame += 1;
        if self.frame == 1 {
            frame.emit("ready", JsonValue::Null);
        }
        self.take_come();
        let ratio = frame.scale();
        let px = self.scale * ratio;
        let (w, h) = (frame.width() as f32, frame.height() as f32);
        let pan = self.pan.map(|p| p * ratio);
        let placed = px.is_finite() && px > 0.0 && pan.iter().all(|p| p.is_finite());
        let area = [-pan[0] / px, -pan[1] / px, (w - pan[0]) / px, (h - pan[1]) / px];
        if placed {
            self.choose(&area, px);
            self.forget();
        }
        let (device, queue, format) = (frame.device().clone(), frame.queue().clone(), frame.format());
        let Some(gpu) = &mut self.gpu else { return };
        if gpu.pipeline.as_ref().is_none_or(|(f, _)| *f != format) {
            gpu.pipeline = Some((format, pipeline(&device, &gpu.shader, &gpu.layout, format)));
        }
        let Some((_, pipeline)) = &gpu.pipeline else { return };
        for (i, (view, _)) in gpu.views.iter().enumerate() {
            let light = if i == SCENE { 1.0 - self.dim } else { 1.0 };
            let alpha = if i == FLARE { self.glow } else { 1.0 };
            queue.write_buffer(view, 0, &bytes_of(&[pan[0], pan[1], px, ratio, w, h, light, alpha]));
        }
        for layer in &mut self.layers {
            if layer.buffer.is_none() && !layer.items.is_empty() {
                let buffer = device.create_buffer(&wgpu::BufferDescriptor {
                    label: Some("tree items"),
                    size: layer.items.len() as u64 * ITEM_BYTES,
                    usage: wgpu::BufferUsages::VERTEX | wgpu::BufferUsages::COPY_DST,
                    mapped_at_creation: false,
                });
                queue.write_buffer(&buffer, 0, &bytes_of(layer.items.as_flattened()));
                layer.buffer = Some(buffer);
            }
        }
        let target = frame.target().clone();
        let mut pass = frame.encoder().begin_render_pass(&wgpu::RenderPassDescriptor {
            label: Some("tree"),
            color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                view: &target,
                depth_slice: None,
                resolve_target: None,
                ops: wgpu::Operations {
                    load: wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT),
                    store: wgpu::StoreOp::Store,
                },
            })],
            ..Default::default()
        });
        if !placed {
            return;
        }
        pass.set_pipeline(pipeline);
        for (i, (layer, (_, view))) in self.layers.iter().zip(&gpu.views).enumerate() {
            if i == FLARE && self.glow <= 0.0 {
                continue;
            }
            let Some(buffer) = &layer.buffer else { continue };
            pass.set_bind_group(0, view, &[]);
            pass.set_vertex_buffer(0, buffer.slice(..));
            for b in &layer.batches {
                let group = match b.image {
                    None => &gpu.blank,
                    Some(i) => {
                        let copy = layer.images.get(i).and_then(|f| self.sheets.get(f)).and_then(|s| s.fine.as_ref().or(s.small.as_ref()));
                        // not read yet: its reader wakes the view once it is
                        let Some(copy) = copy else { continue };
                        &copy.group
                    }
                };
                pass.set_bind_group(1, group, &[]);
                pass.draw(0..4, b.from..b.to);
            }
        }
    }
}

fn pipeline(
    device: &wgpu::Device,
    shader: &wgpu::ShaderModule,
    layout: &wgpu::PipelineLayout,
    format: wgpu::TextureFormat,
) -> wgpu::RenderPipeline {
    let attributes = wgpu::vertex_attr_array![0 => Float32x4, 1 => Float32x4, 2 => Float32x4, 3 => Float32x4];
    device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
        label: Some("tree"),
        layout: Some(layout),
        vertex: wgpu::VertexState {
            module: shader,
            entry_point: Some("vertex"),
            compilation_options: Default::default(),
            buffers: &[Some(wgpu::VertexBufferLayout {
                array_stride: ITEM_BYTES,
                step_mode: wgpu::VertexStepMode::Instance,
                attributes: &attributes,
            })],
        },
        primitive: wgpu::PrimitiveState { topology: wgpu::PrimitiveTopology::TriangleStrip, ..Default::default() },
        depth_stencil: None,
        multisample: Default::default(),
        fragment: Some(wgpu::FragmentState {
            module: shader,
            entry_point: Some("fragment"),
            compilation_options: Default::default(),
            targets: &[Some(wgpu::ColorTargetState {
                format,
                blend: Some(wgpu::BlendState::PREMULTIPLIED_ALPHA_BLENDING),
                write_mask: wgpu::ColorWrites::ALL,
            })],
        }),
        multiview_mask: None,
        cache: None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn image(at: f32, image: f32) -> Item {
        [at, 0.0, 10.0, 0.0, 0.0, 10.0, 1.0, 1.0, 0.0, 0.0, 8.0, 8.0, 0.0, image, 0.0, 0.0]
    }

    /// Items apart go in one batch an image; one over another stays over it.
    #[test]
    fn batches_keep_what_is_over_what() {
        let apart = [image(0.0, 0.0), image(0.0, 1.0), image(2000.0, 0.0), image(2000.0, 1.0)];
        let (items, made) = batches(&apart);
        assert_eq!(items.len(), 4);
        assert_eq!(made.len(), 2);
        let over = [image(0.0, 0.0), image(0.0, 1.0), image(0.0, 0.0)];
        assert_eq!(batches(&over).1.iter().map(|b| b.image).collect::<Vec<_>>(), [Some(0), Some(1), Some(0)]);
    }

    #[test]
    fn a_scene_leaves_out_what_cannot_be_drawn() {
        let mut numbers: Vec<f32> = image(0.0, 0.0).to_vec();
        numbers.extend(image(0.0, 7.0));
        let (images, items) = scene_of(&serde_json::json!({ "images": [["a.png", "a-s1.png"]], "items": numbers }));
        assert_eq!((images.len(), items.len()), (1, 1));
    }

    #[test]
    fn a_level_is_the_average_of_four_pixels() {
        let (out, w, h) = halved(&[0, 0, 0, 0, 4, 4, 4, 4, 8, 8, 8, 8, 4, 4, 4, 4], 2, 2);
        assert_eq!((out, w, h), (vec![4; 4], 1, 1));
    }
}
