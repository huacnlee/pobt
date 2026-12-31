// A skill's supports in a row, with no frame around them: round sockets, each gem's picture filling its own inside a
// thin ring of its attribute's colour. A gem's name shows as the pointer rests on it.
import { type JSX, View } from "nsh";
import { Text, TooltipBubble } from "../../../ui";
import { GemSetting, type GemTone } from "../../../ui/game";
import { GemIcon } from "../../art";
import { tr } from "../../i18n";
import { GemHover } from "../../RefHover";
import type { Attr } from "./data";

/** A support by its name and its base item's id (POB's gameId), for its picture; `attr` for its ring's colour; `skill`: what
 * it grants (POB's id), its card then shown in place of its name alone. */
export type Support = { name: string; art?: string; attr?: Attr; off?: boolean; skill?: string };

const RING: Record<Attr, string> = {
  str: "border-gem-str/80",
  dex: "border-gem-dex/80",
  int: "border-gem-int/80",
  white: "border-gem-white/70",
};

/** The groove's own look, shared by the small rail and the Skills page's large one. */
export const GROOVE = "border-trim/70 bg-game-tip";
/** Cut into the page: dark under its upper edge, a thread of light under its lower one. */
export const GROOVE_SHADOW = "inset 0 3px 6px rgba(0,0,0,0.95), 0 1px 0 rgba(255,255,255,0.04)";

const TONE: Record<Attr, GemTone> = { str: "red", dex: "green", int: "blue", white: "white" };

/** A gem in the game's own metal setting, for where it is shown large. */
export function GemInSetting(props: { name?: string; art?: string; attr?: Attr; size: number; off?: boolean; active?: boolean; children?: JSX.Element }) {
  return (
    <GemSetting size={props.size} tone={props.attr ? TONE[props.attr] : "white"} active={props.active} off={props.off}>
      <If when={props.name} else={props.children}>
        <GemIcon name={props.name} art={props.art} size={Math.round(props.size * (props.active ? 0.97 : 0.66))} />
      </If>
    </GemSetting>
  );
}

/** One round socket, `size` points across: a gem, or (with no `name`) an empty recess with a faint inner ring. */
export function GemSocket(props: { name?: string; art?: string; attr?: Attr; size: number; off?: boolean; children?: JSX.Element }) {
  return (
    <View
      class={`shrink-0 items-center justify-center rounded-full border bg-background ${props.name ? (props.attr ? RING[props.attr] : "border-trim-hi/70") : "border-trim/40"}`}
      classList={{ "opacity-45": !!props.off }}
      style={{ width: props.size, height: props.size, boxShadow: "inset 0 2px 4px rgba(0,0,0,0.9)" }}
    >
      <If
        when={props.name}
        else={
          <View class="items-center justify-center rounded-full border border-trim/25" style={{ width: props.size * 0.62, height: props.size * 0.62 }}>
            {props.children}
          </View>
        }
      >
        <GemIcon name={props.name} art={props.art} size={Math.round(props.size * 0.88)} />
      </If>
    </View>
  );
}

/** The row of `supports`. `compact`: small sockets, for a narrow list; `slots`: how many sockets it has at least, the rest empty. */
export function SupportLine(props: { supports: Support[]; compact?: boolean; class?: string; slots?: number }) {
  const list = () => (Array.isArray(props.supports) ? props.supports : []);
  const size = () => (props.compact ? 24 : 28);
  const empty = () => Array.from({ length: Math.max(0, (props.slots ?? 0) - list().length) }, (_, i) => i);
  return (
    <If when={list().length || empty().length}>
      <View class={`flex-row ${props.class ?? ""}`}>
        <View
          class={`flex-row flex-wrap items-center ${props.compact ? "gap-1" : "gap-1.5"}`}
          accessibilityLabel={list()
            .map((g) => tr(g.name))
            .join(", ")}
        >
          <Each of={list()}>
            {(g) => (
              <If
                when={g().skill}
                else={
                  <View tooltip={<TooltipBubble text={tr(g().name)} />}>
                    <GemSocket name={g().name} art={g().art} attr={g().attr} off={g().off} size={size()} />
                  </View>
                }
              >
                {(skill) => (
                  <GemHover skill={skill()}>
                    <GemSocket name={g().name} art={g().art} attr={g().attr} off={g().off} size={size()} />
                  </GemHover>
                )}
              </If>
            )}
          </Each>
          <Each of={empty()}>{() => <GemSocket size={size()} />}</Each>
        </View>
      </View>
    </If>
  );
}

/** A gem as a socket with its name beside it, for a list of results. */
export function SocketName(props: { name: string; art?: string; attr?: Attr; size?: number; off?: boolean; muted?: boolean }) {
  return (
    <View class="min-w-0 flex-row items-center gap-2">
      <GemSocket name={props.name} art={props.art} attr={props.attr} size={props.size ?? 28} off={props.off} />
      <Text class="min-w-0 shrink truncate" tone={props.muted ? "muted" : "default"}>
        {tr(props.name)}
      </Text>
    </View>
  );
}
