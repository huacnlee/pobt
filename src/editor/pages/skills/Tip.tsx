// Path of Building's tooltips on the Skills page, in a card beside the pointer (ui's HoverCard): POB's own lines
// (PobTip's compact TipLines), asked for as the pointer arrives, so the card shows once at its final size. A gem's
// (`center`) as the game draws a gem: POB's gem header art with its name on it (ItemCard).
import { type JSX, resource, Scroll, signal } from "nsh";
import { type GameTipHeader, HoverCard, Text } from "../../../ui";
import { TipLines } from "../../PobTip";
import { build, pob } from "../../session";
import { ItemCard } from "../items/ItemTip";
import type { TipLine } from "./data";

/** POB's gem header art (items.header), read once. */
let gemHeader: Promise<GameTipHeader | undefined> | undefined;
const loadGemHeader = () =>
  (gemHeader ??= pob<{ header?: GameTipHeader }>("items.header", { kind: "GEM" }).then(
    (r) => r.header ?? undefined,
    () => undefined,
  ));

export { TipLines } from "../../PobTip";

// POB's lines by what was asked and the calculation they came from: a tooltip read again after the pointer comes back
// is not built again (the ones comparing stats run a calculation each).
const cache = new Map<string, TipLine[]>();
const CACHE_LIMIT = 200;

function remember(key: string, lines: TipLine[]) {
  if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value!);
  cache.set(key, lines);
}

/** POB's lines in a card that scrolls when they are longer than the screen allows, from their start. */
function Card(props: { lines: TipLine[] | null; center?: boolean }) {
  return (
    <If when={props.lines?.length} else={<Text variant="caption" tone="muted">{props.lines ? "—" : "…"}</Text>}>
      <Scroll class="max-h-[480px]">
        <TipLines lines={props.lines ?? []} center={props.center} />
      </Scroll>
    </If>
  );
}

/** A gem's lines as the game draws a gem. */
function GemCard(props: { lines: TipLine[] | null }) {
  const header = resource(() => true, loadGemHeader);
  return (
    <Scroll class="max-h-[520px]">
      <ItemCard lines={props.lines ?? []} header={header() ?? undefined} />
    </Scroll>
  );
}

/** `children` with POB's tooltip beside the pointer while it rests on them. `lines` gives the lines when they are at
 * hand; otherwise `load` asks POB for them (`id` names what it asks, for the cache) as the pointer arrives. */
export function PobHover(props: {
  lines?: () => TipLine[] | undefined;
  load?: () => Promise<TipLine[]>;
  id?: () => string;
  center?: boolean;
  class?: string;
  children?: JSX.Element;
}) {
  const loaded = signal<TipLine[] | null>(null);
  const lines = () => (props.lines ? (props.lines() ?? []) : loaded());
  const prepare = () => {
    if (props.lines || !props.load) return;
    const key = `${build.revision()}|${props.id?.() ?? ""}`;
    const known = props.id ? cache.get(key) : undefined;
    if (known) {
      loaded.set(known);
      return;
    }
    loaded.set(null);
    props.load().then(
      (l) => {
        if (props.id) remember(key, l);
        loaded.set(l);
      },
      () => loaded.set([]),
    );
  };
  return (
    <HoverCard
      class={props.class}
      cardClass={props.center ? "w-[400px]" : "w-[360px]"}
      variant={props.center ? "game" : "default"}
      onPrepare={() => {
        if (props.center) void loadGemHeader();
        prepare();
      }}
      ready={() => lines() !== null}
      content={() => (props.center && lines()?.length ? <GemCard lines={lines()} /> : <Card lines={lines()} center={props.center} />)}
    >
      {props.children}
    </HoverCard>
  );
}
