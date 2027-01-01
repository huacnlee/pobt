// The home's ground: the game's paintings (loading screens of the player's client) one after another, each burning
// through into the next, with embers and mist moving over them in the painting's own light.
import { cleanup, effect, Image, type ImageAsset, reduceMotion, Shader, ShaderTransition, signal, untracked, View } from "nsh";
import { C, Gate } from "../launcher";
import { type Painting, paintingArt, paintingMissing } from "./art";
// the game's TownFire, the one painting POBT comes with: for where no client is found, as on macOS
import own from "../../../assets/ui/home.webp";

type Rgb = [number, number, number];
/** A painting, and the colours of what glows in it and of its mist. */
type Lit = { name: Painting; ember: Rgb; mist: Rgb };

/** Each of another colour than the one before it, so that the home changes with them; it opens on any of them. */
const PAINTINGS: Lit[] = [
  { name: "TownFire", ember: [1, 0.36, 0.2], mist: [0.4, 0.1, 0.08] }, // red
  { name: "AbyssalLoadingScreen", ember: [0.62, 1, 0.3], mist: [0.16, 0.3, 0.1] }, // the abyss's green
  { name: "AtlasLoadingScreen", ember: [1, 0.62, 0.22], mist: [0.42, 0.26, 0.14] }, // orange
  { name: "Incursion", ember: [0.8, 1, 0.5], mist: [0.26, 0.36, 0.26] }, // the jungle's green
  { name: "Hideout", ember: [1, 0.6, 0.24], mist: [0.2, 0.24, 0.34] }, // a fire in a blue night
];

/** How long a painting stays, and how long it burns, in ms. */
const STAY = 16_000;
const BURN = 1_600;

const NOISE = /* wgsl */ `
fn hash2(p: vec2f) -> vec2f {
  // whole numbers: the usual sine's rounding differs from one side of a cell to the other, which shows as squares
  var q = vec2u(vec2i(floor(p))) * 1664525u + 1013904223u;
  q.x += q.y * 1664525u;
  q.y += q.x * 1664525u;
  q = q ^ (q >> vec2u(16u));
  q.x += q.y * 1664525u;
  q.y += q.x * 1664525u;
  q = q ^ (q >> vec2u(16u));
  return vec2f(q) / 4294967296.0;
}
fn noise(p: vec2f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(i).x, hash2(i + vec2f(1.0, 0.0)).x, u.x), mix(hash2(i + vec2f(0.0, 1.0)).x, hash2(i + vec2f(1.0, 1.0)).x, u.x), u.y);
}
`;

const BURNING = NOISE + /* wgsl */ `
fn shade(uv: vec2f) -> vec4f {
  let k = nsh.size.x / nsh.size.y;
  let p = uv * vec2f(k, 1.0);
  let n = noise(p * 3.0) * 0.55 + noise(p * 9.0 + 4.0) * 0.3 + noise(p * 27.0) * 0.15;
  // the fire runs up from the foot of the painting
  let at = n * 0.6 + (1.0 - uv.y) * 0.4;
  let edge = nsh.progress * 1.25 - 0.12;
  let burnt = max(1.0 - smoothstep(edge - 0.012, edge + 0.012, at), smoothstep(0.86, 0.98, nsh.progress));
  let glow = exp(-abs(at - edge) * 38.0) * step(0.001, nsh.progress) * (1.0 - smoothstep(0.8, 0.95, nsh.progress));
  let c = mix(sample_from(uv), sample_to(uv), burnt);
  return vec4f(c.rgb + vec3f(1.0, 0.42, 0.12) * glow * c.a, c.a);
}
`;

