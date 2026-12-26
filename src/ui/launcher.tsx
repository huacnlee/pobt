// The launcher's own art (the first screen of POBT), shared with the screens that wear it (the Builds list, the
// launcher's overlays): Path of Exile 2's palette and faces, plaques cut from the atlas, the jewelled rule, its buttons,
// fields, segmented choices and build trees, and the gate behind.
import { Animated, createAnimatedValue, Easing, effect, Image, reduceMotion, Shader, signal, Text, View, type ViewStyle } from "nsh";
import { Checkbox, Input } from "nsh/base";
import { Icon } from "nsh-icon";
import { Check } from "nsh-icon-lucide";
import Cinzel from "../../assets/fonts/Cinzel-Bold.woff2";
import "../../assets/fonts/Cinzel-SemiBold.woff2";
import plaques from "../../assets/ui/plaques.png";
import title from "../../assets/ui/title.png";
import { GATE, GATE_MOTION } from "../gate";
import { TooltipBubble } from "./button";
import { toast } from "./toast";

// Path of Exile 2's look: aged gold trim, plaques with pointed ends, cold light through a gothic door.
export const C = {
  bg: "#07080a",
  panel: "rgba(5,6,9,0.9)",
  trim: "#6b522c",
  trimHi: "#b18d4e",
  gold: "#d8bd85",
  goldHi: "#dcc792",
  text: "#cfc8bb",
  muted: "#948b7b",
  dim: "#655d50",
  ink: "#140d05",
  unique: "#e6894a",
  red: "#e0604a",
};
/** The class that draws text and icons (nsh-icon draws in the text colour) in one of the launcher's colours. */
export const textIn = (color: string) => `text-[${color}]`;
export const DISPLAY = `${Cinzel}, Microsoft YaHei, Malgun Gothic, serif`;
export const BODY = "Microsoft YaHei, Malgun Gothic, Segoe UI, sans-serif";

// Buttons light up under the pointer; pressed, their plaque is drawn sunk in (the atlas' pressed rows).
// Letters cut into brass: dark, with light catching their lower edge.
export const ENGRAVED = "0 1px 0 rgba(255,236,190,0.45)";
export const HOVER: ViewStyle = { filter: "brightness(1.18)" };
/** A button that sinks when pressed, and stays down a moment after a quick click so the press is seen: `children`
 * is given whether it is down. */
export function PressButton(props: { onPress: () => void; style: ViewStyle; children: (down: () => boolean) => any; testID?: string }) {
  const down = signal(false);
  let release: ReturnType<typeof setTimeout> | undefined;
  return (
    <View
      role="button"
      testID={props.testID}
      onPress={props.onPress}
      onPressDown={() => {
        clearTimeout(release);
        down.set(true);
      }}
      onPressUp={() => {
        release = setTimeout(() => down.set(false), 120);
      }}
      // a control's words stay out of a selectable page's selection
      style={{ userSelect: "none", ...props.style }}
      hoverStyle={down() ? undefined : HOVER}
    >
      {props.children(down)}
    </View>
  );
}

/** A main tab's screen, kept made once shown: from `top` down, hidden while another shows. Hidden, it is
 * `visibility: hidden`: laid out still (the tree's canvas keeps its size), but not drawn and no target for the pointer,
 * nor anything in it. `pointerEvents: "none"` is not enough: as CSS's, a view in it saying `"auto"` (the build
 * editor's page shown) takes presses again, through the screen shown over it. */
export function KeptScreen(props: { shown: boolean; top: number; bottom?: number; selectable?: boolean; testID?: string; children: any }) {
  return (
    <View
      selectable={props.selectable}
      testID={props.testID}
      style={{ position: "absolute", top: props.top, left: 0, right: 0, bottom: props.bottom ?? 0, visibility: props.shown ? "visible" : "hidden" }}
      accessibilityElementsHidden={!props.shown}
    >
      {props.children}
    </View>
  );
}

