// The price check's page (a section of the Market tab: 查价) and its window, laid out and behaving as Awakened PoE
// Trade's (MIT). The page: how to check (the hotkey, its keys, watching the clipboard) and the item checked last as
// the window shows it. The window: one dense column over the game, the game's height beside the panel the item was in
// (its place kept once the player moves it): the item's name and base, the search's filters as small buttons (its
// name or base, links, item level, quality, corrupted, the mods shown or hidden) and the mods a line each with their
// least and most; a bar with how many the site matched, online only, the currency prices are asked in and the search
// on the trade site; then the listings a row each (price, item level, quality, seller, how long ago) or the bulk
// exchange's offers (what one costs, pay / get, stock, fulfil, how long ago) with what the copied stack and a full one
// are worth. Nothing but Search (or Enter) asks the site, the trade site's limits being few: a unique, a currency or
// a card is searched once as it opens; an item with mods to choose waits for Search. It closes as Awakened PoE Trade's
// does: the pointer moving away from the item without the hotkey's modifier held, leaving the window it went into,
// another window taking the keyboard (a click in the game), Escape, the trade site opened.
import { effect, type JSX, openUrl, Scroll, signal, Storage, Text, untracked, View } from "nsh";
import { displays, Window, type WindowRef } from "nsh/desktop";
import { Pob } from "pobt/native";
import { appGame } from "../app-settings";
import { Badge, Button, Card, Checkbox, Empty, IconButton, Input, NumberField, Select, Spinner, Switch } from "../ui";
import { t, tx } from "../market/data/i18n";
import { Page } from "../market/ui/Page";
import { trim } from "../market/ui/format";
import { realmNameOf } from "../editor/market-realm";
import { ageOf, listingRows, offerRows, offerSides, stackValue } from "./core/listing";
import { type PriceFilters, priceOptions, type Range, rollFloor } from "./core/price";
import type { ModFilter } from "./core/stats";
import { follow, placement, type Point, type Rect, rectToPoints, type ScreenDisplay, toPoints } from "./core/window";
import {
  type Checked,
  changePriceSettings,
  copyBlocked,
  exchangeAgain,
  hotkeyTaken,
  lastShown,
  latest,
  notice,
  priceSettings,
  searchAgain,
  startPriceCheck,
} from "./store";

/** A currency of the trade site (its id: "divine") in the player's words: 神圣石, Divine Orb. */
const currencyName = (id: string) => {
  const name = tx(`price.currency.${id}`);
  return name.endsWith(`price.currency.${id}`) ? id : name;
};

/** How long ago `indexed` (ISO) was, in the player's words: "3 分钟前". */
const agoText = (indexed: string) => {
  const age = ageOf(indexed, Date.now());
  return age ? tx(`price.ago.${age.unit}`, { n: age.n }) : "—";
};

/** A price: its amount, then its currency by name, apart. */
function Amount(props: { amount: number; currency: string }) {
  return (
    <View class="min-w-0 flex-row items-baseline gap-1">
      <Text class="font-mono text-xs font-semibold tabular-nums text-primary">{trim(props.amount)}</Text>
      <Text class="shrink truncate text-xs text-foreground">{currencyName(props.currency)}</Text>
    </View>
  );
}

/** The item checked, in two lines: its name in its rarity's colour and its base; its rarity, levels, corrupted. */
function ItemHeader(props: { c: Checked }) {
  const i = () => props.c.item;
  const tone = () => (["normal", "magic", "rare", "unique"].includes(i().rarity) ? `text-rarity-${i().rarity}` : "text-foreground");
  const facts = () =>
    [
      tx(`price.rarity.${i().rarity}`),
      i().gemLevel ? t("price.gem", { level: i().gemLevel!, quality: i().quality ?? 0 }) : "",
      i().itemLevel ? t("price.itemLevel", { level: i().itemLevel! }) : "",
    ]
      .filter(Boolean)
      .join(" · ");
  return (
    <View class="gap-px">
      <View class="flex-row flex-wrap items-baseline gap-x-1.5">
        <Text class={`text-sm font-semibold ${tone()}`}>{i().name}</Text>
        <If when={i().base !== i().name}>
          <Text class="text-xs text-foreground">{i().base}</Text>
        </If>
      </View>
      <View class="flex-row flex-wrap items-baseline gap-x-1.5">
        <Text class="text-xs text-muted-foreground">{facts()}</Text>
        <If when={i().corrupted}>
          <Text class="text-xs text-destructive">{t("price.corrupted")}</Text>
        </If>
      </View>
    </View>
  );
}