const LIFE = NOISE + /* wgsl */ `
struct Uniforms { er: f32, eg: f32, eb: f32, mr: f32, mg: f32, mb: f32 }

// Embers of one depth: one in some of the cells of a grid that rises and sways.
fn embers(p: vec2f, t: f32, cells: f32, speed: f32, r: f32) -> f32 {
  var g = p * cells;
  g.y += t * speed;
  g.x += sin(g.y * 0.55 + t * 0.35) * 0.45 - t * speed * 0.22;
  let id = floor(g);
  let h = hash2(id);
  if (h.x < 0.72) { return 0.0; }
  let own = hash2(id + 17.0);
  let at = vec2f(0.25) + own * 0.5 + 0.12 * vec2f(sin(t * 1.3 + h.y * 40.0), cos(t + h.y * 20.0));
  let d = length((fract(g) - at) * vec2f(1.0, 0.72)) / r;
  let flicker = 0.55 + 0.45 * sin(t * (2.0 + h.y * 4.0) + h.y * 60.0);
  return (exp(-d * d * 3.0) + 0.16 * exp(-d * 0.9)) * flicker;
}

fn shade(uv: vec2f) -> vec4f {
  let k = nsh.size.x / nsh.size.y;
  let t = nsh.time;
  let p = uv * vec2f(k, 1.0);
  // mist along the foot, two layers sliding past each other
  let m = noise(p * vec2f(1.6, 3.2) + vec2f(t * 0.045, t * 0.01)) * 0.6 + noise(p * vec2f(3.4, 6.5) - vec2f(t * 0.07, 0.0)) * 0.4;
  let mist = smoothstep(0.38, 0.95, m) * smoothstep(0.25, 0.75, uv.y) * (1.0 - smoothstep(0.86, 1.0, uv.y)) * 0.5;
  // more embers low down, fewer over the words at the left
  let low = smoothstep(-0.05, 0.75, uv.y) * mix(0.5, 1.0, smoothstep(0.1, 0.6, uv.x));
  let e = (embers(p, t, 5.0, 0.34, 0.035) + embers(p + 3.7, t, 9.0, 0.5, 0.05) * 0.8 + embers(p + 8.1, t, 16.0, 0.62, 0.07) * 0.5) * low;
  // the painting's own light, breathing
  let breath = 0.035 * (0.6 + 0.4 * sin(t * 0.7)) * smoothstep(0.2, 0.9, uv.y);
  let ember = vec3f(uniforms.er, uniforms.eg, uniforms.eb);
  let hot = clamp(e, 0.0, 1.0);
  let a = 1.0 - (1.0 - mist) * (1.0 - hot) * (1.0 - breath);
  let c = (vec3f(uniforms.mr, uniforms.mg, uniforms.mb) * mist + mix(ember, vec3f(1.0, 0.93, 0.8), hot * hot * 0.7) * hot + ember * breath) / max(mist + hot + breath, 0.0001);
  return vec4f(c, clamp(a, 0.0, 1.0));
}
`;

/** A painting as the ground of a screen: `height` points of it from the top, sinking into the page, embers over it. */
export function Ground(props: { name: Painting; ember: Rgb; mist: Rgb; height: number; dim?: number }) {
  const file = () => paintingArt(props.name);
  return (
    <View class="pointer-events-none absolute inset-x-0 top-0 overflow-hidden" style={{ height: props.height, backgroundColor: C.bg }} accessibilityElementsHidden>
      <If when={file()}>
        {(src) => (
          <>
            <Image src={src()} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, objectFit: "cover", objectPosition: "50% 30%" }} />
            <If when={!reduceMotion()}>
              <Shader
                renderScale={0.5}
                source={LIFE}
                uniforms={{ er: props.ember[0], eg: props.ember[1], eb: props.ember[2], mr: props.mist[0], mg: props.mist[1], mb: props.mist[2] }}
                style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
              />
            </If>
          </>
        )}
      </If>
      <View class="absolute inset-0" style={{ backgroundImage: `linear-gradient(180deg, rgba(8,8,8,${props.dim ?? 0.35}), rgba(8,8,8,${props.dim ?? 0.35}) 45%, #080808)` }} />
    </View>
  );
}

