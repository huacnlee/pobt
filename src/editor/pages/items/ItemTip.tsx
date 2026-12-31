// An item as Path of Building's tooltip draws it (ItemsTab:AddItemTooltip): POB's own lines in the shared compact
// form (PobTip's TipLines: the name a small bold heading, every other line the smallest text, tight), centred as POB
// centres an item's, in a box edged in the item's rarity. `ItemCard` draws it as the game does (GameTip: POB's header
// art of its rarity with the name on it), and `StatCompare` POB's stat comparisons of it (CompareStatList) as a table:
// the stat, the change in percent, the difference, better green and worse red.
import { Text, View } from "nsh";
import { GameRule, GameTip, type GameTipHeader } from "../../../ui";
import { Augment as AugmentArt } from "../../../ui/game";
import { type ArtQuery, GameArt } from "../../art";
import { ColoredText, colorRuns, plain } from "../../ColoredText";
import { tr } from "../../i18n";
import { TipLines } from "../../PobTip";
import { type Augment, type Compare, type Rarity, rarityOf, type TipLine } from "./data";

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

/** The item as the game draws it: its rarity's header art with its name on it, POB's lines under it, then its picture
 * (`art`), and last what is in its sockets, one by one (`augments`). */
export function ItemCard(props: { lines: TipLine[]; header?: GameTipHeader; art?: ArtQuery; augments?: Augment[]; class?: string; maxBody?: number }) {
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
            {(l) => <ColoredText text={l().text ?? ""} trim class="text-center text-base leading-tight font-semibold" />}
          </Each>
        </View>
      }
    >
      <TipLines lines={parts().body} center game />
      <If when={props.art}>
        {(q) => (
          <View class="items-center gap-3 pt-2">
            <GameRule />
            <GameArt name={q().name} base={q().base} unique={q().unique} id={q().id} size={120} cell={40} />
          </View>
        )}
      </If>
      <If when={list(props.augments).length}>
        <GameRule class="my-2" />
        <Augments list={list(props.augments)} />
      </If>
    </GameTip>
  );
}

/** An empty list comes from Lua as `{}`. */
const list = <T,>(of: T[] | undefined): T[] => (Array.isArray(of) ? of : []);

/** The picture of a rune, a soul core or an idol as it sits in a socket. */
export const augmentArt = (name: string) => <AugmentArt name={name} picture={() => <GameArt name={name} base={name} fit={{ w: "76%", h: "76%" }} />} />;

/** What is in an item's sockets: each one's picture, its name, what it gives; the same ones once, counted. */
function Augments(props: { list: Augment[] }) {
  const kinds = () => props.list.filter((a, i) => props.list.findIndex((b) => b.name === a.name) === i);
  const count = (name: string) => props.list.filter((a) => a.name === name).length;
  return (
    <View class="gap-2 self-stretch">
      <Each of={kinds()} key={(a) => a.name}>
        {(a) => (
          <View class="flex-row items-center gap-2.5">
            <View class="size-10 shrink-0">{augmentArt(a().name)}</View>
            <View class="min-w-0 flex-1">
              <Text class="text-[13px] leading-[20px] text-foreground">{`${tr(a().name)}${count(a().name) > 1 ? ` ×${count(a().name)}` : ""}`}</Text>
              <Each of={list(a().lines)}>{(l) => <ColoredText raw text={`^x8888FF${tr(l())}`} affixes class="text-xs leading-[18px]" />}</Each>
              <Each of={list(a().bonded)}>{(l) => <ColoredText raw text={tr(`Bonded: ${l()}`)} class="text-xs leading-[18px] text-muted-foreground" />}</Each>
            </View>
          </View>
        )}
      </Each>
    </View>
  );
}

/** What an item's picture is found by. */
export const artOfItem = (it: { name: string; title?: string | null; base?: string | null; rarity?: string }): ArtQuery => ({
  name: it.title ?? it.name,
  base: it.base ?? undefined,
  unique: rarityOf(it.rarity) === "unique",
});

/** A stat's label in the language in use: POB's labels are kept with their colon in the dictionary. */
const statLabel = (label: string) => {
  const t = tr(`${label}:`);
  return t !== `${label}:` ? t.replace(/[:：]\s*$/, "") : tr(label);
};

/** POB's stat comparisons of an item (each block: what it compares, then its rows). `bare`: on a page, with no ground
 * of its own. */
export function StatCompare(props: { compares: Compare[]; bare?: boolean; class?: string }) {
  return (
    <View class={`gap-2 rounded border border-border ${props.bare ? "" : "bg-game-tip"} px-3 py-2 ${props.class ?? ""}`}>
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
                    <View class="flex-row items-center gap-2 py-px">
                      <Text class="min-w-0 flex-1 truncate text-xs text-foreground">{statLabel(r().label ?? "")}</Text>
                      <Text class={`w-14 shrink-0 text-right font-mono text-xs ${r().good ? "text-positive" : "text-negative"}`}>
                        {r().pc ?? ""}
                      </Text>
                      <Text class={`min-w-16 shrink-0 text-right font-mono text-xs ${r().good ? "text-positive/80" : "text-negative/80"}`}>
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
    </View>
  );
}
