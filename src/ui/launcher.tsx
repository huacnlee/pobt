// The launcher's own art (the first screen of POBT), shared with the screens that wear it (the Builds list, the
// launcher's overlays): Path of Exile 2's palette and faces, plaques cut from the atlas, the jewelled rule, its buttons,
// fields, segmented choices and build trees, and the gate behind.
import { Image, Shader, signal, Text, View, type ViewStyle } from "nsh";
import { Checkbox, Input } from "nsh/base";
import { Icon } from "nsh-icon";
import { Check } from "nsh-icon-lucide";
import Alegreya from "../../assets/fonts/Alegreya-Bold.woff2";
import "../../assets/fonts/Alegreya-Medium.woff2";
import SerifSC from "../../assets/fonts/NotoSerifSC-Bold.woff2";
import plaques from "../../assets/ui/plaques.png";
import title from "../../assets/ui/title.png";
import { GATE } from "../gate";
import { TooltipBubble } from "./button";
import { Button } from "./button";
import { toast } from "./toast";

// The colours of the screens drawn with plain styles: the theme's dark greys.
export const C = {
  bg: "#080808",
  panel: "rgba(11,11,11,0.95)",
  trim: "#28282b",
  trimHi: "#55555a",
  gold: "#c4c4c8",
  goldHi: "#ededee",
  text: "#dcdcde",
  muted: "#939398",
  dim: "#66666b",
  ink: "#060606",
  unique: "#e6894a",
  red: "#e0604a",
};
/** The class that draws text and icons (nsh-icon draws in the text colour) in one of the launcher's colours. */
export const textIn = (color: string) => `text-[${color}]`;
export const DISPLAY = `${Alegreya}, ${SerifSC}, Malgun Gothic, Microsoft YaHei, serif`;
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

/** A hairline between two parts of a panel. */
export function GoldRule(props: { width: number; dim?: boolean }) {
  return <View style={{ width: props.width, height: 1, alignSelf: "center", marginVertical: 6, backgroundColor: C.trim, opacity: props.dim ? 0.5 : 1 }} />;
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

/** A screen's one action. */
export function PrimaryButton(props: { label: string; onPress: () => void; testID?: string }) {
  return <Button variant="primary" size="lg" label={props.label} onPress={props.onPress} testID={props.testID} />;
}

/** A small button; `dark`: a lesser action beside one. */
export function BrassButton(props: { label: string; onPress: () => void; dark?: boolean; testID?: string }) {
  return <Button variant={props.dark ? "ghost" : "default"} label={props.label} onPress={props.onPress} testID={props.testID} />;
}

/** What the screens stand on (gate.ts), filling its parent behind what follows. */
export function Gate() {
  return <Shader source={GATE} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }} />;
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
          color: props.compact ? C.muted : props.checked ? C.goldHi : C.text,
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
      <Text style={{ fontFamily: BODY, fontSize: props.size ?? 12, color: hover() ? C.goldHi : C.gold, textDecorationLine: "underline" }}>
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
      style={{ flexDirection: "row", borderRadius: 4, borderWidth: 1, borderColor: C.trim, backgroundColor: "#0f0f0f", padding: 2, gap: 2 }}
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
                height: 24,
                alignItems: "center",
                justifyContent: "center",
                borderRadius: 3,
                backgroundColor: selected() ? "#1b1b1b" : "transparent",
              }}
            >
              <Text
                style={{
                  fontFamily: BODY,
                  fontSize: 12,
                  fontWeight: selected() ? "700" : "400",
                  color: selected() || hover() ? C.goldHi : C.muted,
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
      <View style={{ flexDirection: "row", alignItems: "center", backgroundColor: "#0f0f0f", borderWidth: 1, borderColor: C.trim, borderRadius: 4 }}>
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
            height: 24,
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
                height: 24,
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
