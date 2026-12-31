// The filters page's picture: what a loot filter is for, seen at a glance. A painting of the game's own (from the player's
// client) with a kill's drops on it, each under its label as a filter draws it, the best of them (a Mirror and a Divine side by side) under tall beams.
// The beams and their light are POBT's own shader, drawn once; the two pictures are the game's items.
import { Image, type JSX, Shader, Text, View } from "nsh";
import { effect, signal } from "nsh";
import { appGame } from "./app-settings";
import { GameArt, needArt } from "./editor/art";
import { language } from "./editor/i18n";
import { type Painting, paintingArt } from "./ui/game/art";
import { BODY, C } from "./ui/launcher";

/** The abyss's hall: its floor is dark, and its green sets off the beams' red. */
const GROUND: Painting = "AbyssalLoadingScreen";

/** A drop: where its beam meets the floor (parts of the picture), its beam, its label's colours. */
type Drop = { id: string; x: number; y: number; text: string; ground: string; edge: string; size: number; art?: number };
const DROPS: Drop[] = [
  { id: "Mirror of Kalandra", x: 0.56, y: 0.5, text: "#ff0000", ground: "#ffffff", edge: "#ff0000", size: 19, art: 58 },
  { id: "Divine Orb", x: 0.78, y: 0.56, text: "#ff0000", ground: "#ffffff", edge: "#ff0000", size: 19, art: 50 },
  { id: "Exalted Orb", x: 0.91, y: 0.8, text: "#000000", ground: "#f98f4f", edge: "#000000", size: 15 },
  { id: "Chaos Orb", x: 0.67, y: 0.83, text: "#000000", ground: "#d5a06b", edge: "#000000", size: 15 },
  { id: "Orb of Alchemy", x: 0.49, y: 0.82, text: "#d8a877", ground: "rgba(14,10,7,0.92)", edge: "#a87c50", size: 13 },
  { id: "Scroll of Wisdom", x: 0.79, y: 0.93, text: "#a49a80", ground: "rgba(14,12,9,0.85)", edge: "rgba(0,0,0,0)", size: 12 },
];
const NAMES: Record<string, Record<string, string>> = {
  "zh-rCN": { "Mirror of Kalandra": "卡兰德的魔镜", "Divine Orb": "神圣石", "Exalted Orb": "崇高石", "Chaos Orb": "混沌石", "Orb of Alchemy": "点金石", "Scroll of Wisdom": "知识卷轴" },
  "zh-rTW": { "Mirror of Kalandra": "卡蘭德的魔鏡", "Divine Orb": "神聖石", "Exalted Orb": "崇高石", "Chaos Orb": "混沌石", "Orb of Alchemy": "點金石", "Scroll of Wisdom": "知識卷軸" },
  "ko-KR": { "Mirror of Kalandra": "칼란드라의 거울", "Divine Orb": "신성한 오브", "Exalted Orb": "엑잘티드 오브", "Chaos Orb": "카오스 오브", "Orb of Alchemy": "연금술의 오브", "Scroll of Wisdom": "감정 주문서" },
};
const nameOf = (id: string) => NAMES[language() ?? "en"]?.[id] ?? id;

