// A page's small picture: one of the game's paintings in a corner the page leaves empty, its edges lost in the page. It
// is behind the page's words and takes no press; where no client has the painting there is none.
import { Image, View } from "nsh";
import { type Painting, paintingArt } from "./art";

/** How much of the page covers the painting, from its edge inwards: a soft end, with no line where it starts. */
const FADE = [
  [1, 0],
  [0.92, 0.12],
  [0.7, 0.3],
  [0.36, 0.52],
  [0.1, 0.76],
  [0, 1],
] as const;

/** `name`: the painting ("Act4Trade"). `at`: the corner it is in. `page`: the page's colour there, as "r,g,b". `dim`:
 * how much of the page lies over all of it. */
export function Vignette(props: { name: Painting; at?: "top" | "bottom"; width: number | `${number}%`; height: number; page?: string; dim?: number; position?: string }) {
  const foot = () => props.at === "bottom";
  const fade = (angle: number, reach: number) =>
    `linear-gradient(${angle}deg, ${FADE.map(([a, at]) => `rgba(${props.page ?? "8,8,8"},${a}) ${Math.round(at * reach)}%`).join(", ")})`;
  return (
    <If when={paintingArt(props.name)}>
      {(src) => (
        <View
          class="pointer-events-none absolute right-0 overflow-hidden"
          style={{ width: props.width, height: props.height, top: foot() ? undefined : 0, bottom: foot() ? 0 : undefined }}
          accessibilityElementsHidden
        >
          <Image src={src()} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, objectFit: "cover", objectPosition: props.position ?? "50% 45%" }} />
          <View class="absolute inset-0" style={{ backgroundColor: `rgba(${props.page ?? "8,8,8"},${props.dim ?? 0.35})` }} />
          <View class="absolute inset-0" style={{ backgroundImage: fade(90, 70) }} />
          <View class="absolute inset-0" style={{ backgroundImage: fade(270, 22) }} />
          <View class="absolute inset-0" style={{ backgroundImage: fade(foot() ? 180 : 0, 75) }} />
          <View class="absolute inset-0" style={{ backgroundImage: fade(foot() ? 0 : 180, 22) }} />
        </View>
      )}
    </If>
  );
}
