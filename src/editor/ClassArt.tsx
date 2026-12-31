// The illustration of the build's class or ascendancy, as Path of Building's own files have it (service/overview.lua
// `portrait`): the ground of the Overview's head. POBT ships none: where there is no picture, the card is plain.
import { effect, Image, resource, signal, View } from "nsh";
import { later } from "../ui/later";
import { build, pob, service } from "./session";

/** A picture: the file, its size, and the part of it that is the picture, in pixels. `kind`: PoE2's round painting, a
 * PoE1 ascendancy's emblem (its character at the foot), or a PoE1 class's tall picture. */
export type ClassPicture = { kind: "scene" | "emblem" | "figure"; uri: string; w: number; h: number; part: [number, number, number, number] };

/** Where the character's head and chest are in each kind, as parts of its height. */
const LOOK: Record<ClassPicture["kind"], { y: number }> = {
  scene: { y: 0.36 },
  emblem: { y: 0.47 },
  figure: { y: 0.31 },
};

/** Where `art` goes as the ground of a card of `width` by `height`: its character in the middle of the part `across` of
 * the card at the left. An emblem's medallion is drawn larger than the card, so that what shows is the painting in it. */
function placed(art: ClassPicture, width: number, height: number, across: number) {
  const [x, y, w, h] = art.part;
  const part = width * across;
  const k = art.kind === "emblem" ? Math.max(height * 1.45, Math.min(part, height * 1.7)) / w : Math.max(part / w, height / h) * 1.04;
  const [dw, dh] = [w * k, h * k];
  const top = art.kind === "emblem" ? height * 0.5 - dh * LOOK.emblem.y : Math.min(0, Math.max(height - dh, height / 2 - dh * LOOK[art.kind].y));
  return { box: { left: Math.min((part - dw) / 2, width * 0.24 - dw / 2 + (art.kind === "emblem" ? 0 : width)), top, width: dw, height: dh }, image: { left: -x * k, top: -y * k, width: art.w * k, height: art.h * k } };
}

/** The illustration of the build's ascendancy (its class's before it has one) as the ground of its card, sinking into
 * the card (`bg-card`) towards the right, where the words are; nothing where Path of Building has no picture of it.
 * `across`: how much of the card the picture is seen in. */
export function ClassGround(props: { width: number; height: number; across: number }) {
  const who = () => {
    const sum = build.sidebar()?.summary;
    return build.open() && sum ? `${service.game()}|${sum.className}|${sum.ascendClassName}` : false;
  };
  const picture = resource(who, () => pob<{ art?: ClassPicture }>("overview.portrait").then((r) => r.art ?? null, () => null));
  const failed = signal("");
  return (
    <If when={picture()?.uri !== failed() ? picture() : undefined}>
      {(art) => {
        const at = () => placed(art(), props.width, props.height, props.across);
        const round = () => art().kind === "emblem";
        return (
          <View class="pointer-events-none absolute inset-0 overflow-hidden" accessibilityElementsHidden>
            <View class="absolute overflow-hidden" style={{ ...at().box, borderRadius: round() ? at().box.width / 2 : 0 }}>
              <Image src={art().uri} style={{ position: "absolute", objectFit: "fill", ...at().image }} onError={() => failed.set(art().uri)} />
              {/* the medallion's rim is left in the dark */}
              <If when={round()}>
                <View class="absolute inset-0" style={{ backgroundImage: "radial-gradient(circle, rgba(13,13,14,0) 48%, rgba(13,13,14,1) 66%)" }} />
              </If>
            </View>
            <View class="absolute inset-y-0 right-0 bg-card" style={{ left: `${props.across * 100}%` }} />
            <View class="absolute inset-y-0 left-0 bg-linear-to-r from-transparent via-transparent to-card" style={{ width: `${props.across * 100 + 0.2}%` }} />
            <View class="absolute inset-x-0 bottom-0 h-1/4 bg-linear-to-t from-card to-transparent" />
          </View>
        );
      }}
    </If>
  );
}

