// The hover card of an item wherever it is listed: POB's tooltip of it (ItemsTab:AddItemTooltip) as the game draws an
// item (ItemCard), beside it what it changes for the build (StatCompare: POB's stat comparisons, with `slot` against
// that slot, as hovering in POB does), and, with `against`, the item it would replace. Shown beside the pointer
// (HoverCard); read from POB as the pointer arrives, so the card opens once at its final size, and kept per item, slot
// and build revision, so a card shown before opens at once while the build has not changed.
import { type JSX, Scroll, signal, Text, View } from "nsh";
import { HoverCard } from "../../../ui";
import { build } from "../../session";
import { dbTooltip, type ItemTooltip, type Rarity, tooltipOf } from "./data";
import { artOfItem, ItemCard, StatCompare } from "./ItemTip";
import { s } from "./strings";

const cache = new Map<string, ItemTooltip>();
let cachedRevision = -1;

function cached(key: string): ItemTooltip | undefined {
  // a new calculation makes every comparison stale
  if (cachedRevision !== build.revision()) {
    cache.clear();
    cachedRevision = build.revision();
  }
  return cache.get(key);
}

/** An item's tooltip, from what is kept or from POB. */
async function read(id: number, slot: string | undefined, db: boolean | undefined): Promise<ItemTooltip> {
  const key = `${db ? "db" : ""}${id}|${slot ?? ""}`;
  const hit = cached(key);
  if (hit) return hit;
  const revision = build.revision();
  const tip = await (db ? dbTooltip(id, slot) : tooltipOf(id, slot));
  if (revision === build.revision()) cache.set(key, tip);
  return tip;
}

/** Wraps a row (`children`) in its item's hover card. `db`: `id` is an item of POB's databases. `against`: the item of
 * the build in the slot it would go in, shown beside it. */
export function ItemHover(props: { id?: number; rarity?: Rarity; slot?: string; db?: boolean; against?: number; class?: string; children?: JSX.Element }) {
  const tip = signal<{ item: ItemTooltip; now?: ItemTooltip } | null>(null);
  const other = () => (props.against && (props.db || props.against !== props.id) ? props.against : undefined);
  const key = () => `${props.db}|${props.id}|${props.slot ?? ""}|${other() ?? ""}`;
  const prepare = () => {
    const id = props.id;
    if (!id) return;
    const k = key();
    const now = other();
    tip.set(null);
    Promise.all([read(id, props.slot, props.db), now ? read(now, props.slot, false).catch(() => undefined) : undefined])
      .then(([item, worn]) => key() === k && tip.set({ item, now: worn }))
      .catch(() => {});
  };
  const card = (t: ItemTooltip, maxBody: number, width: string) => <ItemCard lines={t.lines} header={t.header} art={t.item && !t.augments?.length ? artOfItem(t.item) : undefined} augments={t.augments} class={width} maxBody={maxBody} />;
  return (
    <HoverCard
      class={props.class}
      disabled={!props.id}
      onPrepare={prepare}
      ready={() => tip() !== null}
      variant="game"
      cardClass="max-w-[1080px]"
      content={() => (
        <If when={tip()}>
          {(both) => (
            <View class="flex-row items-start gap-1.5">
              {card(both().item, 500, both().now ? "w-[340px]" : "w-[400px]")}
              <If when={both().now}>
                {(now) => (
                  <View class="gap-1">
                    {card(now(), 470, "w-[320px]")}
                    <Text class="self-center rounded-sm bg-game-tip px-2 py-0.5 text-xs font-semibold text-gold">{s("compared")}</Text>
                  </View>
                )}
              </If>
              <If when={both().item.compares?.length}>
                <Scroll class="max-h-[520px] w-[330px]">
                  <StatCompare compares={both().item.compares ?? []} />
                </Scroll>
              </If>
            </View>
          )}
        </If>
      )}
    >
      {props.children}
    </HoverCard>
  );
}