const CHIP = "h-5 flex-row items-center gap-1 rounded-sm border";
const chipTone = (on: boolean) => (on ? "border-primary/70 bg-primary/15" : "border-border bg-foreground/5");

/** A filter turned on and off (Awakened PoE Trade's logical button): bordered while on. */
function Chip(props: { label: string; on: boolean; onPress: () => void }) {
  return (
    <View
      role="checkbox"
      accessibilityLabel={props.label}
      accessibilityState={{ checked: props.on }}
      onPress={props.onPress}
      class={`${CHIP} select-none px-1.5 hover:bg-foreground/10 ${chipTone(props.on)}`}
    >
      <Text class={`text-xs ${props.on ? "text-foreground" : "text-muted-foreground"}`}>{props.label}</Text>
    </View>
  );
}

/** A chip's name, turning its filter on and off. */
function ChipName(props: { label: string; on: boolean; onPress: () => void }) {
  return (
    <View role="checkbox" accessibilityLabel={props.label} accessibilityState={{ checked: props.on }} onPress={props.onPress} class="h-full select-none justify-center pl-1.5">
      <Text class={`text-xs ${props.on ? "text-foreground" : "text-muted-foreground"}`}>{props.label}</Text>
    </View>
  );
}

/** A number filter (Awakened PoE Trade's numeric button): its name turning it on and off, then its least; a value typed
 * turns it on, Enter searches. */
function NumberChip(props: { label: string; r: Range; onChange: (r: Range) => void; onSubmit: () => void }) {
  return (
    <View class={`${CHIP} pr-px ${chipTone(props.r.on)}`}>
      <ChipName label={props.label} on={props.r.on} onPress={() => props.onChange({ ...props.r, on: !props.r.on })} />
      <NumberField
        compact
        label={`${props.label} ${t("price.min")}`}
        placeholder={t("price.min")}
        value={props.r.min}
        onChange={(min) => props.onChange({ ...props.r, min, on: true })}
        onSubmit={props.onSubmit}
        class="h-4 w-11 border-0"
      />
    </View>
  );
}

/** A filter of a count of 1 to 6 (links, sockets): its name turning it on and off, and the least asked, picked. */
function CountChip(props: { label: string; r: Range; onChange: (r: Range) => void }) {
  return (
    <View class={`${CHIP} pr-px ${chipTone(props.r.on)}`}>
      <ChipName label={props.label} on={props.r.on} onPress={() => props.onChange({ ...props.r, on: !props.r.on })} />
      <View role="radiogroup" accessibilityLabel={`${props.label} ${t("price.min")}`} class="flex-row">
        <Each of={[1, 2, 3, 4, 5, 6]}>
          {(n) => {
            const on = () => props.r.min === n();
            return (
              <View
                role="radio"
                accessibilityLabel={`${props.label} ${n()}`}
                accessibilityState={{ checked: on() }}
                onPress={() => props.onChange({ ...props.r, min: n(), on: true })}
                class={`h-4 w-4 select-none items-center justify-center rounded-sm ${on() ? "bg-primary/30" : "hover:bg-foreground/10"}`}
              >
                <Text class={`text-xs tabular-nums ${on() ? "font-medium text-primary" : "text-muted-foreground"}`}>{String(n())}</Text>
              </View>
            );
          }}
        </Each>
      </View>
    </View>
  );
}

/** A mod of the item as a filter (Awakened PoE Trade's modifier row), one line: ticked or not, its kind and line
 * (wrapped only when it must be), its least and most; a box left empty takes the roll's default once it is entered,
 * Enter searches. */
