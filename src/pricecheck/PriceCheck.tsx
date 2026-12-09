// The price check's page (a section of the Market tab: 查价) and its window, laid out as Awakened PoE Trade's (MIT).
// The page: how to check (the hotkey, its keys, watching the clipboard), the item checked last as the window shows
// it, and the items checked this run. The window: the item checked last, over the game: its name, the search's
// filters (its name or base, links, item level, quality, the mods with their least and most), and what the site
// answered: how many it matched, sellers online only or any, the search on the trade site, then its listings a row
// each (price, item level, quality, seller, how long ago) or the bulk exchange's offers (what one costs, what is paid
// for how many, the seller's stock, how many times it can be bought, how long ago) with what the copied stack and a
// full one are worth. A filter changed hides the listings until Search is pressed (the site limits how often it may be
// asked); online only or not searches at once.
import { effect, type JSX, openUrl, Scroll, signal, Text, untracked, View } from "nsh";
import { Window, type WindowRef } from "nsh/desktop";
import { Badge, Button, Card, Checkbox, Empty, IconButton, Input, NumberField, Row, Segmented, Spinner, Switch } from "../ui";
import { t, tx } from "../market/data/i18n";
import { Page } from "../market/ui/Page";
import { trim } from "../market/ui/format";
import { realmNameOf } from "../editor/market-realm";
import { ageOf, cheapest, listingRows, offerRows, offerSides, stackValue } from "./core/listing";
import { type PriceFilters, type Range, rollFloor } from "./core/price";
import type { ModFilter } from "./core/stats";
import {
  type Checked,
  changePriceSettings,
  checked,
  copyBlocked,
  exchangeAgain,
  hotkeyTaken,
  lastShown,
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
    <View class="min-w-0 flex-row items-baseline gap-1.5">
      <Text class="font-mono text-sm font-semibold tabular-nums text-primary">{trim(props.amount)}</Text>
      <Text class="shrink truncate text-xs text-foreground">{currencyName(props.currency)}</Text>
    </View>
  );
}

/** The item checked: its name in its rarity's colour, its base, rarity, levels, corrupted; the realm and league. */
function ItemHeader(props: { c: Checked }) {
  const i = () => props.c.item;
  const tone = () => (["normal", "magic", "rare", "unique"].includes(i().rarity) ? `text-rarity-${i().rarity}` : "text-foreground");
  return (
    <View class="gap-1">
      <Text class={`font-display text-lg ${tone()}`}>{i().name}</Text>
      <View class="flex-row flex-wrap items-center gap-x-2 gap-y-1">
        <Badge label={tx(`price.rarity.${i().rarity}`)} />
        <If when={i().base !== i().name}>
          <Text class="text-sm text-foreground">{i().base}</Text>
        </If>
        <If when={i().gemLevel}>
          <Text class="text-xs text-muted-foreground">{t("price.gem", { level: i().gemLevel!, quality: i().quality ?? 0 })}</Text>
        </If>
        <If when={i().itemLevel}>
          <Text class="text-xs text-muted-foreground">{t("price.itemLevel", { level: i().itemLevel! })}</Text>
        </If>
        <If when={i().corrupted}>
          <Badge label={t("price.corrupted")} tone="destructive" />
        </If>
        <View class="flex-1" />
        <Text class="text-xs text-muted-foreground">{[realmNameOf(props.c.realm || "pc"), props.c.league].filter(Boolean).join(" · ")}</Text>
      </View>
    </View>
  );
}

/** A filter turned on and off (Awakened PoE Trade's logical button): bordered while on. */
function Chip(props: { label: string; on: boolean; onPress: () => void; children?: JSX.Element }) {
  return (
    <View
      role="checkbox"
      accessibilityLabel={props.label}
      accessibilityState={{ checked: props.on }}
      onPress={props.onPress}
      class={`h-7 select-none flex-row items-center gap-1 rounded-sm border px-2 ${
        props.on ? "border-primary/70 bg-primary/15" : "border-border bg-foreground/5 hover:bg-foreground/10"
      }`}
    >
      {props.children ?? <Text class={`text-xs ${props.on ? "text-foreground" : "text-muted-foreground"}`}>{props.label}</Text>}
    </View>
  );
}

/** A number filter (Awakened PoE Trade's numeric button): its name, turning it on and off, then its least (and most);
 * a value typed turns it on. */
