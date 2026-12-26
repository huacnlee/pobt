// The stash's special tabs (Currency, Essence, Fragment…) laid out as the game lays them out, each slot with its item
// and what one of it is worth in the market shown: what a tab holds is worth picking up, at a look. No account: it is
// the market's prices. POBT Pro adds the player's own stash (`stashPart`: how many each slot holds, and what they are
// worth above the tabs).
import { resource, signal, Text, View } from "nsh";
import { type Book, find, itemKey, matches, slotsOf, type Priced, stashArt, type StashFile, type StashSlot, type StashTab } from "../core/stash";
import { engine, marketSource } from "../data/engine";
import { t, tx } from "../data/i18n";
import { fetchSummary, retry } from "../data/market";
import { errorDetail, errorText } from "../data/ninja";
import { allNames, priceBook, shownName, stashFile } from "../data/stash";
import { stashPart } from "../../pro/registry";
import { openItem } from "../nav";
import { inUnit, price } from "../ui/format";
import { ItemArt } from "../ui/ItemArt";
import { Page } from "../ui/Page";
import { CurrencyIcon, Price } from "../ui/Price";
import { Card, ErrorState, Icon, Input, Row, Segmented, Select, Skeleton, TooltipBubble } from "../../ui";

/** The tab and its page chosen, of each game. */
const chosen = signal<Record<string, { tab: string; page: number }>>({});
/** The least a slot is worth to show in full, in the market's base unit, or a divine; "0": any. */
const least = signal("0");
const LEAST = ["0", "1", "5", "20", "divine"];

/** The frame of a slot by the game's style of it (StashSlot.f). */
const FRAME = ["border-border", "border-border border-dashed", "border-primary/40", "border-primary"];

interface Look {
  /** Its name in the app's language; none: a slot for anything. */
  name?: string;
  row?: Priced;
  /** Below the least value, or not what the search is for. */
  dim: boolean;
  quantity?: number;
}

function SlotView(props: { slot: StashSlot; scale: number; look: Look; divine: number; placed: boolean }) {
  const width = () => props.slot.s * props.slot.w * props.scale;
  const height = () => props.slot.s * props.slot.h * props.scale;
  const inner = () => Math.max(18, Math.min(width(), height()) - 22);
  const label = () => {
    const { name, row, quantity } = props.look;
    if (!name) return t("stash.anything");
    const said = row ? `${row.borrowed ? "~" : ""}${price(row.chaos, props.divine)}` : t("stash.noPrice");
    return `${name}${quantity ? ` × ${quantity}` : ""} · ${said}`;
  };
  const frame = () => `items-center overflow-hidden rounded-(--radius-sm) border ${FRAME[props.slot.f ?? 0]} bg-muted/40 ${props.look.dim ? "opacity-30" : ""}`;
  const place = () => ({
    width: width() - 4,
    height: height() - 4,
    ...(props.placed && { position: "absolute" as const, left: props.slot.x * props.scale + 2, top: props.slot.y * props.scale + 2 }),
  });
  return (
    <If when={props.slot.n} else={<View class={frame()} style={place()} />}>
      <View
        role="button"
        class={`${frame()} ${props.look.row?.id ? "hover:bg-accent" : ""}`}
        style={place()}
        accessibilityLabel={label()}
        tooltip={<TooltipBubble text={label()} />}
        onPress={props.look.row?.id ? () => openItem(props.look.row!.id!, props.look.row!.name) : undefined}
        testID={`slot-${itemKey(props.slot.n!)}`}
      >
        <View class="flex-1 items-center justify-center">
          <ItemArt icon={props.look.row?.icon ?? stashArt(marketSource().game, props.slot.i!)} name={props.look.name ?? props.slot.n!} size={inner()} />
        </View>
        <If when={props.look.quantity !== undefined}>
          <Text class="absolute left-0.5 top-0 text-[11px] font-semibold tabular-nums text-foreground">{String(props.look.quantity)}</Text>
        </If>
        <View class="h-4 flex-row items-center self-end px-0.5">
          <If when={props.look.row} else={<Icon name="triangle-alert" size="xs" tone="warning" />}>
            {(row) => <Price chaos={row().chaos} divine={props.divine} class={`text-[11px] ${row().chaos < 1 ? "text-muted-foreground" : "text-foreground"}`} size={12} />}
          </If>
        </View>
      </View>
    </If>
  );
}

