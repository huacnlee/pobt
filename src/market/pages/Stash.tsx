// The stash's special tabs (Currency, Essence, Fragment…) as the game draws them: its own backgrounds and slot frames
// (data/stash-art.ts), each slot with its item and what one of it is worth in the market shown. No account: it is the
// market's prices. POBT Pro adds the player's own stash (`stashPart`): a slot held is bright, with how many and what
// the stack is worth; one that is not is dark and says no price, so the two are told apart at a look.
import { Image, resource, signal, Text, View } from "nsh";
import { type Book, find, itemKey, matches, slotsOf, type Priced, stashArt, type StashFile, type StashSlot, type StashTab } from "../core/stash";
import { engine, marketSource } from "../data/engine";
import { t, tx } from "../data/i18n";
import { fetchSummary, retry } from "../data/market";
import { errorDetail, errorText } from "../data/ninja";
import { allNames, priceBook, shownName, stashFile } from "../data/stash";
import { STASH_ART, STASH_SIDE } from "../data/stash-art";
import { stashPart } from "../../pro/registry";
import { openItem } from "../nav";
import { inUnit, price } from "../ui/format";
import { ItemArt } from "../ui/ItemArt";
import { Page } from "../ui/Page";
import { CurrencyIcon, Price, statPrice } from "../ui/Price";
import { Stat } from "../ui/Stat";
import { Card, ErrorState, Hint, Icon, Input, Row, Select, Skeleton, Switch } from "../../ui";

/** The tab and its page chosen, of each game. */
const chosen = signal<Record<string, { tab: string; page: number }>>({});
/** The least a slot is worth to show in full, in the market's base unit, or a divine; "0": any. */
const least = signal("0");
const LEAST = ["0", "1", "5", "20", "divine"];
/** Only what the stash read holds shows; the player turns it off to see the rest, dark. */
const heldOnly = signal(true);

/** The room the panel beside the tab takes, at least; the tab's smallest and largest scale; the most rows listed. */
const SIDE = 248;
const GAP = 16;
const SMALLEST = 0.6;
const LISTED = 14;

const artOf = () => STASH_ART[marketSource().game];

interface Look {
  /** Its name in the app's language; none: a slot for anything. */
  name?: string;
  row?: Priced;
  /** Below the least value, or not what the search is for. */
  dim: boolean;
  /** How many the stash read holds; none: no stash is read. */
  quantity?: number;
}

/** What a slot's stack is worth: all it holds, or one of it with no stash read. */
const worth = (look: Look) => (look.row ? look.row.chaos * (look.quantity ?? 1) : undefined);

function SlotTip(props: { look: Look; divine: number }) {
  return (
    <Hint>
      <Text class="text-sm font-semibold text-popover-foreground">{props.look.name ?? t("stash.anything")}</Text>
      <If when={props.look.name}>
        <If when={props.look.row} else={<Text class="text-xs text-muted-foreground">{t("stash.noPrice")}</Text>}>
          {(row) => (
            <View class="gap-1">
              <View class="flex-row items-center justify-between gap-6">
                <Text class="text-xs text-muted-foreground">{t("stash.each")}</Text>
                <Price chaos={row().chaos} divine={props.divine} class="text-xs text-popover-foreground" size={14} />
              </View>
              <If when={props.look.quantity}>
                {(n) => (
                  <View class="flex-row items-center justify-between gap-6">
                    <Text class="text-xs text-muted-foreground">{t("stash.stack", { n: n() })}</Text>
                    <Price chaos={row().chaos * n()} divine={props.divine} class="text-xs font-semibold text-popover-foreground" size={14} />
                  </View>
                )}
              </If>
            </View>
          )}
        </If>
        <If when={props.look.quantity === 0}>
          <Text class="text-xs text-muted-foreground">{t("stash.notHeld")}</Text>
        </If>
      </If>
    </Hint>
  );
}

