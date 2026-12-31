// The skills window's pieces on their own: the round metal setting a gem sits in, and the stone a skill's name stands on.
// From the player's client; drawn without one.
import { type JSX, Image, signal, View } from "nsh";
import { windowArt } from "./art";
import type { GemTone } from "./SkillSlab";

const RING: Record<GemTone, string> = { red: "Red", green: "Green", blue: "Blue", white: "White" };
const EDGE: Record<GemTone, string> = { red: "#a83a2c", green: "#4c8a3a", blue: "#3f66ad", white: "#8d8778" };

/** The skill's own setting in its art, 108 pixels square: its gold ring's middle (not the picture's, which is empty at
 * the right and below) and how far the ring and its hole reach from there. */
const RING_ART = { side: 108, middle: 49.2, ring: 40.4, hole: 36.6 };
/** The ring's width, of the setting's; the rest is air. */
const SPAN = 0.92;
/** The hole's width, of the setting's. */
export const HOLE = (SPAN * RING_ART.hole) / RING_ART.ring;

/** The gold ring alone, cut from its plate and in the middle of its parent. */
function ActiveRing(props: { size: number; src: string }) {
  const across = () => props.size * SPAN;
  const k = () => across() / 2 / RING_ART.ring;
  const edge = () => (props.size - across()) / 2;
  const at = () => across() / 2 - RING_ART.middle * k();
  return (
    <View class="absolute overflow-hidden" style={{ left: edge(), top: edge(), width: across(), height: across(), borderRadius: across() / 2 }}>
      <Image src={props.src} style={{ position: "absolute", left: at(), top: at(), width: RING_ART.side * k(), height: RING_ART.side * k() }} />
    </View>
  );
}

/** A setting `size` across with what is in it; `active`: a skill's own, wider. */
export function GemSetting(props: { size: number; tone?: GemTone; active?: boolean; off?: boolean; children?: JSX.Element }) {
  const tone = () => props.tone ?? "white";
  return (
    <View class="shrink-0 items-center justify-center" style={{ width: props.size, height: props.size, opacity: props.off ? 0.45 : 1 }}>
      <If
        when={windowArt(props.active ? "SkillPanel/SkillPanelSocketActiveExpandWhite" : `SkillPanel/SkillPanelSocketSupport${RING[tone()]}`)}
        else={<View class="absolute" style={{ left: 2, top: 2, right: 2, bottom: 2, borderRadius: props.size / 2, borderWidth: 2, borderColor: EDGE[tone()], backgroundColor: "#08080a", boxShadow: "inset 0 2px 6px #000" }} />}
      >
        {(src) => (
          <If when={props.active} else={<Image src={src()} style={{ position: "absolute", width: props.size, height: props.size }} />}>
            <ActiveRing size={props.size} src={src()} />
          </If>
        )}
      </If>
      <If when={props.active} else={props.children}>
        {/* what is in it fills the ring's hole, and shows through it alone */}
        <View class="items-center justify-center overflow-hidden" style={{ width: props.size * HOLE, height: props.size * HOLE, borderRadius: props.size }}>
          {props.children}
        </View>
      </If>
    </View>
  );
}

/** The slab's stone filling its parent, dimmed so words read on it. */
export function SlabGround() {
  const box = signal({ w: 0, h: 0 });
  return (
    <View class="pointer-events-none absolute inset-0 overflow-hidden bg-card" onLayout={(e) => box.set({ w: e.bounds.size.width, h: e.bounds.size.height })}>
      <If when={box().w > 0 ? windowArt("SkillPanel/SkillPanelExpandGem") : undefined}>
        {(src) => {
          // the art's slab is its left 840 by the upper 78 of its 200; past its fitting and before its number's plate it is bare stone
          const k = () => Math.max(box().w / 400, box().h / 74);
          return <Image src={src()} style={{ position: "absolute", left: -160 * k(), top: -2 * k(), width: 848 * k(), height: 200 * k(), objectFit: "fill", opacity: 0.55 }} />;
        }}
      </If>
      <View class="absolute inset-0" style={{ backgroundImage: "linear-gradient(90deg, rgba(8,8,8,0.2), rgba(8,8,8,0.75))" }} />
    </View>
  );
}
