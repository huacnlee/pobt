// The hover card of an item wherever it is listed: POB's tooltip of it (ItemsTab:AddItemTooltip) as the game draws an
// item (ItemCard), and beside it what it changes for the build (StatCompare: POB's stat comparisons, with `slot`
// against that slot, as hovering in POB does). Shown beside the pointer (HoverCard); read from POB as the pointer
// arrives, so the card opens once at its final size, and kept per item, slot and build revision, so a card shown
// before opens at once while the build has not changed.
import { type JSX, Scroll, signal, View } from "nsh";
import { HoverCard } from "../../../ui";
import { build } from "../../session";
import { type ItemTooltip, type Rarity, tooltipOf } from "./data";
import { ItemCard, StatCompare } from "./ItemTip";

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

/** Wraps a row (`children`) in its item's hover card. */
export function ItemHover(props: { id?: number; rarity: Rarity; slot?: string; class?: string; children?: JSX.Element }) {
  const tip = signal<ItemTooltip | null>(null);
  const key = () => `${props.id}|${props.slot ?? ""}`;
  const prepare = () => {
    const id = props.id;
    if (!id) return;
    const k = key();
    const hit = cached(k);
    tip.set(hit ?? null);
    if (hit) return;
    const revision = build.revision();
    tooltipOf(id, props.slot)
      .then((r) => {
        if (revision !== build.revision()) return;
        cache.set(k, r);
        if (key() === k) tip.set(r);
      })
      .catch(() => {});
  };
  return (
    <HoverCard
      class={props.class}
      disabled={!props.id}
      onPrepare={prepare}
      ready={() => tip() !== null}
      variant="game"
      cardClass="max-w-[720px]"
      content={() => (
        <View class="flex-row items-start gap-1.5">
          <Scroll class="max-h-[520px] w-[360px]">
            <ItemCard lines={tip()?.lines ?? []} header={tip()?.header} />
          </Scroll>
          <If when={tip()?.compares?.length}>
            <Scroll class="max-h-[520px] w-[300px]">
              <StatCompare compares={tip()?.compares ?? []} />
            </Scroll>
          </If>
        </View>
      )}
    >
      {props.children}
    </HoverCard>
  );
}
