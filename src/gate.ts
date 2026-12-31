// What POBT's own screens stand on, a WGSL shader drawn once (and again when resized): near-black, the cut diamond of
// POBT's mark engraved faintly in it, one within another.
export const GATE = /* wgsl */ `
fn hash(p: vec2f) -> f32 {
  return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453);
}

// How much of a line \`w\` pixels wide at the distance \`d\` (in heights of the view) is in the pixel.
fn hairline(d: f32, w: f32, px: f32) -> f32 {
  return clamp(w * 0.5 + 0.5 - abs(d) / px, 0.0, 1.0);
}

fn shade(uv: vec2f) -> vec4f {
  let size = nsh.size;
  let px = 1.0 / size.y;
  let p = (uv - vec2f(0.5, 0.46)) * vec2f(size.x / size.y, 1.0);
  var c = vec3f(0.030, 0.030, 0.032);

  // a colder light above
  let l = (uv - vec2f(0.5, -0.1)) * vec2f(0.9, 1.6);
  c += vec3f(0.028, 0.031, 0.038) * pow(clamp(1.0 - length(l) / 0.8, 0.0, 1.0), 2.0);

  // the diamonds: a distance along their edges' normal
  let d = (abs(p.x) + abs(p.y)) * 0.70710678;
  var cut = 0.0;
  cut = max(cut, hairline(d - 0.30, 1.0, px) * 0.55);
  cut = max(cut, hairline(d - 0.312, 1.0, px) * 0.25);
  cut = max(cut, hairline(d - 0.52, 1.0, px) * 0.38);
  cut = max(cut, hairline(d - 0.78, 1.0, px) * 0.24);
  cut = max(cut, hairline(d - 1.10, 1.0, px) * 0.14);
  // the facets' edges, from the inner diamond outward
  let axis = max(hairline(p.x, 1.0, px), hairline(p.y, 1.0, px));
  cut = max(cut, axis * smoothstep(0.30, 0.42, d) * 0.22);
  c += vec3f(0.30, 0.30, 0.31) * cut * 0.16;

  // the corners fall into the dark; a grain keeps the slow gradients from banding
  c *= 1.0 - 0.45 * smoothstep(0.45, 1.15, length(p));
  c += (hash(uv * size) - 0.5) / 255.0;
  return vec4f(max(c, vec3f(0.0)), 1.0);
}
`;