function ModRow(props: { m: ModFilter; onChange: (m: ModFilter) => void; onSubmit: () => void }) {
  const m = () => props.m;
  const kind = () => {
    if (m().type === "explicit") return "";
    const k = tx(`price.modType.${m().type}`);
    return k.endsWith(`price.modType.${m().type}`) ? "" : `${k} `;
  };
  return (
    <View class="flex-row items-center gap-1.5 border-b border-border/40 py-0.5">
      <Checkbox label={m().text} hideLabel checked={m().on} onChange={(on: boolean) => props.onChange({ ...m(), on })} />
      <Text class={`min-w-0 flex-1 select-none text-xs leading-tight ${m().on ? "text-foreground" : "text-muted-foreground"}`} onPress={() => props.onChange({ ...m(), on: !m().on })}>
        {`${kind()}${m().text}`}
      </Text>
      <If when={m().value !== null}>
        <View class="flex-row gap-px">
          <NumberField
            compact
            label={`${m().text} ${t("price.min")}`}
            placeholder={t("price.min")}
            value={m().min}
            onFocus={() => m().min === null && m().value !== null && props.onChange({ ...m(), min: rollFloor(m().value!), on: true })}
            onChange={(min) => props.onChange({ ...m(), min, on: true })}
            onSubmit={props.onSubmit}
            class="w-12"
          />
          <NumberField
            compact
            label={`${m().text} ${t("price.max")}`}
            placeholder={t("price.max")}
            value={m().max}
            onFocus={() => m().max === null && m().value !== null && props.onChange({ ...m(), max: m().value, on: true })}
            onChange={(max) => props.onChange({ ...m(), max, on: true })}
            onSubmit={props.onSubmit}
            class="w-12"
          />
        </View>
      </If>
    </View>
  );
}

/** The search's filters, as Awakened PoE Trade's filter block: a wrapping row of small buttons (its name or base,
 * links, item level, gem level, quality, corrupted, how many mods are asked: it shows or hides them), then the mods a
 * line each. */
function Filters(props: { c: Checked; f: PriceFilters; set: (change: Partial<PriceFilters>) => void; onSubmit: () => void }) {
  const item = () => props.c.item;
  const f = () => props.f;
  const modsShown = signal(item().rarity !== "unique");
  const asked = () => f().mods.filter((m) => m.on).length;
  return (
    <View class="gap-1">
      <View class="flex-row flex-wrap items-center gap-1">
        <If when={item().rarity === "unique"}>
          <Chip label={t("price.byName")} on={f().byName} onPress={() => props.set({ byName: !f().byName })} />
        </If>
        <Chip label={t("price.byBase")} on={f().byBase} onPress={() => props.set({ byBase: !f().byBase })} />
        <If when={item().links}>
          <CountChip label={t("price.links")} r={f().links} onChange={(links) => props.set({ links })} />
        </If>
        <If when={item().sockets}>
          <CountChip label={t("price.sockets")} r={f().sockets} onChange={(sockets) => props.set({ sockets })} />
        </If>
        <If when={item().itemLevel}>
          <NumberChip label={t("price.itemLevelFilter")} r={f().itemLevel} onChange={(itemLevel) => props.set({ itemLevel })} onSubmit={props.onSubmit} />
        </If>
        <If when={item().gemLevel}>
          <NumberChip label={t("price.gemLevel")} r={f().gemLevel} onChange={(gemLevel) => props.set({ gemLevel })} onSubmit={props.onSubmit} />
        </If>
        <If when={item().quality}>
          <NumberChip label={t("price.quality")} r={f().quality} onChange={(quality) => props.set({ quality })} onSubmit={props.onSubmit} />
        </If>
        <Chip
          label={item().corrupted ? t("price.corrupted") : t("price.notCorrupted")}
          on={f().corrupted.on}
          onPress={() => props.set({ corrupted: { ...f().corrupted, on: !f().corrupted.on } })}
        />
        <If when={f().mods.length}>
          <Chip label={asked() ? t("price.mods", { on: asked(), count: f().mods.length }) : t("price.modsNone")} on={modsShown()} onPress={() => modsShown.set(!modsShown())} />
        </If>
      </View>
      <If when={modsShown() && f().mods.length}>
        <View class="border-t border-border/40">
          <Each of={f().mods} key={(m) => m.id}>
            {(m) => <ModRow m={m()} onSubmit={props.onSubmit} onChange={(next) => props.set({ mods: f().mods.map((x) => (x.id === next.id ? next : x)) })} />}
          </Each>
        </View>
      </If>
    </View>
  );
}

/** A table's head cell. */
const Head = (props: { label: string; class: string }) => <Text class={`text-xs text-muted-foreground ${props.class}`}>{props.label}</Text>;
const ROW = "h-5 flex-row items-center gap-1.5 px-1";
const stripe = (i: number) => (i % 2 ? "bg-foreground/5" : "");

/** A search's listings a row each, cheapest first (Awakened PoE Trade's result table): price, item level and quality
 * when the site gave them, the seller, how long ago it was listed; under them, what the stack copied is worth at the
 * cheapest when it stacks. */