// The plaques' atlas (scripts/ui-art.mjs): a row per kind, each a left cap, a middle that stretches and a right cap.
export const ATLAS = { width: 640, rowHeight: 96, cap: 64, middle: 512 };
export const ROWS = { red: 0, dark: 1, brass: 2 };
export const KINDS = 3; // then the same, pressed
export type PlaqueKind = keyof typeof ROWS;

/** A part of a plaque's row: the atlas, scaled to `sx` across and `sy` down, moved so `x` sits at the left. */
export function AtlasPart(props: { row: () => number; x: number; sx: () => number; sy: number; style: ViewStyle }) {
  return (
    <View style={{ overflow: "hidden", ...props.style }}>
      <Image
        src={plaques}
        style={{
          position: "absolute",
          left: -props.x * props.sx(),
          top: -props.row() * ATLAS.rowHeight * props.sy,
          width: ATLAS.width * props.sx(),
          height: ATLAS.rowHeight * KINDS * 2 * props.sy,
          objectFit: "fill",
        }}
      />
    </View>
  );
}

/** A tarnished gold rule with a jewelled diamond at its middle. */
export function GoldRule(props: { width: number; dim?: boolean }) {
  const line = (dir: string) => ({ flex: 1, height: 2, backgroundImage: `linear-gradient(${dir}, rgba(143,118,70,0), #b9a370)`, boxShadow: "0 1px 0 rgba(0,0,0,0.6)" });
  return (
    <View style={{ width: props.width, height: 18, flexDirection: "row", alignItems: "center", alignSelf: "center", opacity: props.dim ? 0.5 : 1 }}>
      <View style={line("90deg")} />
      <View style={{ width: 12, height: 12, marginHorizontal: 4, transform: [{ rotate: "45deg" }], borderWidth: 2, borderColor: "#a68d5a", backgroundColor: "#640d0e", boxShadow: "0 0 0 1px #000" }} />
      <View style={line("270deg")} />
    </View>
  );
}

/** A plaque with pointed ends, `height` tall, its content centred over it. */
export function Plaque(props: { kind: () => PlaqueKind; height: number; pressed?: () => boolean; children: any }) {
  const s = props.height / ATLAS.rowHeight;
  const cap = ATLAS.cap * s;
  const down = () => props.pressed?.() ?? false;
  const row = () => ROWS[props.kind()] + (down() ? KINDS : 0);
  // The middle stretches across: its scale follows its width.
  const middleWidth = signal(ATLAS.middle * s);
  return (
    <View style={{ height: props.height, flexDirection: "row" }}>
      <AtlasPart row={row} x={0} sx={() => s} sy={s} style={{ width: cap, height: props.height }} />
      <View style={{ flex: 1, height: props.height }} onLayout={(e) => middleWidth.set(e.bounds.size.width)}>
        <AtlasPart
          row={row}
          x={ATLAS.cap}
          sx={() => middleWidth() / ATLAS.middle}
          sy={s}
          style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
        />
      </View>
      <AtlasPart row={row} x={ATLAS.cap + ATLAS.middle} sx={() => s} sy={s} style={{ width: cap, height: props.height }} />
      <View
        style={{
          position: "absolute",
          top: down() ? 2 : 0,
          bottom: down() ? -2 : 0,
          left: cap * 0.75,
          right: cap * 0.75,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {props.children}
      </View>
    </View>
  );
}

/** The start button: the red banner with gold trim. */
export function PrimaryButton(props: { label: string; onPress: () => void; testID?: string }) {
  return (
    <PressButton onPress={props.onPress} style={{ width: 360 }} testID={props.testID}>
      {(down) => (
        <Plaque kind={() => "red"} height={64} pressed={down}>
        <Text style={{ fontFamily: DISPLAY, fontSize: 24, fontWeight: "700", letterSpacing: 6, color: "#f6e6c2" }}>{props.label}</Text>
        </Plaque>
      )}
    </PressButton>
  );
}

/** A small brass button, as the site's store buttons; `dark`: on the dark plaque, for a lesser action beside one. */
export function BrassButton(props: { label: string; onPress: () => void; dark?: boolean; testID?: string }) {
  return (
    <PressButton onPress={props.onPress} style={{ minWidth: 150 }} testID={props.testID}>
      {(down) => (
        <Plaque kind={() => (props.dark ? "dark" : "brass")} height={38} pressed={down}>
        <Text style={{ fontFamily: BODY, fontSize: 13, fontWeight: "700", ...(props.dark ? { color: C.goldHi } : { color: C.ink, textShadow: ENGRAVED }) }}>{props.label}</Text>
        </Plaque>
      )}
    </PressButton>
  );
}

// The backdrop's motion runs on its own clock at 24 frames a second: the drift is slow, and the screen's full rate
// would redraw the whole window for nothing. A loop of a day of seconds, not one long timing: it has no end, and says so
// (a window test's step waits for the animations that end by themselves, so it waited its longest at every press).
export const motionTime = createAnimatedValue(0);
const drift = Animated.loop(Animated.timing(motionTime, { toValue: 86400, duration: 86400 * 1000, easing: Easing.linear, frameRate: 24 }));
/** The moment it stays at while the user asks for less motion (mist in the beam, ash about it, crows in the sky). */
const STILL = 40;
// Asked for less motion, or no longer, while POBT runs: the backdrop stops or goes on at once.
effect(() => {
  if (reduceMotion()) {
    drift.stop();
    motionTime.set(STILL);
  } else {
    motionTime.set(0);
    void drift.start();
  }
});


/** The gate, lit and drifting, filling its parent behind what follows. */
export function Gate() {
  return (
    <>
      <Shader source={GATE} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }} />
      <Shader source={GATE_MOTION} uniforms={{ time: motionTime }} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }} />
    </>
  );
}