/** `art` as the ground of a card of `width` by `height`, its character in the middle, sinking into the card's foot
 * (`bare`: the picture alone, for a small one with its words beside it). */
export function ClassCard(props: { art: ClassPicture; width: number; height: number; lit?: boolean; bare?: boolean; radius?: number }) {
  const at = () => {
    const [x, y, w, h] = props.art.part;
    const k = props.art.kind === "emblem" ? (Math.max(props.width, props.height) * 1.5) / w : Math.max(props.width / w, props.height / h) * 1.08;
    const free = props.height - h * k;
    const top = props.height * 0.42 - h * k * LOOK[props.art.kind].y;
    return { left: (props.width - w * k) / 2 - x * k, top: (props.art.kind === "emblem" ? top : Math.min(0, Math.max(free, top))) - y * k, width: props.art.w * k, height: props.art.h * k };
  };
  return (
    <View class="pointer-events-none absolute inset-0 overflow-hidden" style={{ borderRadius: props.radius }} accessibilityElementsHidden>
      <Image src={props.art.uri} style={{ position: "absolute", objectFit: "fill", ...at(), filter: props.lit ? "brightness(1.2)" : undefined }} />
      <View class="absolute inset-0" style={{ backgroundImage: props.bare ? undefined : "linear-gradient(180deg, rgba(8,8,8,0.1), rgba(8,8,8,0) 35%, rgba(8,8,8,0.82) 72%, rgba(8,8,8,0.96))" }} />
    </View>
  );
}

/** The pictures read, by game and English name; those of the rows made together are asked for at once. */
const pictures = signal<Record<string, ClassPicture>>({});
const asked = new Set<string>();
let wanted: string[] = [];

function want(game: string, name: string) {
  const key = `${game}|${name}`;
  if (asked.has(key)) return;
  asked.add(key);
  wanted.push(name);
  if (wanted.length > 1) return;
  later(() => {
    const names = wanted;
    wanted = [];
    // none at all: Path of Building was not ready, so a later row asks again
    const again = () => names.forEach((n) => asked.delete(`${game}|${n}`));
    void pob<{ art: Record<string, ClassPicture> }>("overview.classArt", { names }).then((r) => {
      const read = Object.entries(r.art);
      if (!read.length) return again();
      pictures.set({ ...pictures(), ...Object.fromEntries(read.map(([n, art]) => [`${game}|${n}`, art])) });
    }, again);
  });
}

/** The small round picture at the head of a list's row: the ascendancy (or class) `name`, in English; a diamond where there
 * is none. `lit`: the row is the one in use. */
export function ClassThumb(props: { name?: string; width: number; height: number; lit?: boolean; class?: string }) {
  effect(() => {
    const [game, name] = [service.game(), props.name];
    if (game && name) want(game, name);
  });
  const art = () => pictures()[`${service.game()}|${props.name}`];
  return (
    <View
      class={`relative shrink-0 items-center justify-center overflow-hidden rounded-full border bg-background ${props.lit ? "border-trim-hi" : "border-border"} ${props.class ?? ""}`}
      style={{ width: props.width, height: props.height }}
    >
      <If when={art()} else={<View class="size-1.5 bg-trim" style={{ transform: [{ rotate: "45deg" }] }} />}>
        {(a) => <ClassCard bare art={a()} width={props.width} height={props.height} radius={props.width / 2} />}
      </If>
    </View>
  );
}

/** A part of a picture `size` points wide and tall: a passive's icon, cut from its sheet. */
export function Piece(props: { art: Omit<ClassPicture, "kind">; size: number; class?: string }) {
  const k = () => props.size / props.art.part[2];
  return (
    <View class={`shrink-0 overflow-hidden ${props.class ?? ""}`} style={{ width: props.size, height: props.size }}>
      <Image
        src={props.art.uri}
        style={{ position: "absolute", objectFit: "fill", left: -props.art.part[0] * k(), top: -props.art.part[1] * k(), width: props.art.w * k(), height: props.art.h * k() }}
      />
    </View>
  );
}