function ListingTable(props: { c: Checked }) {
  const rows = () => listingRows(props.c.listings);
  const ilvl = () => rows().some((r) => r.itemLevel !== undefined);
  const quality = () => rows().some((r) => r.quality !== undefined);
  const worth = () => {
    const best = rows()[0];
    return best && (props.c.item.stack > 1 || (props.c.item.stackMax ?? 0) > 1) ? { ...stackValue(best.amount, props.c.item.stack, props.c.item.stackMax), currency: best.currency } : null;
  };
  return (
    <View>
      <View class={`${ROW} border-b border-border`}>
        <Head label={t("price.price")} class="flex-1" />
        <If when={ilvl()}>
          <Head label={t("price.itemLevelColumn")} class="w-8 text-right" />
        </If>
        <If when={quality()}>
          <Head label={t("price.quality")} class="w-9 text-right" />
        </If>
        <Head label={t("price.seller")} class="w-24" />
        <Head label={t("price.listed")} class="w-16 text-right" />
      </View>
      <Each of={rows()} key="index">
        {(r, i) => (
          <View class={`${ROW} ${stripe(i())}`}>
            <View class="min-w-0 flex-1 flex-row items-center gap-1">
              <Amount amount={r().amount} currency={r().currency} />
              <If when={r().times > 1}>
                <Text class="rounded-sm bg-foreground/15 px-0.5 text-xs tabular-nums text-foreground">{`× ${r().times}`}</Text>
              </If>
            </View>
            <If when={ilvl()}>
              <Text class="w-8 text-right text-xs tabular-nums text-foreground">{r().itemLevel === undefined ? "—" : String(r().itemLevel)}</Text>
            </If>
            <If when={quality()}>
              <Text class="w-9 text-right text-xs tabular-nums text-foreground">{r().quality ? `${r().quality}%` : "—"}</Text>
            </If>
            <Text class="w-24 truncate text-xs text-muted-foreground">{r().seller}</Text>
            <Text class="w-16 text-right text-xs tabular-nums text-foreground">{agoText(r().indexed)}</Text>
          </View>
        )}
      </Each>
      <If when={worth()}>{(w) => <Worth have={w().have} stack={w().stack} currency={w().currency} />}</If>
    </View>
  );
}

/** What the stack copied and a full stack are worth (Awakened PoE Trade's stack value). */
function Worth(props: { have: { amount: number; total: number }; stack: { amount: number; total: number } | null; currency: string }) {
  return (
    <View class="mt-1 flex-row flex-wrap gap-x-4 rounded-sm border border-dashed border-border px-1.5 py-0.5">
      <Text class="text-xs tabular-nums text-foreground">{`${t("price.youHave")} × ${trim(props.have.amount)} → ${trim(props.have.total)} ${currencyName(props.currency)}`}</Text>
      <If when={props.stack}>
        {(s) => <Text class="text-xs tabular-nums text-foreground">{`${t("price.stack")} × ${trim(s().amount)} → ${trim(s().total)} ${currencyName(props.currency)}`}</Text>}
      </If>
    </View>
  );
}

/** The bulk exchange's offers of one currency, cheapest for one first (Awakened PoE Trade's bulk table): what one
 * costs, what is paid for how many, the seller's stock, how many times the bulk can be bought, how long ago; then what
 * the stack copied and a full stack are worth at the cheapest. */
function OfferTable(props: { c: Checked; have: string }) {
  const rows = () => offerRows(props.c.offers, props.have);
  const worth = () => {
    const best = rows()[0];
    return best ? stackValue(best.each, props.c.item.stack, props.c.item.stackMax) : null;
  };
  return (
    <View>
      <View class={`${ROW} border-b border-border`}>
        <Head label={t("price.each", { currency: currencyName(props.have) })} class="flex-1" />
        <Head label={t("price.payGet")} class="w-20 text-right" />
        <Head label={t("price.stock")} class="w-10 text-right" />
        <Head label={t("price.fulfill")} class="w-10 text-right" />
        <Head label={t("price.listed")} class="w-16 text-right" />
      </View>
      <Each of={rows()} key="index">
        {(r, i) => (
          <View class={`${ROW} ${stripe(i())}`}>
            <Text class="flex-1 font-mono text-xs font-semibold tabular-nums text-primary">{trim(r().each)}</Text>
            <Text class="w-20 text-right text-xs tabular-nums text-foreground">{`${trim(r().pay)} / ${trim(r().get)}`}</Text>
            <Text class="w-10 text-right text-xs tabular-nums text-foreground">{trim(r().stock)}</Text>
            <Text class={`w-10 text-right text-xs tabular-nums ${r().fulfill ? "text-foreground" : "text-warning"}`}>{String(r().fulfill)}</Text>
            <Text class="w-16 text-right text-xs tabular-nums text-foreground">{agoText(r().indexed)}</Text>
          </View>
        )}
      </Each>
      <If when={worth()}>{(w) => <Worth have={w().have} stack={w().stack} currency={props.have} />}</If>
    </View>
  );
}