function SlotView(props: { slot: StashSlot; scale: number; look: Look; divine: number; placed: boolean }) {
  const width = () => props.slot.s * props.slot.w * props.scale;
  const height = () => props.slot.s * props.slot.h * props.scale;
  const label = () => {
    const { name, row, quantity } = props.look;
    if (!name) return t("stash.anything");
    const said = quantity === 0 ? t("stash.notHeld") : row ? `${row.borrowed ? "~" : ""}${price(row.chaos, props.divine)}` : t("stash.noPrice");
    return `${name}${quantity ? ` × ${quantity}` : ""} · ${said}`;
  };
  const frame = () => (props.slot.h > props.slot.w ? artOf().tall : (artOf().slots[props.slot.f ?? 0] ?? artOf().slots[0]!));
  const place = () => ({ width: width(), height: height(), ...(props.placed && { position: "absolute" as const, left: props.slot.x * props.scale, top: props.slot.y * props.scale }) });
  const missing = () => props.look.quantity === 0;
  const Frame = () => <Image src={frame()} class="absolute inset-0" style={{ width: width(), height: height(), objectFit: "fill" }} />;
  return (
    <If
      when={props.slot.n}
      else={
        <View style={place()}>
          <Frame />
        </View>
      }
    >
      <View
        role="button"
        class={`group ${props.look.dim ? "opacity-25" : ""}`}
        style={place()}
        accessibilityLabel={label()}
        tooltip={<SlotTip look={props.look} divine={props.divine} />}
        onPress={props.look.row?.id ? () => openItem(props.look.row!.id!, props.look.row!.name) : undefined}
        testID={`slot-${itemKey(props.slot.n!)}`}
      >
        <Frame />
        <If when={!(missing() && heldOnly())}>
          <View class={`absolute inset-0 items-center justify-center ${missing() ? "opacity-20" : ""}`}>
            <ItemArt icon={props.look.row?.icon ?? stashArt(marketSource().game, props.slot.i!)} name={props.look.name ?? props.slot.n!} size={Math.min(width(), height()) * 0.84} />
          </View>
        </If>
        <If when={props.look.quantity}>
          {(n) => (
            <View class="absolute left-0.5 top-0.5 rounded-sm bg-background/75 px-1">
              <Text class="text-[11px] font-semibold tabular-nums text-foreground">{String(n())}</Text>
            </View>
          )}
        </If>
        <If when={!missing() && worth(props.look) !== undefined}>
          <View class="absolute bottom-0.5 right-0.5 rounded-sm bg-background/75 px-0.5">
            <Price chaos={worth(props.look)!} divine={props.divine} class="text-[11px] text-foreground" size={12} />
          </View>
        </If>
        <View class="absolute inset-0 rounded-sm group-hover:bg-primary/15" />
      </View>
    </If>
  );
}

/** The pages of a tab, along its top as the game has them. */
function PageStrip(props: { tab: StashTab; page: number; scale: number; onChange: (page: number) => void }) {
  const art = () => artOf().tabs[props.tab.id]!;
  // above the first slots of the page
  const room = () => Math.min(...props.tab.slots.filter((s) => !s.o).map((s) => s.y)) * props.scale;
  const tall = () => Math.min(40, room() - 10);
  return (
    <View role="tablist" class="absolute left-0 right-0 flex-row items-center justify-center gap-1 px-3" style={{ top: 3, height: room() - 6 }} accessibilityLabel={t("stash.pages")}>
      <Each of={props.tab.pages!.map((id, i) => ({ id, i }))} key={(p) => p.id}>
        {(p) => {
          const on = () => p().i === props.page;
          return (
            <View
              role="tab"
              onPress={() => props.onChange(p().i)}
              accessibilityLabel={tx(`stash.page.${p().id}`)}
              accessibilityState={{ selected: on() }}
              class={`min-w-0 flex-1 flex-row items-center justify-center gap-1.5 rounded-sm border px-1 ${on() ? "border-primary/70 bg-background/80" : "border-border/60 bg-background/50 hover:bg-background/80"}`}
              style={{ height: tall() }}
              testID={`stash-page-${p().id}`}
            >
              <If when={art().icons?.[p().i]}>{(src) => <Image src={src()} style={{ width: tall() - 8, height: tall() - 8, objectFit: "contain" }} />}</If>
              <Text class={`shrink truncate text-xs ${on() ? "font-semibold text-primary" : "text-muted-foreground"}`}>{tx(`stash.page.${p().id}`)}</Text>
            </View>
          );
        }}
      </Each>
    </View>
  );
}