function TabView(props: { tab: StashTab; page: number; file: StashFile; book: Book; divine: number; query: string }) {
  const room = signal(0);
  // as large as the page is wide, up to the game's own size
  const scale = () => Math.min(1, Math.max(0.6, (room() || props.tab.width) / props.tab.width));
  const floor = () => (least() === "divine" ? props.divine : Number(least()));
  const slots = () => slotsOf(props.tab, props.page);
  const look = (slot: StashSlot): Look => {
    if (!slot.n) return { dim: false };
    const all = allNames(props.file, slot.n);
    const row = find(props.book, all);
    const quantity = stashPart()?.quantity(all) ?? undefined;
    const cheap = floor() > 0 && !(row && row.chaos >= floor());
    return { name: shownName(props.file, slot.n), row, quantity, dim: cheap || quantity === 0 || (!!props.query.trim() && !matches(props.query.trim(), all)) };
  };
  const keyed = (list: StashSlot[]) => list.map((slot, i) => ({ slot, key: `${props.tab.id}:${props.page}:${i}` }));
  return (
    <View class="gap-4" onLayout={(e) => room.set(e.bounds.size.width)}>
      <View style={{ width: props.tab.width * scale(), height: props.tab.height * scale() }} testID={`stash-tab-${props.tab.id}`}>
        <Each of={keyed(slots().drawn)} key={(s) => s.key}>
          {(s) => <SlotView slot={s().slot} scale={scale()} look={look(s().slot)} divine={props.divine} placed />}
        </Each>
      </View>
      <If when={slots().apart.length}>
        <View class="gap-2">
          <Text class="text-xs text-muted-foreground">{t("stash.apart")}</Text>
          <View class="flex-row flex-wrap gap-1">
            <Each of={keyed(slots().apart)} key={(s) => s.key}>
              {(s) => <SlotView slot={s().slot} scale={scale()} look={look(s().slot)} divine={props.divine} placed={false} />}
            </Each>
          </View>
        </View>
      </If>
    </View>
  );
}

function Tabs(props: { file: StashFile; book: Book; divine: number }) {
  const query = signal("");
  const game = () => marketSource().game;
  const at = () => chosen()[game()] ?? { tab: props.file.tabs[0]!.id, page: 0 };
  const tab = () => props.file.tabs.find((x) => x.id === at().tab) ?? props.file.tabs[0]!;
  const show = (id: string, page = 0) => chosen.update((all) => ({ ...all, [game()]: { tab: id, page } }));
  const first = (x: StashTab) => x.slots.find((s) => s.i)?.i;
  const leastTitle = (v: string) => (v === "0" ? t("stash.anyValue") : v === "divine" ? "≥ 1 div" : `≥ ${v} ${inUnit("base") === "exalted" ? "ex" : "c"}`);
  return (
    <View class="flex-row items-start gap-4">
      <View class="w-44 shrink-0 gap-0.5" testID="stash-tabs">
        <Each of={props.file.tabs} key={(x) => x.id}>
          {(x) => (
            <Row onPress={() => show(x().id)} selected={tab().id === x().id} label={tx(`stash.tab.${x().id}`)} testID={`stash-${x().id}`}>
              <ItemArt icon={first(x()) && stashArt(game(), first(x())!)} name={x().id} size={20} />
              <Text class={`min-w-0 flex-1 truncate text-sm ${tab().id === x().id ? "text-primary" : "text-foreground"}`}>{tx(`stash.tab.${x().id}`)}</Text>
            </Row>
          )}
        </Each>
      </View>
      <View class="min-w-0 flex-1 gap-3">
        <View class="flex-row items-center gap-3">
          <Input value={query()} onChange={(v) => query.set(v)} placeholder={t("stash.search")} icon="search" class="min-w-0 flex-1" accessibilityLabel={t("stash.search")} testID="stash-search" />
          <Select label={t("stash.value")} class="w-36" value={least()} onChange={(v) => least.set(v)} options={LEAST.map((v) => ({ value: v, title: leastTitle(v) }))} />
        </View>
        <If when={tab().pages}>
          {(pages) => (
            <Segmented
              label={t("stash.pages")}
              items={pages().map((p, i) => ({ value: String(i), label: tx(`stash.page.${p}`), testID: `stash-page-${p}` }))}
              value={String(at().page)}
              onChange={(v) => show(tab().id, Number(v))}
            />
          )}
        </If>
        <Card bodyClass="p-3">
          <TabView tab={tab()} page={at().page} file={props.file} book={props.book} divine={props.divine} query={query()} />
        </Card>
      </View>
    </View>
  );
}

export function Stash() {
  const file = resource(
    () => marketSource().game,
    (game) => stashFile(game),
  );
  const book = resource(
    () => `${marketSource().key} ${engine.version()}`,
    async () => ({ book: await priceBook(), divine: (await fetchSummary()).divine }),
  );
  return (
    <Page
      title={t("stash.title")}
      subtitle={t("stash.subtitle")}
      actions={
        <If when={book()?.divine}>
          <View class="flex-row items-center gap-1" accessibilityLabel={`1 div = ${price(book()!.divine)}`}>
            <Text class="text-xs text-muted-foreground">1</Text>
            <CurrencyIcon id="divine" size={16} />
            <Text class="text-xs text-muted-foreground">=</Text>
            <Price chaos={book()!.divine} unit="base" class="text-xs text-muted-foreground" size={16} />
          </View>
        </If>
      }
      testID="page-stash"
    >
      {stashPart()?.render()}
      <If when={!book.error()} else={<ErrorState message={errorText(book.error())} detail={errorDetail(book.error())} onRetry={() => retry(book)} />}>
        <If when={file() && book()} else={<Skeleton class="h-96 w-full" />}>
          <Tabs file={file()!} book={book()!.book} divine={book()!.divine} />
        </If>
      </If>
    </Page>
  );
}