/** The bulk exchange's answer: its offers by the currency they ask, the one the player chose last (else the most
 * offered) shown, the others a press away. */
function Offers(props: { c: Checked }) {
  const sides = () => offerSides(props.c.offers);
  const have = () => sides().find((s) => s.have === priceSettings().bulkHave)?.have ?? sides()[0]?.have ?? null;
  return (
    <View class="gap-1">
      <If when={sides().length > 1}>
        <View class="flex-row flex-wrap gap-1">
          <Each of={sides()} key={(s) => s.have}>
            {(s) => <Chip label={`${currencyName(s().have)} · ${s().count}`} on={s().have === have()} onPress={() => changePriceSettings({ bulkHave: s().have })} />}
          </Each>
        </View>
      </If>
      <If when={have()}>{(h) => <OfferTable c={props.c} have={h()} />}</If>
    </View>
  );
}

/** An item checked as Awakened PoE Trade shows it: its header, its search's filters, a bar of what the site matched and
 * the search's own choices, then what the site answered. A choice changed waits for Search; `onTrade`: the trade site
 * opened. */
function CheckedView(props: { c: Checked; onTrade?: () => void }) {
  const c = () => props.c;
  const draft = signal<PriceFilters | null>(props.c.filters);
  const bulkOnline = signal(props.c.bulkOnline);
  // the item's search as it was last asked
  effect(() => {
    const kept = props.c.filters;
    const online = props.c.bulkOnline;
    untracked(() => {
      draft.set(kept);
      bulkOnline.set(online);
    });
  });
  const changed = () => (c().filters ? !!draft() && JSON.stringify(draft()) !== JSON.stringify(c().filters) : bulkOnline() !== c().bulkOnline);
  const waiting = () => !c().asked || changed();
  const search = () => {
    if (c().busy) return;
    if (c().filters) void searchAgain(c().at, draft()!);
    else void exchangeAgain(c().at, bulkOnline());
  };
  const online = () => (c().filters ? (draft()?.online ?? true) : bulkOnline());
  const toggleOnline = () => (c().filters ? draft.set({ ...draft()!, online: !draft()!.online }) : bulkOnline.set(!bulkOnline()));
  const options = priceOptions(appGame()).map((o) => ({ value: o || "any", title: tx(`price.priceOption.${o || "any"}`) }));
  return (
    <View class="gap-1.5">
      <ItemHeader c={c()} />
      <If when={draft()}>{(f) => <Filters c={c()} f={f()} set={(change) => draft.set({ ...f(), ...change })} onSubmit={search} />}</If>
      <View class="h-5 flex-row items-center gap-1.5">
        <Text class="text-xs text-muted-foreground">{t("price.matched")}</Text>
        <Text class="text-xs font-semibold tabular-nums text-foreground">{c().busy || waiting() || c().error ? "…" : String(c().total)}</Text>
        <Chip label={t("price.online")} on={online()} onPress={toggleOnline} />
        <If when={draft()}>
          {(f) => (
            <Select
              compact
              label={t("price.priceIn")}
              options={options}
              value={f().currency || "any"}
              onChange={(v) => draft.set({ ...f(), currency: v === "any" ? "" : v })}
              class="w-24"
            />
          )}
        </If>
        <View class="flex-1" />
        <If when={c().tradeUrl && !waiting() && !c().busy}>
          <Text
            role="link"
            accessibilityLabel={t("price.tradeHint")}
            class="select-none text-xs text-primary hover:underline"
            onPress={() => {
              openUrl(c().tradeUrl!);
              props.onTrade?.();
            }}
          >
            {`${t("price.trade")} ↗`}
          </Text>
        </If>
      </View>
      <If when={!c().busy} else={<Spinner size="sm" />}>
        <If
          when={!waiting()}
          else={
            <View class="flex-row items-center gap-2">
              <Button label={t("price.search")} size="sm" variant="primary" onPress={search} />
              <If when={!c().asked && c().filters?.mods.length}>
                <Text class="flex-1 text-xs text-muted-foreground">{t("price.choose")}</Text>
              </If>
            </View>
          }
        >
          <If
            when={!c().error}
            else={
              <View class="flex-row items-center gap-2">
                <Text class="flex-1 text-xs text-destructive">{t("price.failed", { error: c().error! })}</Text>
                <Button label={t("price.retry")} size="sm" onPress={search} />
              </View>
            }
          >
            <If when={c().listings.length || c().offers.length} else={<Text class="text-xs text-muted-foreground">{t("price.noListings")}</Text>}>
              <If when={c().filters} else={<Offers c={c()} />}>
                <ListingTable c={c()} />
              </If>
            </If>
          </If>
        </If>
      </If>
    </View>
  );
}

