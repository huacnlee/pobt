// An item as Path of Building's tooltip draws it (ItemsTab:AddItemTooltip): POB's own lines in the shared compact
// form (PobTip's TipLines: the name a small bold heading, every other line the smallest text, tight), centred as POB
// centres an item's, in a box edged in the item's rarity. `ItemCard` draws it as the game does (GameTip: POB's header
// art of its rarity with the name on it), and `StatCompare` POB's stat comparisons of it (CompareStatList) as a table:
// the stat, the change in percent, the difference, better green and worse red.
import { Text, View } from "nsh";
import { GameTip, type GameTipHeader, GameTipPanel } from "../../../ui";
import { ColoredText, colorRuns, plain } from "../../ColoredText";
import { tr } from "../../i18n";
import { TipLines } from "../../PobTip";
import type { Compare, Rarity, TipLine } from "./data";

/** The text class of each rarity's colour. */
export const RARITY_TEXT: Record<Rarity, string> = {
  normal: "text-rarity-normal",
  magic: "text-rarity-magic",
  rare: "text-rarity-rare",
  unique: "text-rarity-unique",
};

const RARITY_BORDER: Record<Rarity, string> = {
  normal: "border-rarity-normal/60",
  magic: "border-rarity-magic/60",
  rare: "border-rarity-rare/60",
  unique: "border-rarity-unique/60",
};

/** `flat`: no box of its own, inside a card that draws one (a hover card). */
export function ItemTip(props: { lines: TipLine[]; rarity: Rarity; flat?: boolean; class?: string }) {
  return (
    <View
      class={`${props.flat ? "" : `rounded-(--radius) border bg-background px-3 py-2 ${RARITY_BORDER[props.rarity]}`} ${props.class ?? ""}`}
    >
      <TipLines lines={props.lines} center />
    </View>
  );
}

/** POB's lines of an item split for the game's look: the name's lines (POB's title size, before the first rule), and
 * the rest without POB's tips about its own keys. */
export function splitItemLines(lines: TipLine[]): { title: TipLine[]; body: TipLine[] } {
  let i = 0;
  while (i < lines.length && !lines[i]!.sep && (lines[i]!.size ?? 0) >= 20) i++;
  const body = lines.slice(i).filter((l) => l.sep || !/^\s*Tip:/.test(plain(l.text ?? "")));
  return { title: lines.slice(0, i), body };
}

/** The item as the game draws it: its rarity's header art with its name on it, POB's lines under it. */
export function ItemCard(props: { lines: TipLine[]; header?: GameTipHeader; class?: string; maxBody?: number }) {
  const parts = () => splitItemLines(props.lines);
  // the frame in the title's colour (POB's: a rarity's, a gem's), dimmed as the game's edge is
  const edge = () => {
    const c = colorRuns(parts().title[0]?.text ?? "").find((r) => r.color && r.text.trim())?.color;
    return c ? `${c}b3` : undefined;
  };
  return (
    <GameTip
      edge={edge()}
      maxBody={props.maxBody}
      header={props.header}
      tall={parts().title.length > 1}
      class={props.class}
      title={
        <View class="items-center">
          <Each of={parts().title}>
            {(l) => <ColoredText text={l().text ?? ""} trim class="text-center font-display text-sm leading-tight font-semibold" />}
          </Each>
        </View>
      }
    >
      <TipLines lines={parts().body} center />
    </GameTip>
  );
}

/** A stat's label in the language in use: POB's labels are kept with their colon in the dictionary. */
const statLabel = (label: string) => {
  const t = tr(`${label}:`);
  return t !== `${label}:` ? t.replace(/[:：]\s*$/, "") : tr(label);
};

/** POB's stat comparisons of an item (each block: what it compares, then its rows). */
export function StatCompare(props: { compares: Compare[]; class?: string }) {
  return (
    <GameTipPanel class={`gap-2 ${props.class ?? ""}`}>
      <Each of={props.compares}>
        {(c) => (
          <View class="gap-1">
            <Each of={c().header}>{(h) => <ColoredText text={h()} class="text-xs font-semibold" />}</Each>
            <View>
              <Each of={c().rows}>
                {(r) => (
                  <If
                    when={r().group === undefined}
                    else={<ColoredText text={r().group ?? ""} class="mt-1 text-xs font-semibold" />}
                  >
                    <View class="flex-row items-center gap-3 py-px">
                      <Text class="flex-1 text-xs text-foreground">{statLabel(r().label ?? "")}</Text>
                      <Text class={`w-16 text-right font-mono text-xs ${r().good ? "text-positive" : "text-negative"}`}>
                        {r().pc ?? ""}
                      </Text>
                      <Text class={`w-20 text-right font-mono text-xs ${r().good ? "text-positive/80" : "text-negative/80"}`}>
                        {r().value ?? ""}
                      </Text>
                    </View>
                  </If>
                )}
              </Each>
            </View>
          </View>
        )}
      </Each>
    </GameTipPanel>
  );
}