/** The painting the home shows: any of them as POBT starts, then one after another. */
const at = signal(Math.floor(Math.random() * PAINTINGS.length));
const beside = (step: 1 | -1) => (at() + step + PAINTINGS.length) % PAINTINGS.length;
/** Burns through into the next painting (`-1`: the one before) now; it then stays as long as any. */
export const turnPainting = (step: 1 | -1 = 1) => at.set(beside(step));
/** Whether no client here has any of them: the one POBT comes with stays. Tracked. */
export const noPaintings = () => PAINTINGS.every((x) => paintingMissing(x.name));

type Scene = { of: Lit; file: string | ImageAsset };
const OWN: Scene = { of: PAINTINGS[0]!, file: own };

/** Fills its parent's width, `height` points high. */
export function LivingScene(props: { height: number }) {
  const wanted = () => PAINTINGS[at()]!;
  // what is shown changes once the next is decoded, so that nothing burns into black
  const shown = signal<Scene | null>(null);
  effect(() => {
    const of = wanted();
    const file = paintingArt(of.name);
    if (!file) {
      if (paintingMissing(of.name) && !noPaintings()) setTimeout(() => turnPainting(), 0);
      return;
    }
    let left = false;
    const show = () => !left && shown.set({ of, file });
    void Promise.resolve(Image.prefetch(file)).then(show, show);
    // those beside it are read ahead, so that they are there when they are asked for
    untracked(() => ([1, -1] as const).forEach((step) => paintingArt(PAINTINGS[beside(step)]!.name)));
    const next = setTimeout(() => turnPainting(), STAY);
    cleanup(() => {
      left = true;
      clearTimeout(next);
    });
  });
  const scene = () => shown() ?? (noPaintings() ? OWN : null);
  const light = () => (scene()?.of ?? PAINTINGS[0]!);
  const key = () => {
    const file = scene()?.file;
    return typeof file === "object" ? file.url : (file ?? "");
  };
  const width = signal(0);
  // no higher than half its width: a painting drawn larger than it is made is a blurred one
  const tall = () => (width() ? Math.min(props.height, Math.max(420, width() * 0.52)) : props.height);
  return (
    <View class="absolute inset-x-0 top-0 overflow-hidden" style={{ height: tall(), backgroundColor: C.bg }} onLayout={(e) => width.set(e.bounds.size.width)}>
      <If when={!scene()}>
        <Gate />
      </If>
      <ShaderTransition source={BURNING} value={key()} duration={BURN} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}>
        <If when={scene()?.file}>
          {(file) => <Image testID={file() === own ? "home-painting-own" : "home-painting"} src={file()} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, objectFit: "cover" }} />}
        </If>
      </ShaderTransition>
      <If when={scene() && !reduceMotion()}>
        <Shader
          renderScale={0.5}
          source={LIFE}
          uniforms={{ er: light().ember[0], eg: light().ember[1], eb: light().ember[2], mr: light().mist[0], mg: light().mist[1], mb: light().mist[2] }}
          style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, pointerEvents: "none" }}
        />
      </If>
      {/* the bar above and the words at the left are read on it, and it sinks into the page */}
      <View class="pointer-events-none absolute inset-0" style={{ backgroundImage: "linear-gradient(180deg, rgba(8,8,8,0.62), rgba(8,8,8,0) 20%, rgba(8,8,8,0) 48%, rgba(8,8,8,0.66) 80%, #080808)" }} />
      <View class="pointer-events-none absolute inset-0" style={{ backgroundImage: "linear-gradient(90deg, rgba(8,8,8,0.62), rgba(8,8,8,0.12) 45%, rgba(8,8,8,0) 60%)" }} />
      <View class="pointer-events-none absolute right-0 bottom-0" style={{ width: "55%", height: "75%", backgroundImage: "radial-gradient(ellipse at 75% 75%, rgba(8,8,8,0.72), rgba(8,8,8,0.45) 40%, rgba(8,8,8,0) 72%)" }} />
    </View>
  );
}