/** "Path of Building" in the game's lettering, `width` wide. */
export function Title(props: { width: number }) {
  return <Image src={title} style={{ width: props.width, height: props.width * 0.1375 }} accessibilityLabel="Path of Building" />;
}

/** A line of text over the gate, kept readable by a soft shadow behind it. */
export function Subtitle(props: { children: string }) {
  return (
    <View style={{ paddingHorizontal: 64, paddingVertical: 10, backgroundImage: "radial-gradient(ellipse closest-side, rgba(0,0,0,0.55), rgba(0,0,0,0.35) 45%, rgba(0,0,0,0.12) 75%, rgba(0,0,0,0))" }}>
      <Text style={{ fontFamily: BODY, fontSize: 14, color: C.text, textShadow: "0 0 3px #000, 0 0 8px #000, 0 0 14px #000, 0 1px 2px #000" }}>{props.children}</Text>
    </View>
  );
}

/** A checkbox in the launcher's look: a small trimmed square, a gold check while checked, its label in the gold body face. */
/** `hint`: what it does, shown on hover. `compact`: the status bar's size (a smaller square, the bar's text). */
export function GoldCheckbox(props: { checked: boolean; onChange: (on: boolean) => void; label: string; hint?: string; compact?: boolean; testID?: string }) {
  return (
    <View tooltip={props.hint ? <TooltipBubble text={props.hint} /> : undefined}>
    <Checkbox
      checked={props.checked}
      onChange={({ checked }) => props.onChange(checked)}
      accessibilityLabel={props.label}
      testID={props.testID}
      style={{ flexDirection: "row", alignItems: "center", gap: props.compact ? 6 : 10, paddingVertical: props.compact ? 2 : 4, userSelect: "none" }}
      indicatorStyle={{
        width: props.compact ? 13 : 18,
        height: props.compact ? 13 : 18,
        alignItems: "center",
        justifyContent: "center",
        borderWidth: 1,
        borderColor: props.checked ? C.trimHi : C.trim,
        backgroundColor: C.panel,
        boxShadow: "inset 0 0 0 2px rgba(0,0,0,0.7)",
      }}
      indicator={props.checked ? <Icon icon={Check} size={props.compact ? 10 : 13} strokeWidth={3} class={textIn(C.goldHi)} /> : undefined}
    >
      <Text
        style={{
          fontFamily: BODY,
          fontSize: props.compact ? 12 : 14,
          color: props.checked ? C.goldHi : props.compact ? C.dim : C.text,
          textShadow: props.compact ? undefined : "0 0 3px #000, 0 1px 2px #000",
        }}
      >
        {props.label}
      </Text>
    </Checkbox>
    </View>
  );
}