function TabView(props: { tab: StashTab; page: number; scale: number; look: (slot: StashSlot) => Look; divine: number; onPage: (page: number) => void }) {
  const art = () => artOf().tabs[props.tab.id]!;
  const side = () => STASH_SIDE * props.scale;
  const slots = () => slotsOf(props.tab, props.page);
  const keyed = (list: StashSlot[]) => list.map((slot, i) => ({ slot, key: `${props.tab.id}:${props.page}:${i}` }));
  return (
    <View class="shrink-0 gap-3" style={{ width: side() }}>
      <View class="overflow-hidden rounded-(--radius) border border-border" style={{ width: side(), height: side() }} testID={`stash-tab-${props.tab.id}`}>
        <Image src={art().pages[props.page] ?? art().pages[0]!} class="absolute left-0 top-0" style={{ width: side(), height: side(), objectFit: "fill" }} />
        <If when={props.tab.pages}>
          <PageStrip tab={props.tab} page={props.page} scale={props.scale} onChange={props.onPage} />
        </If>
        <Each of={keyed(slots().drawn)} key={(s) => s.key}>
          {(s) => <SlotView slot={s().slot} scale={props.scale} look={props.look(s().slot)} divine={props.divine} placed />}
        </Each>
      </View>
      <If when={slots().apart.length}>
        <View class="gap-2">
          <Text class="text-xs text-muted-foreground">{t("stash.apart")}</Text>
          <View class="flex-row flex-wrap gap-1">
            <Each of={keyed(slots().apart)} key={(s) => s.key}>
              {(s) => <SlotView slot={s().slot} scale={props.scale} look={props.look(s().slot)} divine={props.divine} placed={false} />}
            </Each>
          </View>
        </View>
      </If>
    </View>
  );
}

/** What the tab holds at a look, whatever page shows: what it is worth and its dearest stacks, or, with no stash read,
 * its dearest items. */
function Summary(props: { tab: StashTab; look: (slot: StashSlot) => Look; divine: number }) {
  const all = () => {
    const seen = new Set<string>();
    return props.tab.slots.flatMap((slot) => (slot.n && !seen.has(slot.n) ? (seen.add(slot.n), [{ slot, look: props.look(slot) }]) : []));
  };
  const read = () => all().some((x) => x.look.quantity !== undefined);
  const held = () => all().filter((x) => x.look.quantity);
  const total = () => held().reduce((sum, x) => sum + (worth(x.look) ?? 0), 0);
  const dearest = () =>
    (read() ? held() : all())
      .filter((x) => !x.look.dim && x.look.row)
      .sort((a, b) => worth(b.look)! - worth(a.look)!)
      .slice(0, LISTED);
  return (
    <Card bodyClass="gap-3 p-3">
      <View class="flex-row items-center gap-2">
        <Image src={artOf().tabs[props.tab.id]!.icon} style={{ width: 28, height: 28, objectFit: "contain" }} />
        <Text class="min-w-0 flex-1 truncate text-base font-semibold text-foreground">{tx(`stash.tab.${props.tab.id}`)}</Text>
      </View>
      <If when={read()}>
        <View class="flex-row flex-wrap gap-6" testID="stash-tab-worth">
          <Stat label={t("stash.tabWorth")} value={statPrice(total(), props.divine)} />
          <Stat label={t("stash.kinds")} value={`${held().length} / ${all().length}`} />
        </View>
      </If>
      <View class="gap-1 border-t border-border pt-2">
        <Text class="text-xs font-medium text-muted-foreground">{t(read() ? "stash.dearestHeld" : "stash.dearest")}</Text>
        <Each of={dearest()} key={(x) => x.slot.n!}>
          {(x) => (
            <Row class="-mx-1.5 gap-2 px-1.5 py-0.5" onPress={x().look.row?.id ? () => openItem(x().look.row!.id!, x().look.row!.name) : undefined} label={x().look.name}>
              <ItemArt icon={x().look.row?.icon ?? stashArt(marketSource().game, x().slot.i!)} name={x().look.name!} size={26} />
              <Text class="min-w-0 flex-1 truncate text-sm text-foreground">{x().look.name}</Text>
              <If when={x().look.quantity}>{(n) => <Text class="text-xs tabular-nums text-muted-foreground">{`× ${n()}`}</Text>}</If>
              <Price chaos={worth(x().look)!} divine={props.divine} class="text-sm text-foreground" size={16} />
            </Row>
          )}
        </Each>
        <If when={!dearest().length}>
          <Text class="py-2 text-sm text-muted-foreground">{t(read() ? "stash.noneHeld" : "stash.noneFound")}</Text>
        </If>
      </View>
    </Card>
  );
}