const LIGHT = /* wgsl */ `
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
fn cloud(p: vec2f) -> f32 {
  return noise(p) * 0.5 + noise(p * 2.1 + 7.3) * 0.27 + noise(p * 4.3 + 3.1) * 0.15 + noise(p * 8.7) * 0.08;
}

// A beam of light standing at \`at\`, \`w\` wide, up to \`top\`; and its pool on the floor.
fn beam(uv: vec2f, k: f32, at: vec2f, w: f32, top: f32) -> f32 {
  let x = (uv.x - at.x) * k / w;
  let up = smoothstep(top, mix(top, at.y, 0.7), uv.y) * (1.0 - smoothstep(at.y - 0.02, at.y + 0.03, uv.y));
  return (exp(-x * x * 5.0) * 0.55 + exp(-x * x * 26.0) * 0.6) * up;
}
fn pool(uv: vec2f, k: f32, at: vec2f, r: f32) -> f32 {
  let d = length((uv - at) * vec2f(k, 2.1)) / r;
  return exp(-d * d * 1.6);
}

fn shade(uv: vec2f) -> vec4f {
  let k = nsh.size.x / nsh.size.y;
  let mirror = vec2f(0.56, 0.5);
  let divine = vec2f(0.78, 0.56);
  let exalt = vec2f(0.91, 0.8);
  let chaos = vec2f(0.67, 0.83);

  // each drop's own light on the ground
  var c = vec3f(1.0, 0.16, 0.10) * (pool(uv, k, mirror, 0.26) + pool(uv, k, divine, 0.23)) * 0.42;
  c += vec3f(1.0, 0.5, 0.16) * (pool(uv, k, exalt, 0.24) + pool(uv, k, chaos, 0.2)) * 0.22;

  // the beams, dust drifting in them
  let dust = 0.8 + 0.4 * cloud(uv * vec2f(k * 9.0, 5.0));
  c += vec3f(1.0, 0.13, 0.10) * (beam(uv, k, mirror, 0.115, -0.25) + beam(uv, k, divine, 0.10, -0.15)) * dust;
  c += vec3f(1.0, 0.82, 0.74) * (beam(uv, k, mirror, 0.03, -0.1) + beam(uv, k, divine, 0.026, 0.0)) * 0.5;
  c += vec3f(1.0, 0.55, 0.2) * (beam(uv, k, exalt, 0.06, 0.32) * 0.6 + beam(uv, k, chaos, 0.05, 0.45) * 0.45) * dust;
  // sparks around the two
  let cell = floor(uv * vec2f(k, 1.0) * 46.0);
  let r = hash2(cell);
  let f = fract(uv * vec2f(k, 1.0) * 46.0) - 0.2 - r * 0.6;
  let near = pool(uv, k, mirror - vec2f(0.0, 0.14), 0.55) + pool(uv, k, divine - vec2f(0.0, 0.14), 0.5);
  c += vec3f(1.0, 0.55, 0.3) * step(0.93, r.x) * exp(-dot(f, f) * 160.0) * near * 1.2;

  c = c / (1.0 + c * 0.35);
  let a = clamp(max(c.r, max(c.g, c.b)), 0.0, 1.0);
  return vec4f(c / max(a, 0.001), a);
}
`;

/** The picture, `height` points high, as wide as its place; `children` (the page's title) at its dark side. */
export function LootScene(props: { height: number; children?: JSX.Element }) {
  const width = signal(0);
  effect(() => needArt(appGame()));
  // the labels keep their size but on a narrow page
  const k = () => Math.min(1.15, Math.max(0.7, width() / 1100));
  return (
    <View class="overflow-hidden" style={{ height: props.height }} onLayout={(e) => width.set(e.bounds.size.width)}>
      <If when={paintingArt(GROUND)}>
        {(src) => <Image src={src()} style={{ position: "absolute", top: 0, right: 0, bottom: 0, width: "78%", objectFit: "cover", objectPosition: "50% 72%", filter: "brightness(1.15)" }} />}
      </If>
      {/* it comes out of the page at the left, and sinks into it at the foot */}
      <View class="pointer-events-none absolute inset-0" style={{ backgroundImage: `linear-gradient(90deg, ${C.bg} 22%, rgba(8,8,8,0.55) 42%, rgba(8,8,8,0.08) 62%)` }} />
      <View class="pointer-events-none absolute inset-0" style={{ backgroundImage: `linear-gradient(180deg, rgba(8,8,8,0.45), rgba(8,8,8,0) 30%, rgba(8,8,8,0.1) 65%, ${C.bg})` }} />
      <Shader source={LIGHT} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, pointerEvents: "none" }} />
      <Each of={DROPS} key={(d: Drop) => d.id}>
        {(d) => (
          <View class="pointer-events-none absolute items-center" style={{ left: d().x * width() - 150, width: 300, top: d().y * props.height - (d().art ? d().art! * k() * 0.72 : 0) - 14 }}>
            <If when={d().art}>
              {(side) => <GameArt name={d().id} game={appGame()} size={Math.round(side() * k())} />}
            </If>
            <View style={{ backgroundColor: d().ground, borderWidth: 1, borderColor: d().edge, paddingHorizontal: 10 * k(), paddingVertical: 2 * k(), boxShadow: d().art ? "0 0 22px rgba(255,60,40,0.55)" : "0 2px 6px rgba(0,0,0,0.6)" }}>
              <Text style={{ fontFamily: BODY, fontSize: d().size * k(), fontWeight: "700", color: d().text }}>{nameOf(d().id)}</Text>
            </View>
          </View>
        )}
      </Each>
      <View class="absolute inset-y-0 left-0 justify-center gap-2 pl-6" style={{ width: "38%" }}>
        {props.children}
      </View>
    </View>
  );
}