function NumberChip(props: { label: string; r: Range; onChange: (r: Range) => void; withMax?: boolean }) {
  return (
    <View class={`h-7 flex-row items-center gap-1 rounded-sm border pr-0.5 ${props.r.on ? "border-primary/70 bg-primary/15" : "border-border bg-foreground/5"}`}>
      <View
        role="checkbox"
        accessibilityLabel={props.label}
        accessibilityState={{ checked: props.r.on }}
        onPress={() => props.onChange({ ...props.r, on: !props.r.on })}
        class="h-full select-none justify-center pl-2"
      >
        <Text class={`text-xs ${props.r.on ? "text-foreground" : "text-muted-foreground"}`}>{props.label}</Text>
      </View>
      <NumberField
        label={`${props.label} ${t("price.min")}`}
        placeholder={t("price.min")}
        value={props.r.min}
        onChange={(min) => props.onChange({ ...props.r, min, on: true })}
        class="h-6 w-16"
      />
      <If when={props.withMax}>
        <NumberField
          label={`${props.label} ${t("price.max")}`}
          placeholder={t("price.max")}
          value={props.r.max}
          onChange={(max) => props.onChange({ ...props.r, max, on: true })}
          class="h-6 w-16"
        />
      </If>
    </View>
  );
}

/** A filter of a count of 1 to 6 (links, sockets): its name turning it on and off, and the least asked, picked. */
function CountChip(props: { label: string; r: Range; onChange: (r: Range) => void }) {
  return (
    <View class={`h-7 flex-row items-center gap-1 rounded-sm border pr-0.5 ${props.r.on ? "border-primary/70 bg-primary/15" : "border-border bg-foreground/5"}`}>
      <View
        role="checkbox"
        accessibilityLabel={props.label}
        accessibilityState={{ checked: props.r.on }}
        onPress={() => props.onChange({ ...props.r, on: !props.r.on })}
        class="h-full select-none justify-center pl-2"
      >
        <Text class={`text-xs ${props.r.on ? "text-foreground" : "text-muted-foreground"}`}>{props.label}</Text>
      </View>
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
                class={`h-6 w-5 select-none items-center justify-center rounded-sm ${on() ? "bg-primary/30" : "hover:bg-foreground/10"}`}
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

/** A mod of the item as a filter (Awakened PoE Trade's modifier row): ticked or not, its line whole, its kind, and the
 * least and most searched; a box left empty takes the roll's default once it is entered, Enter searches. */
function ModRow(props: { m: ModFilter; onChange: (m: ModFilter) => void; onSubmit: () => void }) {
  const m = () => props.m;
  const kind = () => (m().type === "explicit" ? null : tx(`price.modType.${m().type}`));
  return (
    <View class="flex-row items-center gap-2 border-b border-border/60 py-1.5">
      <Checkbox label={m().text} hideLabel checked={m().on} onChange={(on: boolean) => props.onChange({ ...m(), on })} />
      <View class="min-w-0 flex-1 select-none gap-0.5" onPress={() => props.onChange({ ...m(), on: !m().on })}>
        <Text class={`text-sm leading-snug ${m().on ? "text-foreground" : "text-muted-foreground"}`}>{m().text}</Text>
        <If when={kind() && !kind()!.endsWith(`price.modType.${m().type}`)}>
          <Text class="text-xs text-muted-foreground">{kind()!}</Text>
        </If>
      </View>
      <If when={m().value !== null}>
        <View class="flex-row gap-1">
          <NumberField
            label={`${m().text} ${t("price.min")}`}
            placeholder={t("price.min")}
            value={m().min}
            onFocus={() => m().min === null && m().value !== null && props.onChange({ ...m(), min: rollFloor(m().value!), on: true })}
            onChange={(min) => props.onChange({ ...m(), min, on: true })}
            onSubmit={props.onSubmit}
            class="w-[4.5rem]"
          />
          <NumberField
            label={`${m().text} ${t("price.max")}`}
            placeholder={t("price.max")}
            value={m().max}
            onFocus={() => m().max === null && m().value !== null && props.onChange({ ...m(), max: m().value, on: true })}
            onChange={(max) => props.onChange({ ...m(), max, on: true })}
            onSubmit={props.onSubmit}
            class="w-[4.5rem]"
          />
        </View>
      </If>
    </View>
  );
}

/** The search's filters, as Awakened PoE Trade's filter block: a row of buttons (its name or base, links, item level,
 * gem level, quality, corrupted, how many mods are asked: it shows or hides them), then the mods a row each. */
function Filters(props: { c: Checked; f: PriceFilters; set: (change: Partial<PriceFilters>) => void; onSubmit: () => void }) {
  const item = () => props.c.item;
  const f = () => props.f;
  const modsShown = signal(item().rarity === "rare" || item().rarity === "magic");
  const asked = () => f().mods.filter((m) => m.on).length;
  return (
    <View class="gap-2">
      <View class="flex-row flex-wrap items-center gap-1.5">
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
          <NumberChip label={t("price.itemLevelFilter")} r={f().itemLevel} onChange={(itemLevel) => props.set({ itemLevel })} />
        </If>
        <If when={item().gemLevel}>
          <NumberChip label={t("price.gemLevel")} r={f().gemLevel} onChange={(gemLevel) => props.set({ gemLevel })} />
        </If>
        <If when={item().quality}>
          <NumberChip label={t("price.quality")} r={f().quality} onChange={(quality) => props.set({ quality })} />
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
        <View class="border-t border-border/60">
          <Each of={f().mods} key={(m) => m.id}>
            {(m) => <ModRow m={m()} onSubmit={props.onSubmit} onChange={(next) => props.set({ mods: f().mods.map((x) => (x.id === next.id ? next : x)) })} />}
          </Each>
        </View>
      </If>
    </View>
  );
}

/** A table's head cell. */
const Head = (props: { label: string; class: string }) => <Text class={`text-xs font-medium text-muted-foreground ${props.class}`}>{props.label}</Text>;

/** A search's listings a row each, cheapest first (Awakened PoE Trade's result table): price, item level and quality
 * when the site gave them, the seller, how long ago it was listed. */
function ListingTable(props: { c: Checked }) {
  const rows = () => listingRows(props.c.listings);
  const ilvl = () => rows().some((r) => r.itemLevel !== undefined);
  const quality = () => rows().some((r) => r.quality !== undefined);
  return (
    <View>
      <View class="h-7 flex-row items-center gap-2 border-b border-border px-2">
        <Head label={t("price.price")} class="w-40" />
        <If when={ilvl()}>
          <Head label={t("price.itemLevelColumn")} class="w-10 text-right" />
        </If>
        <If when={quality()}>
          <Head label={t("price.quality")} class="w-12 text-right" />
        </If>
        <Head label={t("price.seller")} class="flex-1 pl-2" />
        <Head label={t("price.listed")} class="w-20 text-right" />
      </View>
      <Each of={rows()} key="index">
        {(r, i) => (
          <View class={`h-8 flex-row items-center gap-2 px-2 ${i() % 2 ? "bg-foreground/5" : ""}`}>
            <View class="w-40 flex-row items-center gap-1.5">
              <Amount amount={r().amount} currency={r().currency} />
              <If when={r().times > 1}>
                <Text class="rounded-sm bg-foreground/15 px-1 text-xs tabular-nums text-foreground">{`× ${r().times}`}</Text>
              </If>
            </View>
            <If when={ilvl()}>
              <Text class="w-10 text-right text-sm tabular-nums text-foreground">{r().itemLevel === undefined ? "—" : String(r().itemLevel)}</Text>
            </If>
            <If when={quality()}>
              <Text class="w-12 text-right text-sm tabular-nums text-foreground">{r().quality ? `${r().quality}%` : "—"}</Text>
            </If>
            <Text class="flex-1 truncate pl-2 text-xs text-muted-foreground">{r().seller}</Text>
            <Text class="w-20 text-right text-xs tabular-nums text-foreground">{agoText(r().indexed)}</Text>
          </View>
        )}
      </Each>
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
    <View class="gap-2">
      <View>
        <View class="h-7 flex-row items-center gap-2 border-b border-border px-2">
          <Head label={t("price.each", { currency: currencyName(props.have) })} class="w-32" />
          <Head label={t("price.payGet")} class="w-24 text-right" />
          <Head label={t("price.stock")} class="w-14 text-right" />
          <Head label={t("price.fulfill")} class="w-14 text-right" />
          <Head label={t("price.listed")} class="flex-1 text-right" />
        </View>
        <Each of={rows()} key="index">
          {(r, i) => (
            <View class={`h-8 flex-row items-center gap-2 px-2 ${i() % 2 ? "bg-foreground/5" : ""}`}>
              <Text class="w-32 font-mono text-sm font-semibold tabular-nums text-primary">{trim(r().each)}</Text>
              <Text class="w-24 text-right text-sm tabular-nums text-foreground">{`${trim(r().pay)} / ${trim(r().get)}`}</Text>
              <Text class="w-14 text-right text-sm tabular-nums text-foreground">{trim(r().stock)}</Text>
              <Text class={`w-14 text-right text-sm tabular-nums ${r().fulfill ? "text-foreground" : "text-warning"}`}>{String(r().fulfill)}</Text>
              <Text class="flex-1 text-right text-xs tabular-nums text-foreground">{agoText(r().indexed)}</Text>
            </View>
          )}
        </Each>
      </View>
      <If when={worth()}>
        {(w) => (
          <View class="flex-row flex-wrap gap-x-6 gap-y-1 rounded-sm border border-dashed border-border px-3 py-2">
            <Text class="text-sm tabular-nums text-foreground">{`${t("price.youHave")} × ${trim(w().have.amount)} → ${trim(w().have.total)} ${currencyName(props.have)}`}</Text>
            <If when={w().stack}>
              {(s) => <Text class="text-sm tabular-nums text-foreground">{`${t("price.stack")} × ${trim(s().amount)} → ${trim(s().total)} ${currencyName(props.have)}`}</Text>}
            </If>
          </View>
        )}
      </If>
    </View>
  );
}

/** The bulk exchange's answer: its offers by the currency they ask, the most asked first, the others a press away. */
function Offers(props: { c: Checked }) {
  const sides = () => offerSides(props.c.offers);
  const picked = signal<string | null>(null);
  const have = () => sides().find((s) => s.have === picked())?.have ?? sides()[0]?.have ?? null;
  return (
    <View class="gap-2">
      <If when={sides().length > 1}>
        <Segmented
          label={t("price.payGet")}
          items={sides().map((s) => ({ value: s.have, label: `${currencyName(s.have)} · ${s.count}` }))}
          value={have() ?? ""}
          onChange={(v) => picked.set(v)}
        />
      </If>
      <If when={have()}>{(h) => <OfferTable c={props.c} have={h()} />}</If>
    </View>
  );
}

/** An item checked as Awakened PoE Trade shows it: its header, its search's filters, then what the site answered. */
function CheckedView(props: { c: Checked }) {
  const draft = signal<PriceFilters | null>(props.c.filters);
  // the item's search as it was last asked
  effect(() => {
    const kept = props.c.filters;
    untracked(() => draft.set(kept));
  });
  const c = () => props.c;
  const changed = () => !!c().filters && !!draft() && JSON.stringify(draft()) !== JSON.stringify(c().filters);
  const search = () => void searchAgain(c().at, draft()!);
  const online = () => (c().filters ? (draft()?.online ?? true) : c().bulkOnline);
  const toggleOnline = () => {
    if (c().filters) void searchAgain(c().at, { ...draft()!, online: !draft()!.online });
    else void exchangeAgain(c().at, !c().bulkOnline);
  };
  const retry = () => (c().filters ? void searchAgain(c().at, c().filters!) : void exchangeAgain(c().at, c().bulkOnline));
  return (
    <View class="gap-3">
      <ItemHeader c={c()} />
      <If when={draft()}>{(f) => <Filters c={c()} f={f()} set={(change) => draft.set({ ...f(), ...change })} onSubmit={search} />}</If>
      <View class="flex-row items-center gap-2">
        <Text class="text-sm text-muted-foreground">{t("price.matched")}</Text>
        <Text class="text-sm font-semibold tabular-nums text-foreground">{c().busy || changed() || c().error ? "…" : String(c().total)}</Text>
        <Chip label={t("price.online")} on={online()} onPress={toggleOnline} />
        <View class="flex-1" />
        <If when={c().tradeUrl && !changed() && !c().busy}>
          <Button label={t("price.trade")} trailingIcon="external-link" size="sm" variant="outline" tooltip={t("price.tradeHint")} onPress={() => openUrl(c().tradeUrl!)} />
        </If>
      </View>
      <If when={!c().busy} else={<Spinner size="sm" />}>
        <If when={!changed()} else={<Button label={t("price.search")} variant="primary" onPress={search} class="self-start" />}>
          <If
            when={!c().error}
            else={
              <View class="flex-row items-center gap-3">
                <Text class="flex-1 text-sm text-destructive">{t("price.failed", { error: c().error! })}</Text>
                <Button label={t("price.retry")} size="sm" onPress={retry} />
              </View>
            }
          >
            <If when={c().listings.length || c().offers.length} else={<Text class="text-sm text-muted-foreground">{t("price.noListings")}</Text>}>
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

/** The window of the item checked last: over the game, its filters and what the site answered; closed by its button or
 * Escape, one with no filters (a currency's offers, a notice) after 30 seconds too. */
export function PriceWindow(): JSX.Element {
  let win: WindowRef | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const close = () => {
    lastShown.set(null);
    notice.set(null);
  };
  effect(() => {
    const c = lastShown();
    const said = notice();
    untracked(() => {
      if (timer) clearTimeout(timer);
      if (!c && !said) {
        win?.close();
        win = null;
        return;
      }
      // a search's filters stay to be changed; the offers or a notice go after a while
      if (!c?.filters) timer = setTimeout(close, 30_000);
      if (win) return;
      win = Window.open(
        () => (
          <View class="flex-1 rounded-(--radius) border border-trim-hi/50 bg-background" desktop={{ windowDrag: true }}>
            <View class="h-8 flex-row items-center gap-2 border-b border-border bg-card px-3">
              <Text class="flex-1 font-display text-xs tracking-widest text-primary">{t("price.title")}</Text>
              <IconButton icon="x" size="sm" label={t("price.close")} onPress={close} />
            </View>
            <If when={lastShown()} else={<Text class="p-3 text-sm text-warning">{notice() ?? ""}</Text>}>
              {(x) => (
                <Scroll class="flex-1" contentClass="p-3" scrollbar>
                  <View selectable>
                    <Each of={[x()]} key={(v) => v.at}>
                      {(v) => <CheckedView c={v()} />}
                    </Each>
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
          defaultSize: { width: 460, height: 640 },
          restoreBounds: true,
          level: "floating",
          frame: "none",
          transparent: true,
          shadow: false,
          taskbar: false,
          // its numbers are typed in: it takes the keyboard once clicked, not when it opens over the game
          focusable: true,
          activate: false,
          closeOnEscape: true,
        },
      );
      win.on("close", () => {
        win = null;
        if (lastShown() || notice()) close();
      });
    });
  });
  return <View />;
}

/** An item checked, in the page's list: its name, base and cheapest price; pressed, it shows above. */
function CheckedLine(props: { c: Checked; chosen: boolean; onPress: () => void }) {
  const price = () => cheapest(props.c.listings, props.c.offers);
  return (
    <Row selected={props.chosen} onPress={props.onPress}>
      <View class="flex-1 flex-row items-center gap-3 px-2 py-1">
        <Text class="flex-1 truncate text-sm text-foreground">{props.c.item.base !== props.c.item.name ? `${props.c.item.name} · ${props.c.item.base}` : props.c.item.name}</Text>
        <If when={!props.c.busy} else={<Spinner size="sm" />}>
          <If when={price()} else={<Text class="text-xs text-muted-foreground">{props.c.error ? "!" : "—"}</Text>}>
            {(p) => <Amount amount={p().amount} currency={p().currency} />}
          </If>
        </If>
        <Text class="w-20 text-right text-xs tabular-nums text-muted-foreground">{agoText(new Date(props.c.at).toISOString())}</Text>
      </View>
    </Row>
  );
}

/** The Market tab's 查价 section. */
export function PriceCheckPage() {
  void startPriceCheck();
  const s = () => priceSettings();
  const chosen = signal<number | null>(null);
  const shown = () => checked().find((c) => c.at === chosen()) ?? checked()[0] ?? null;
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
      <Card title={t("price.checked")} bodyClass="p-4 gap-4" actions={checked().length ? <Button label={t("price.clear")} size="sm" variant="ghost" onPress={() => checked.set([])} /> : undefined}>
        <If when={shown()} else={<Empty icon="search" title={t("price.none")} description={t("price.noneHint")} />}>
          {(c) => (
            <View class="gap-4">
              <View class="max-w-[40rem]">
                {/* a view of its own for each item: its filters' state starts anew */}
                <Each of={[c()]} key={(v) => v.at}>
                  {(v) => <CheckedView c={v()} />}
                </Each>
              </View>
              <If when={checked().length > 1}>
                <View class="gap-0.5 border-t border-border pt-3">
                  <Each of={checked()} key={(x) => x.at}>
                    {(x) => <CheckedLine c={x()} chosen={x().at === c().at} onPress={() => chosen.set(x().at)} />}
                  </Each>
                </View>
              </If>
            </View>
          )}
        </If>
      </Card>
      <Text class="text-xs text-muted-foreground">{t("price.notes")}</Text>
    </Page>
  );
}