function Tabs(props: { file: StashFile; book: Book; divine: number }) {
  const query = signal("");
  const room = signal(0);
  const game = () => marketSource().game;
  const at = () => chosen()[game()] ?? { tab: props.file.tabs[0]!.id, page: 0 };
  const tab = () => props.file.tabs.find((x) => x.id === at().tab) ?? props.file.tabs[0]!;
  const show = (id: string, page = 0) => chosen.update((all) => ({ ...all, [game()]: { tab: id, page } }));
  const leastTitle = (v: string) => (v === "0" ? t("stash.anyValue") : v === "divine" ? "≥ 1 div" : `≥ ${v} ${inUnit("base") === "exalted" ? "ex" : "c"}`);
  // the panel stands beside the tab where both have room, else under it
  const beside = () => room() >= STASH_SIDE * SMALLEST + GAP + SIDE;
  const scale = () => Math.min(1, Math.max(0.5, ((room() || STASH_SIDE) - (beside() ? GAP + SIDE : 0)) / STASH_SIDE));
  const floor = () => (least() === "divine" ? props.divine : Number(least()));
  const look = (slot: StashSlot): Look => {
    if (!slot.n) return { dim: false };
    const names = allNames(props.file, slot.n);
    const row = find(props.book, names);
    const quantity = stashPart()?.quantity(names) ?? undefined;
    const found = { name: shownName(props.file, slot.n), row, quantity, dim: false };
    const cheap = floor() > 0 && !((worth(found) ?? 0) >= floor());
    return { ...found, dim: cheap || (!!query().trim() && !matches(query().trim(), names)) };
  };
  const read = () => (stashPart()?.quantity([""]) ?? null) !== null;
  const hint = () => t(read() ? "stash.readHint" : "stash.unitHint");
  return (
    <View class="flex-row items-start gap-4">
      <View class="w-44 shrink-0 gap-0.5" testID="stash-tabs">
        <Each of={props.file.tabs} key={(x) => x.id}>
          {(x) => (
            <Row onPress={() => show(x().id)} selected={tab().id === x().id} label={tx(`stash.tab.${x().id}`)} testID={`stash-${x().id}`}>
              <Image src={artOf().tabs[x().id]!.icon} style={{ width: 26, height: 26, objectFit: "contain" }} />
              <Text class={`min-w-0 flex-1 truncate text-sm ${tab().id === x().id ? "text-primary" : "text-foreground"}`}>{tx(`stash.tab.${x().id}`)}</Text>
            </Row>
          )}
        </Each>
      </View>
      <View class="min-w-0 flex-1 gap-3" onLayout={(e) => room.set(e.bounds.size.width)}>
        <View class="flex-row flex-wrap items-center gap-3">
          <Input value={query()} onChange={(v) => query.set(v)} placeholder={t("stash.search")} icon="search" class="w-56" accessibilityLabel={t("stash.search")} testID="stash-search" />
          <If when={read()}>
            <Switch checked={heldOnly()} onChange={(v) => heldOnly.set(v)} label={t("stash.heldOnly")} />
          </If>
          <Select label={t("stash.value")} class="w-36" value={least()} onChange={(v) => least.set(v)} options={LEAST.map((v) => ({ value: v, title: leastTitle(v) }))} />
          <View
            role="image"
            class="h-7 w-7 items-center justify-center"
            accessibilityLabel={hint()}
            tooltip={
              <Hint>
                <Text class="text-xs text-popover-foreground">{hint()}</Text>
              </Hint>
            }
            testID="stash-hint"
          >
            <Icon name="info" size="sm" tone="muted" />
          </View>
        </View>
        <View class={beside() ? "flex-row items-start gap-4" : "gap-4"}>
          <TabView tab={tab()} page={at().page} scale={scale()} look={look} divine={props.divine} onPage={(p) => show(tab().id, p)} />
          <View class={beside() ? "min-w-0 flex-1" : ""}>
            <Summary tab={tab()} look={look} divine={props.divine} />
          </View>
        </View>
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
    <Page art="SanctumVaults"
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
