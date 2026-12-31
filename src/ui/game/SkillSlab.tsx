// A skill and what supports it: a slab of stone with its name over a carved band of round settings, the skill's own and
// five supports' (more go in further bands). The art is the skills window's of the player's client, its places in the
// art's pixels; without a client the slab and its settings are drawn.
import { type JSX, Image, signal, Text, View } from "nsh";
import { BODY, C } from "../launcher";
import { windowArt } from "./art";

export type GemTone = "red" | "green" | "blue" | "white";
export type SlabSupport = { name: string; tone: GemTone; icon: (size: number) => JSX.Element; off?: boolean };

const W = 840;
const HEAD = 78;
const BAND = 112;
const XS = [243, 361, 479, 598, 716];
const RING: Record<GemTone, string> = { red: "Red", green: "Green", blue: "Blue", white: "White" };
const EDGE: Record<GemTone, string> = { red: "#a83a2c", green: "#4c8a3a", blue: "#3f66ad", white: "#a9a294" };

export function SkillSlab(props: {
  name: string;
  /** After the name, muted: the slot it is in, where it comes from. */
  note?: string;
  level?: string;
  /** What stands at the slab's right end: its damage, a switch. */
  end?: JSX.Element;
  icon: (size: number) => JSX.Element;
  supports: SlabSupport[];
  /** How many support settings it has at least. */
  sockets?: number;
  selected?: boolean;
  off?: boolean;
  onPress?: () => void;
  onSupport?: (index: number) => void;
  testID?: string;
}) {
  const width = signal(0);
  const over = signal(false);
  const k = () => Math.min(1.25, width() / W);
  const bands = () => Math.max(1, Math.ceil(Math.max(props.supports.length, props.sockets ?? 5) / 5));
  const settings = () => Array.from({ length: bands() * 5 }, (_, n) => n);
  const full = () => windowArt("SkillPanel/SkillPanelExpandGem");
  return (
    <View onLayout={(e) => width.set(e.bounds.size.width)} style={{ opacity: props.off ? 0.5 : 1 }}>
      <View
        role="button"
        accessibilityLabel={props.name}
        testID={props.testID}
        onPress={() => props.onPress?.()}
        onMouseEnter={() => over.set(true)}
        onMouseLeave={() => over.set(false)}
        class="cursor-pointer select-none"
        style={{ width: W * k(), height: (HEAD + BAND * bands()) * k(), filter: over() || props.selected ? "brightness(1.22)" : undefined }}
      >
        <If when={full()} else={<Drawn k={k()} bands={bands()} />}>
          {(src) => (
            <>
              <View class="absolute top-0 left-0 overflow-hidden" style={{ width: W * k(), height: (HEAD + BAND) * k() }}>
                <Image src={src()} style={{ position: "absolute", left: 0, top: 0, width: 848 * k(), height: 200 * k(), objectFit: "fill" }} />
              </View>
              <Each of={settings().slice(1, bands())}>
                {(n) => (
                  <If when={windowArt("SkillPanel/SkillPanelExpandSockets")}>
                    {(band) => <Image src={band()} style={{ position: "absolute", left: 0, top: (HEAD + BAND * n()) * k(), width: 848 * k(), height: 120 * k(), objectFit: "fill" }} />}
                  </If>
                )}
              </Each>
            </>
          )}
        </If>
        <If when={props.selected}>
          <View class="absolute" style={{ left: 0, top: 0, bottom: 0, width: 3, backgroundImage: `linear-gradient(180deg, #f0d9a0, #6b522c)` }} />
        </If>
        {/* the slab: the skill's picture, its name, the end */}
        <View class="absolute items-center justify-center" style={{ left: 76 * k(), top: 9 * k(), width: 60 * k(), height: 60 * k() }}>
          {props.icon(54 * k())}
        </View>
        <View class="absolute justify-center" style={{ left: 164 * k(), top: 0, height: HEAD * k(), width: 400 * k() }}>
          <Text style={{ fontFamily: BODY, fontSize: Math.max(13, 23 * k()), fontWeight: "700", color: "#e8dcc0", numberOfLines: 1 }}>{props.name}</Text>
          <If when={[props.level, props.note].filter(Boolean).join("  ·  ")}>
            {(line) => <Text style={{ fontFamily: BODY, fontSize: Math.max(11, 14 * k()), color: "#a8916b", numberOfLines: 1 }}>{line()}</Text>}
          </If>
        </View>
        <View class="absolute flex-row items-center justify-center" style={{ left: 580 * k(), top: 19 * k(), width: 180 * k(), height: 42 * k() }}>
          {props.end}
        </View>
        {/* the skill's own setting */}
        <Setting x={105} y={HEAD + 56} size={100} k={k()} ring="SkillPanelSocketActiveExpandWhite" edge="#b7a57c">
          {props.icon(66 * k())}
        </Setting>
        <Each of={settings()}>
          {(n) => {
            const support = () => props.supports[n()];
            return (
              <Setting
                x={XS[n() % 5]!}
                y={HEAD + 56 + Math.floor(n() / 5) * BAND}
                size={74}
                k={k()}
                ring={`SkillPanelSocketSupport${RING[support()?.tone ?? "white"]}`}
                edge={support() ? EDGE[support()!.tone] : "#57503f"}
                label={support()?.name}
                onPress={props.onSupport ? () => props.onSupport!(n()) : undefined}
              >
                <If when={support()}>{(s) => <View style={{ opacity: s().off ? 0.4 : 1 }}>{s().icon(50 * k())}</View>}</If>
              </Setting>
            );
          }}
        </Each>
      </View>
    </View>
  );
}

function Setting(props: { x: number; y: number; size: number; k: number; ring: string; edge: string; label?: string; onPress?: () => void; children?: JSX.Element }) {
  const side = () => props.size * props.k;
  return (
    <View
      role={props.onPress ? "button" : undefined}
      accessibilityLabel={props.label}
      onPress={props.onPress}
      class="absolute items-center justify-center"
      style={{ left: props.x * props.k - side() / 2, top: props.y * props.k - side() / 2, width: side(), height: side() }}
    >
      <If
        when={windowArt(`SkillPanel/${props.ring}`)}
        else={<View class="absolute" style={{ left: 3, top: 3, right: 3, bottom: 3, borderRadius: side() / 2, borderWidth: 2, borderColor: props.edge, backgroundColor: "#08080a", boxShadow: "inset 0 2px 6px #000" }} />}
      >
        {(src) => <Image src={src()} style={{ position: "absolute", width: side(), height: side() }} />}
      </If>
      {props.children}
    </View>
  );
}

/** The slab with no client's art: brushed dark stone over a recessed groove. */
function Drawn(props: { k: number; bands: number }) {
  return (
    <View class="absolute inset-0" style={{ borderWidth: 1, borderColor: "rgba(107,82,44,0.7)" }}>
      <View style={{ height: HEAD * props.k, backgroundImage: "linear-gradient(180deg, #2a2927, #1b1a19)", borderBottomWidth: 1, borderColor: "#6b522c" }} />
      <View class="flex-1" style={{ backgroundImage: "linear-gradient(180deg, #0a0a0c, #141416)", boxShadow: "inset 0 3px 10px #000" }} />
    </View>
  );
}
