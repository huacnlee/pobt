// The passive tree's items (tree_gpu.rs `Item`), placed by the view: an image on a parallelogram, a line, an arc, a disc.

struct View {
    // the tree's origin, in pixels; pixels a tree unit; pixels a point
    pan: vec2f,
    scale: f32,
    ratio: f32,
    size: vec2f,
    // how bright and how opaque what is drawn with it is
    light: f32,
    alpha: f32,
}
// The image bound: the pixels of its full size, and how many of them a side one of the copy's largest level is.
struct Sheet {
    size: vec2f,
    texel: f32,
    pad: f32,
}
@group(0) @binding(0) var<uniform> view: View;
@group(1) @binding(0) var<uniform> sheet: Sheet;
@group(1) @binding(1) var art: texture_2d<f32>;
@group(1) @binding(2) var smooth_art: sampler;

struct Item {
    @location(0) a: vec4f,
    @location(1) b: vec4f,
    @location(2) c: vec4f,
    @location(3) d: vec4f,
}
struct Out {
    @builtin(position) at: vec4f,
    // an image: where of it (0..1), then its pixel; a shape: pixels from its start or centre
    @location(0) local: vec2f,
    @location(1) texel: vec2f,
    @location(2) @interpolate(flat) shape: vec4f,
    @location(3) @interpolate(flat) c: vec4f,
    @location(4) @interpolate(flat) d: vec4f,
}

fn clip(px: vec2f) -> vec4f {
    return vec4f(px.x / view.size.x * 2.0 - 1.0, 1.0 - px.y / view.size.y * 2.0, 0.0, 1.0);
}

@vertex
fn vertex(@builtin(vertex_index) i: u32, item: Item) -> Out {
    let corner = vec2f(f32(i & 1u), f32(i >> 1u));
    var out: Out;
    out.c = item.c;
    out.d = item.d;
    out.texel = vec2f(0.0);
    if item.d.x < 0.5 && item.d.z > 0.5 {
        // the ground: the whole view, however far it goes; `local` counts tiles from the one recorded
        let px = corner * view.size;
        out.at = clip(px);
        out.local = ((px - view.pan) / view.scale - item.a.xy) / vec2f(item.a.z, item.b.y);
        out.texel = mix(item.c.xy, item.c.zw, out.local);
        out.shape = item.b;
        return out;
    }
    if item.d.x < 0.5 {
        let tree = item.a.xy + item.a.zw * corner.x + item.b.xy * corner.y;
        out.at = clip(view.pan + tree * view.scale);
        out.local = corner;
        out.texel = mix(item.c.xy, item.c.zw, corner);
        out.shape = item.b;
        return out;
    }
    let half_width = 0.5 * (item.d.y * view.ratio + item.d.z * view.scale);
    let grow = half_width + 1.0;
    let from_px = view.pan + item.a.xy * view.scale;
    if item.d.x < 1.5 {
        let span = item.a.zw - item.a.xy;
        let len = length(span) * view.scale;
        var dir = vec2f(1.0, 0.0);
        if len > 0.0 {
            dir = normalize(span);
        }
        out.local = vec2f(mix(-grow, len + grow, corner.x), mix(-grow, grow, corner.y));
        out.at = clip(from_px + dir * out.local.x + vec2f(-dir.y, dir.x) * out.local.y);
        out.shape = vec4f(len, 0.0, item.b.z, half_width);
        return out;
    }
    let r = item.a.z * view.scale;
    out.local = (corner * 2.0 - 1.0) * (r + grow);
    out.at = clip(from_px + out.local);
    // the arc's middle and half its sweep are found from these in the fragment
    out.shape = vec4f(item.b.x + item.b.y * 0.5, abs(item.b.y) * 0.5, item.b.z, half_width);
    out.d.y = r;
    return out;
}

const PI = 3.14159265;

@fragment
fn fragment(in: Out) -> @location(0) vec4f {
    // derivatives first: they are taken where every pixel goes
    let step = fwidth(in.texel);
    let edge = vec2f(in.shape.w + in.local.x * (1.0 - in.shape.w) - in.local.y, in.shape.w + in.local.y * (1.0 - in.shape.w) - in.local.x);
    let edge_step = max(fwidth(edge), vec2f(1e-6));
    // a pixel of the screen never takes in what is beside the image's part of its sheet
    let margin = min(max(step, vec2f(sheet.texel)) * 0.5, (in.c.zw - in.c.xy) * 0.5);
    let at = clamp(in.texel, in.c.xy + margin, in.c.zw - margin) / sheet.size;
    let colour = textureSampleBias(art, smooth_art, at, -0.5);
    // how the image goes on over the ground's edges, where the place in the tile jumps back
    let along = dpdx(in.texel) / sheet.size * 0.7071;
    let down = dpdy(in.texel) / sheet.size * 0.7071;
    if in.d.x < 0.5 && in.d.z > 0.5 {
        let tile = clamp(mix(in.c.xy, in.c.zw, fract(in.local)), in.c.xy + margin, in.c.zw - margin) / sheet.size;
        let ground = textureSampleGrad(art, smooth_art, tile, along, down);
        return vec4f(ground.rgb * view.light, ground.a) * (in.shape.z * view.alpha);
    }
    if in.d.x < 0.5 {
        var cover = 1.0;
        if in.shape.w < 1.0 {
            let inside = clamp(edge / edge_step + 0.5, vec2f(0.0), vec2f(1.0));
            cover = inside.x * inside.y;
        }
        return vec4f(colour.rgb * view.light, colour.a) * (in.shape.z * cover * view.alpha);
    }
    let half_width = in.shape.w;
    var cover = 0.0;
    if in.d.x < 1.5 {
        let past = max(max(-in.local.x, in.local.x - in.shape.x), 0.0);
        cover = band(select(abs(in.local.y), length(vec2f(past, in.local.y)), in.d.w > 0.5), half_width);
        if in.d.w < 0.5 {
            cover *= clamp(0.5 - past, 0.0, 1.0);
        }
    } else if in.d.x < 2.5 {
        let r = in.d.y;
        let mid = in.shape.x;
        let sweep = in.shape.y;
        cover = band(abs(length(in.local) - r), half_width);
        if sweep < PI - 1e-3 {
            let turned = atan2(in.local.y, in.local.x) - mid;
            let off = abs(turned - 2.0 * PI * round(turned / (2.0 * PI)));
            let past = (off - sweep) * r;
            if past > 0.0 {
                if in.d.w > 0.5 {
                    let a = mid - sweep;
                    let b = mid + sweep;
                    let near = min(length(in.local - r * vec2f(cos(a), sin(a))), length(in.local - r * vec2f(cos(b), sin(b))));
                    cover = band(near, half_width);
                } else {
                    cover *= clamp(0.5 - past, 0.0, 1.0);
                }
            }
        }
    } else {
        cover = clamp(in.d.y - length(in.local) + 0.5, 0.0, 1.0);
    }
    let alpha = in.c.a * in.shape.z * cover * view.alpha;
    return vec4f(in.c.rgb * view.light * alpha, alpha);
}

// How much of a pixel `off` pixels from the middle of a line is in it; one thinner than a pixel is a fainter one.
fn band(off: f32, half_width: f32) -> f32 {
    let shown = max(half_width, 0.5);
    return clamp(shown - off + 0.5, 0.0, 1.0) * (half_width / shown);
}