// What the app has to say, as a toast in the bottom right corner of every screen for a while (an error in red, for
// longer): `say` shows one, in the Toaster at the root (src/ui/toast.tsx).
export function say(text: string, error = false) {
  toast(text, error ? "error" : "success");
}

/** A link in the text, as a help: underlined, lit under the pointer. */
export function TextLink(props: { label: string; onPress: () => void; size?: number }) {
  const hover = signal(false);
  return (
    <View role="link" onPress={props.onPress} onMouseEnter={() => hover.set(true)} onMouseLeave={() => hover.set(false)}>
      <Text style={{ fontFamily: BODY, fontSize: props.size ?? 12, color: hover() ? "#fff3d0" : C.unique, textDecorationLine: "underline" }}>
        {props.label}
      </Text>
    </View>
  );
}

/** One choice among a few, side by side in one frame (a segmented tab): the chosen segment filled with brass. */
export function Segmented(props: { items: { value: string; label: string }[]; value: string; onChange: (value: string) => void }) {
  return (
    <View
      role="tablist"
      style={{ flexDirection: "row", borderWidth: 1, borderColor: C.trim, backgroundColor: "rgba(0,0,0,0.55)", padding: 2, gap: 2 }}
    >
      <Each of={props.items}>
        {(item) => {
          const selected = () => props.value === item().value;
          const hover = signal(false);
          return (
            <View
              role="tab"
              testID={`tab-${item().value}`}
              onPress={() => props.onChange(item().value)}
              onMouseEnter={() => hover.set(true)}
              onMouseLeave={() => hover.set(false)}
              style={{
                flex: 1,
                height: 30,
                alignItems: "center",
                justifyContent: "center",
                backgroundImage: selected() ? "linear-gradient(180deg, #d9b46c, #a57c3c 55%, #7a5826)" : "none",
                backgroundColor: selected() ? "transparent" : hover() ? "rgba(177,141,78,0.14)" : "transparent",
                boxShadow: selected() ? "inset 0 1px 0 rgba(255,236,190,0.45), 0 1px 3px rgba(0,0,0,0.6)" : "none",
              }}
            >
              <Text
                style={{
                  fontFamily: BODY,
                  fontSize: 12,
                  fontWeight: selected() ? "700" : "400",
                  color: selected() ? C.ink : hover() ? "#fff3d0" : C.muted,
                  textShadow: selected() ? ENGRAVED : "none",
                }}
              >
                {item().label}
              </Text>
            </View>
          );
        }}
      </Each>
    </View>
  );
}