/** A view of its own for each item: its filters' state starts anew. */
function ItemView(props: { c: Checked; onTrade?: () => void }) {
  return (
    <Each of={[props.c]} key={(v) => v.at}>
      {(v) => <CheckedView c={v()} onTrade={props.onTrade} />}
    </Each>
  );
}

const PLACE_KEY = "pricecheck.window";
/** Where the player put the window, once they moved or sized it: it opens there since. */
let kept: Rect | null = null;

const parse = <T,>(json: string): T | null => {
  try {
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
};

const screens = (): ScreenDisplay[] => displays().map((d) => ({ bounds: { ...d.bounds.origin, ...d.bounds.size }, scaleFactor: d.scaleFactor }));

/** The pointer in points, and the hotkey's modifier held or not. */
function pointerNow(): { at: Point; ctrl: boolean; alt: boolean } | null {
  const p = parse<{ x: number; y: number; ctrl: boolean; alt: boolean } | null>(Pob.pricePointer());
  return p ? { at: toPoints(p, screens()), ctrl: p.ctrl, alt: p.alt } : null;
}

/** Where the window opens for an item checked at `from`: beside the game's panel on its side (the primary display's
 * when no game runs), or where the player put it. */
function opening(from: Point | null): Rect {
  if (kept) return kept;
  const area = parse<Rect | null>(Pob.priceGameArea());
  const primary = displays().find((d) => d.primary) ?? displays()[0];
  const game = area ? rectToPoints(area, screens()) : primary ? { ...primary.visibleBounds.origin, ...primary.visibleBounds.size } : { x: 0, y: 0, width: 1280, height: 720 };
  return placement(game, from ?? { x: game.x, y: game.y });
}

/** The window of the item checked last, over the game: its filters and what the site answered (or a notice). */
export function PriceWindow(): JSX.Element {
  let win: WindowRef | null = null;
  let tick: ReturnType<typeof setInterval> | null = null;
  /** Where the item shown was checked (points), and its key. */
  let from: Point | null = null;
  let shown: number | null = null;
  let placed: Rect | null = null;
  void Storage.getItem(PLACE_KEY)
    .then((json) => (kept = json ? parse<Rect>(json) : null))
    .catch(() => {});
  const close = () => {
    lastShown.set(null);
    notice.set(null);
  };
  const stop = () => {
    if (tick) clearInterval(tick);
    tick = null;
  };
  // Awakened PoE Trade's: the hotkey's modifier held keeps it open while the pointer goes to it
  const held = (p: { ctrl: boolean; alt: boolean }) => {
    const keys = priceSettings().shortcut;
    return keys.includes("alt") && !keys.includes("ctrl") ? p.alt : p.ctrl;
  };
  const follows = () => {
    const state = win?.state();
    const p = pointerNow();
    if (!win || !state || !p || !from) return;
    const bounds = { ...state.bounds.origin, ...state.bounds.size };
    const what = follow(from, p.at, held(p), bounds, state.focused);
    if (what === "close") close();
    else if (what === "focus") win.focus();
  };
  effect(() => {
    const c = lastShown();
    const said = notice();
    untracked(() => {
      if (!c && !said) {
        stop();
        win?.close();
        win = null;
        shown = null;
        return;
      }
      const key = c ? c.at : -1;
      if (key !== shown) {
        shown = key;
        from = pointerNow()?.at ?? null;
      }
      if (win) return;
      placed = opening(from);
      let focused = false;
      win = Window.open(
        () => (
          <View class="flex-1 rounded-(--radius) border border-trim-hi/50 bg-background" desktop={{ windowDrag: true }}>
            <View class="h-6 flex-row items-center gap-1.5 border-b border-border bg-card pl-2 pr-0.5">
              <Text class="font-display text-xs tracking-widest text-primary">{t("price.title")}</Text>
              <Text class="flex-1 truncate text-xs text-muted-foreground">{lastShown() ? [realmNameOf(lastShown()!.realm || "pc"), lastShown()!.league].filter(Boolean).join(" · ") : ""}</Text>
              <IconButton icon="x" size="sm" label={t("price.close")} onPress={close} />
            </View>
            <If when={lastShown()} else={<Text class="p-2 text-xs text-warning">{notice() ?? ""}</Text>}>
              {(x) => (
                <Scroll class="flex-1" contentClass="p-1.5" scrollbar>
                  <View selectable>
                    <ItemView c={x()} onTrade={close} />
                  </View>
                </Scroll>
              )}
            </If>
          </View>
        ),
        {
          id: "price-check",
          kind: "panel",
          title: "POBT",
          defaultPosition: { x: placed.x, y: placed.y },
          defaultSize: { width: placed.width, height: placed.height },
          level: "floating",
          frame: "none",
          transparent: true,
          shadow: false,
          taskbar: false,
          // its numbers are typed in: it takes the keyboard when the pointer goes into it or it is clicked, not when it
          // opens over the game
          focusable: true,
          activate: false,
          closeOnEscape: true,
        },
      );
      win.on("close", () => {
        stop();
        win = null;
        if (lastShown() || notice()) close();
      });
      // another window took the keyboard (a click in the game, the browser): it closes
      win.on("focusChange", ({ focused: now }) => {
        if (focused && !now) close();
        focused = now;
      });
      // moved or sized by the player: it opens there since
      win.on("boundsChange", ({ bounds }) => {
        const r = { ...bounds.origin, ...bounds.size };
        if (placed && Math.max(Math.abs(r.x - placed.x), Math.abs(r.y - placed.y), Math.abs(r.width - placed.width), Math.abs(r.height - placed.height)) > 2) {
          kept = r;
          placed = r;
          void Storage.setItem(PLACE_KEY, JSON.stringify(r)).catch(() => {});
        }
      });
      tick = setInterval(follows, 50);
    });
  });
  return <View />;
}

/** The Market tab's 查价 section. */
export function PriceCheckPage() {
  void startPriceCheck();
  const s = () => priceSettings();
  return (
    <Page title={t("price.title")} subtitle={t("price.subtitle")} testID="page-pricecheck">
      <Card title={t("price.how")} bodyClass="p-4 gap-4">
        <View class="flex-row flex-wrap items-center gap-4">
          <Switch label={t("price.hotkey")} checked={s().hotkey} onChange={(v: boolean) => changePriceSettings({ hotkey: v })} />
          <Input value={s().shortcut} onChange={(v: string) => changePriceSettings({ shortcut: v.trim().toLowerCase() || "ctrl+d" })} accessibilityLabel={t("price.shortcut")} class="w-40" />
          <If when={s().hotkey && hotkeyTaken() === false}>
            <Badge label={t("price.taken")} tone="warning" icon="triangle-alert" />
          </If>
        </View>
        <Text class="text-xs text-muted-foreground">{t("price.hotkeyHint", { keys: s().shortcut })}</Text>
        <If when={copyBlocked()}>
          <Text class="text-sm text-warning">{t("price.elevated")}</Text>
        </If>
        <Switch label={t("price.watch")} checked={s().watch} onChange={(v: boolean) => changePriceSettings({ watch: v })} />
        <Text class="text-xs text-muted-foreground">{t("price.watchHint")}</Text>
      </Card>
      <Card title={t("price.last")} bodyClass="p-3">
        <If when={latest()} else={<Empty icon="search" title={t("price.none")} description={t("price.noneHint")} />}>
          {(c) => (
            <View class="max-w-[30rem]">
              <ItemView c={c()} />
            </View>
          )}
        </If>
      </Card>
      <Text class="text-xs text-muted-foreground">{t("price.notes")}</Text>
    </Page>
  );
}