/** A labelled input. `secret`: its text hidden, but for a press on its words for showing it (`[show, hide]`). */
export function Field(props: {
  label: string;
  hint?: string;
  value: () => string;
  onChange: (v: string) => void;
  placeholder?: string;
  onSubmit?: () => void;
  link?: { label: string; onPress: () => void };
  secret?: [string, string];
}) {
  const shown = signal(false);
  const toggleHover = signal(false);
  return (
    <View style={{ gap: 5 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Text style={{ fontFamily: BODY, fontSize: 12, color: C.gold }}>{props.label}</Text>
        <If when={props.link}>{(link) => <TextLink label={link().label} onPress={link().onPress} />}</If>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", backgroundColor: "rgba(0,0,0,0.6)", borderWidth: 1, borderColor: C.trim }}>
        <Input
          value={props.value()}
          onChange={(e) => props.onChange(e.value)}
          onSubmit={() => props.onSubmit?.()}
          placeholder={props.placeholder}
          masked={!!props.secret && !shown()}
          autoCapitalize="none"
          autoCorrect={false}
          style={{
            flex: 1,
            height: 30,
            paddingHorizontal: 10,
            fontFamily: BODY,
            fontSize: 13,
            color: C.text,
            placeholderColor: C.dim,
            caretColor: C.goldHi,
          }}
        />
        <If when={props.secret}>
          {(words) => (
            // The whole strip at the input's right end takes the press, not only its word: easy to hit.
            <View
              role="button"
              onPress={() => shown.set(!shown())}
              onMouseEnter={() => toggleHover.set(true)}
              onMouseLeave={() => toggleHover.set(false)}
              style={{
                height: 30,
                paddingHorizontal: 12,
                justifyContent: "center",
                borderLeftWidth: 1,
                borderColor: C.trim,
                backgroundColor: toggleHover() ? "rgba(177,141,78,0.18)" : "transparent",
              }}
            >
              <Text style={{ fontFamily: BODY, fontSize: 12, color: toggleHover() ? "#fff3d0" : C.unique }}>{shown() ? words()[1] : words()[0]}</Text>
            </View>
          )}
        </If>
      </View>
      <If when={props.hint}>
        <Text style={{ fontFamily: BODY, fontSize: 11, color: C.dim }}>{props.hint}</Text>
      </If>
    </View>
  );
}

/** A row of a tree of POB's builds: a folder, open or closed, or a build. */
export function TreeRow(row: { label: string; kind: "open" | "closed" | "build"; depth: number; selected: boolean; onPress: () => void }) {
  const hover = signal(false);
  return (
    <View
      role="button"
      onPress={row.onPress}
      onMouseEnter={() => hover.set(true)}
      onMouseLeave={() => hover.set(false)}
      style={{
        userSelect: "none",
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        paddingLeft: 8 + row.depth * 18,
        paddingRight: 8,
        paddingVertical: 5,
        backgroundColor: row.selected ? "rgba(177,141,78,0.28)" : hover() ? "rgba(177,141,78,0.12)" : "transparent",
      }}
    >
      <View style={{ width: 16, height: 16, alignItems: "center", justifyContent: "center" }}>
        <If when={row.kind !== "build"} else={<View style={{ width: 6, height: 6, backgroundColor: C.trimHi, transform: [{ rotate: "45deg" }] }} />}>
          <View style={{ width: 15, height: 15, borderWidth: 1, borderColor: C.trimHi, backgroundColor: "rgba(0,0,0,0.6)", alignItems: "center", justifyContent: "center" }}>
            <Text style={{ fontFamily: BODY, fontSize: 13, fontWeight: "700", lineHeight: 14, color: C.goldHi }}>{row.kind === "open" ? "−" : "+"}</Text>
          </View>
        </If>
      </View>
      <Text style={{ flex: 1, fontFamily: BODY, fontSize: 13, color: row.selected ? "#fff3d0" : C.text, numberOfLines: 1, textOverflow: "ellipsis-middle" }}>{row.label}</Text>
    </View>
  );
}

/** The rows of a tree of builds shown: the folders' contents under those `opened`, indented by depth from `depth`. */
export function treeRows<E extends { path: string; dir?: boolean; children?: E[] }>(tree: E[], opened: string[], depth: number): { entry: E; depth: number }[] {
  const out: { entry: E; depth: number }[] = [];
  const walk = (list: E[], depth: number) => {
    for (const entry of list) {
      out.push({ entry, depth });
      if (entry.dir && opened.includes(entry.path)) walk(entry.children ?? [], depth + 1);
    }
  };
  walk(tree, depth);
  return out;
}
