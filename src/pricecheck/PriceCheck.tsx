// The price check's page (a section of the Market tab: 查价) and its window, laid out as Awakened PoE Trade's (MIT)
// and the Chinese checkers' "pick the filters, then search" panel. The page: how to check (the hotkey, its keys,
// watching the clipboard, the mods ticked as an item opens, how far under a roll its least starts) and the item checked
// last as the window shows it. The window: one column over the game, the game's height beside the panel the item was
// in (kept where the player moves it): the item's name, base and type to search it by; its rarity and states
// (corrupted, mirrored, fractured, split, synthesised, influences) to choose; its numbers (defences, damage per second,
// item level, sockets, links, quality, gem level) with their least and most; its mods and pseudo totals a line each,
// with the kind of stat each is searched as, its tier, its least and most; a bar of the league, the listings' status,
// the currency prices are asked in, Search, the filters folded, the search on the trade site; then the listings a row
// each or the bulk exchange's offers. The site is asked once as an item opens (unless the player chose to press Search
// first, or its first filters tell too little), by a preset pressed, and by Search (or Enter), the trade site's limits
// being few; a filter changed leaves the last results there, dimmed, until Search. It stays while the pointer goes about, and closes on a click out of it (in
// the game), another window taking the keyboard, Escape, its close button, the trade site opened.
import { computed, effect, type JSX, openUrl, Scroll, signal, Storage, Text, untracked, View } from "nsh";
import { later } from "../ui/later";
import { displays, Window, type WindowRef } from "nsh/desktop";
import { Pob } from "pobt/native";
import { appGame } from "../app-settings";
import { Badge, Button, Card, Checkbox, Empty, IconButton, Input, NumberField, Select, Spinner, Switch } from "../ui";
import { t, tx } from "../market/data/i18n";
import { Page } from "../market/ui/Page";
import { trim } from "../market/ui/format";
import { Amount as Money } from "../market/ui/Price";
import { priceCheckExtras } from "../pro/registry";
import { followState, leagueLockOf, realmNameOf, realmsOf, siteQuery } from "../editor/market-realm";
import { currentLeague } from "../editor/leagues";
import { tr } from "../editor/i18n";
import { build } from "../editor/session";
import { ageOf, listingRows, offerRows, offerSides, stackValue } from "./core/listing";
import { type Either, exactFilters, type PriceFilters, priceOptions, type Range, rollFloor, searchOf, type Status } from "./core/price";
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
  siteLeagues,
  startPriceCheck,
  worn,
} from "./store";

/** A currency of the trade site (its id: "divine") in the player's words: 神圣石, Divine Orb. */
const currencyName = (id: string) => {
  const name = tx(`price.currency.${id}`);
  return name.endsWith(`price.currency.${id}`) ? id : name;
};

/** Words of a key made at run time, or `fallback` when locales/ has none. */
const wordsOr = (key: string, fallback: string, options?: Record<string, unknown>) => {
  const w = tx(key, options);
  return w.endsWith(key) ? fallback : w;
};

/** How long ago `indexed` (ISO) was, in the player's words: "3 分钟前". */
const agoText = (indexed: string) => {
  const age = ageOf(indexed, Date.now());
  return age ? tx(`price.ago.${age.unit}`, { n: age.n }) : "—";
};

/** A price: its amount, then its currency's picture. */
const Amount = (props: { amount: number; currency: string }) => <Money amount={trim(props.amount)} currency={props.currency} class="font-mono text-xs text-primary" size={16} />;

/** A listing this old (ms) is likely sold or forgotten: its row is dimmed. */
const OLD = 3 * 86400_000;

const CHIP = "h-6 flex-row items-center gap-1 rounded-sm border";
const chipTone = (on: boolean) => (on ? "border-primary/70 bg-primary/15" : "border-border bg-foreground/5");

/** A filter turned on and off, bordered while on: the item's name, its base, its type, online only. */
function Chip(props: { label: string; on: boolean; onPress: () => void }) {
  return (
    <View
      role="checkbox"
      accessibilityLabel={props.label}
      accessibilityState={{ checked: props.on }}
      onPress={props.onPress}
      class={`${CHIP} select-none px-2 hover:bg-foreground/10 ${chipTone(props.on)}`}
    >
      <Text class={`text-xs ${props.on ? "text-foreground" : "text-muted-foreground"}`}>{props.label}</Text>
    </View>
  );
}

/** A choice of the search with its name before it (a rarity, a state, the league…). */
function Choice(props: { label: string; value: string; options: { value: string; title: string }[]; onChange: (v: string) => void; class?: string }) {
  return (
    <View class="flex-row items-center gap-1">
      <Text class="text-xs text-muted-foreground">{props.label}</Text>
      <Select compact label={props.label} options={props.options} value={props.value} onChange={props.onChange} class={props.class ?? "w-16"} />
    </View>
  );
}

const EITHERS: Either[] = ["any", "yes", "no"];
const eitherOptions = () => EITHERS.map((e) => ({ value: e, title: tx(`price.either.${e}`) }));

/** A yes-or-no filter: any, yes, no. */
function EitherChoice(props: { label: string; value: Either; onChange: (e: Either) => void }) {
  return <Choice label={props.label} value={props.value} options={eitherOptions()} onChange={(v) => props.onChange(v as Either)} />;
}

/** A number filter, a line: its name turning it on and off, its least and most; a value typed turns it on, Enter
 * searches. */
function NumberRow(props: { label: string; r: Range; onChange: (r: Range) => void; onSubmit: () => void; min?: number; max?: number }) {
  return (
    <View class="w-1/2 flex-row items-center gap-1 pr-2">
      <View
        role="checkbox"
        accessibilityLabel={props.label}
        accessibilityState={{ checked: props.r.on }}
        onPress={() => props.onChange({ ...props.r, on: !props.r.on })}
        class={`h-6 min-w-0 flex-1 select-none justify-center rounded-sm px-1 ${props.r.on ? "bg-primary/15" : "hover:bg-foreground/10"}`}
      >
        <Text class={`truncate text-xs ${props.r.on ? "text-primary" : "text-muted-foreground"}`}>{props.label}</Text>
      </View>
      <NumberField compact label={`${props.label} ${t("price.min")}`} placeholder={t("price.min")} value={props.r.min} min={props.min} max={props.max} onChange={(min) => props.onChange({ ...props.r, min, on: true })} onSubmit={props.onSubmit} class="h-6 w-14" />
      <NumberField compact label={`${props.label} ${t("price.max")}`} placeholder={t("price.max")} value={props.r.max} min={props.min} max={props.max} onChange={(max) => props.onChange({ ...props.r, max, on: true })} onSubmit={props.onSubmit} class="h-6 w-14" />
    </View>
  );
}

/** A mod's words: a pseudo total's in the player's language, another's as the item says it. */
const modText = (m: ModFilter) => (m.type === "pseudo" && m.key ? wordsOr(`price.pseudo.${m.key}`, m.text, { n: m.value ?? "" }) : m.text);

/** The kind of stat a mod is searched as, in the player's words (外延, 基底, 综合…). */
const kindName = (type: string) => wordsOr(`price.modType.${type}`, type);

/** A mod of the item as a filter, a line: ticked or not; the kind of stat it is searched as (a choice when the site has
 * it as more than one: switching it switches the stat); its tier (1 and 2 gold); its words (gold and bold when
 * ticked), wrapped only when they must be; the site's stat on hover; its least and most. A box left empty takes the
 * roll's default once it is entered, Enter searches. */
function ModRow(props: { m: ModFilter; onChange: (m: ModFilter) => void; onSubmit: () => void }) {
  const m = () => props.m;
  const options = () => m().options ?? [];
  return (
    <View class="min-h-7 flex-row items-center gap-1.5 border-b border-border/40 py-0.5">
      <Checkbox label={m().text} hideLabel checked={m().on} onChange={(on: boolean) => props.onChange({ ...m(), on })} />
      <If
        when={options().length > 1}
        else={<Text class="w-12 rounded-sm bg-foreground/10 text-center text-xs text-muted-foreground">{kindName(m().type)}</Text>}
      >
        <Select
          compact
          label={`${m().text} ${t("price.kind")}`}
          options={options().map((o) => ({ value: o.type, title: kindName(o.type) }))}
          value={m().type}
          onChange={(type) => {
            const o = options().find((x) => x.type === type);
            if (o) props.onChange({ ...m(), type: o.type, id: o.id });
          }}
          class="w-12"
        />
      </If>
      <If when={m().tier !== undefined}>
        <Text class={`w-6 text-center text-xs tabular-nums ${m().tier! <= 2 ? "text-primary" : "text-muted-foreground"}`}>{t("price.tier", { n: m().tier! })}</Text>
      </If>
      <Text
        class={`min-w-0 flex-1 select-none text-xs leading-snug ${m().on ? "text-primary" : "text-foreground"}`}
        onPress={() => props.onChange({ ...m(), on: !m().on })}
      >
        {modText(m())}
      </Text>
      <If when={m().roll}>
        {(r) => <Text class="shrink-0 text-xs tabular-nums text-muted-foreground">{t("price.rolls", { min: r().min, max: r().max })}</Text>}
      </If>
      <IconButton icon="info" size="sm" label={`${m().id} · ${m().stat}`} />
      <If when={m().value !== null}>
        <View class="flex-row gap-px">
          <NumberField
            compact
            label={`${m().text} ${t("price.min")}`}
            placeholder={t("price.min")}
            value={m().min}
            onFocus={() => m().min === null && m().value !== null && props.onChange({ ...m(), min: rollFloor(m().value!, priceSettings().spread), on: true })}
            onChange={(min) => props.onChange({ ...m(), min, on: true })}
            onSubmit={props.onSubmit}
            class="h-6 w-14"
          />
          <NumberField
            compact
            label={`${m().text} ${t("price.max")}`}
            placeholder={t("price.max")}
            value={m().max}
            onFocus={() => m().max === null && m().value !== null && props.onChange({ ...m(), max: m().value, on: true })}
            onChange={(max) => props.onChange({ ...m(), max, on: true })}
            onSubmit={props.onSubmit}
            class="h-6 w-14"
          />
        </View>
      </If>
    </View>
  );
}

const RARITIES = ["", "nonunique", "normal", "magic", "rare", "unique"];
const INFLUENCES = ["shaper", "elder", "crusader", "redeemer", "hunter", "warlord"];

/** The market an item is searched in, for the window's bar: the realm, the league, and whether that league is the one
 * locked to in the title bar or its site's current one (neither: one chosen for this item alone). */
function marketOf(c: Checked): string {
  const lock = leagueLockOf(c.realm);
  const list = (siteLeagues()[c.realm] ?? []).map((id) => ({ id, text: id }));
  const current = currentLeague(list);
  const follow = followState(c.realm, list);
  if (follow?.character && follow.league === c.league) return [realmNameOf(c.realm || "pc"), c.league ?? follow.missing, t("price.following", { name: follow.character })].join(" · ");
  const mode = !c.league ? null : lock ? (lock === c.league ? "locked" : null) : current === c.league ? "auto" : null;
  return [realmNameOf(c.realm || "pc"), c.league, mode && tx(`price.leagueMode.${mode}`)].filter(Boolean).join(" · ");
}

/** The game of the site an item was checked on, by its realm's id ("poe2", "tencent-poe2"). */
const gameOf = (c: Checked): "poe1" | "poe2" => (c.realm === "poe2" || c.realm.endsWith("-poe2") ? "poe2" : "poe1");

/** The number filters an item has: its defences, a weapon's, then its levels, sockets, links (none on Path of Exile
 * 2's site), quality. */
function numbersOf(c: Checked): { key: keyof PriceFilters; label: string; min?: number; max?: number }[] {
  const i = c.item;
  const out: { key: keyof PriceFilters; label: string; min?: number; max?: number }[] = [];
  for (const k of ["ar", "ev", "es", "ward"] as const) if (i.defences[k]) out.push({ key: k, label: t(`price.${k}`) });
  if (i.weapon) for (const k of ["dps", "pdps", "edps", "crit", "aps"] as const) if (k !== "edps" || i.weapon.edps) out.push({ key: k, label: t(`price.${k}`) });
  if (i.itemLevel) out.push({ key: "itemLevel", label: t("price.itemLevelFilter") });
  if (i.sockets) out.push({ key: "sockets", label: t("price.sockets"), min: 1, max: 6 });
  if (i.links && gameOf(c) === "poe1") out.push({ key: "links", label: t("price.links"), min: 1, max: 6 });
  if (i.quality) out.push({ key: "quality", label: t("price.quality") });
  if (i.gemLevel) out.push({ key: "gemLevel", label: t("price.gemLevel") });
  return out;
}

/** The search's filters, top to bottom: the item's name, base and type to search it by; its rarity and states; its
 * numbers; its mods and pseudo totals. */
function Filters(props: { c: Checked; f: PriceFilters; set: (change: Partial<PriceFilters>) => void; onSubmit: () => void }) {
  const item = () => props.c.item;
  const f = () => props.f;
  const tone = () => (["normal", "magic", "rare", "unique"].includes(item().rarity) ? `text-rarity-${item().rarity}` : "text-foreground");
  return (
    <View class="gap-2">
      <View class="flex-row flex-wrap items-center gap-1">
        <If when={item().rarity === "unique"} else={<Text class={`mr-1 text-xs ${tone()}`}>{item().name}</Text>}>
          <Chip label={item().name} on={f().byName} onPress={() => props.set({ byName: !f().byName })} />
        </If>
        <If when={item().base !== item().name || item().rarity !== "unique"}>
          <Chip label={item().base} on={f().byBase && !f().byCategory} onPress={() => props.set({ byBase: !f().byBase || f().byCategory, byCategory: false })} />
        </If>
        <If when={item().category}>
          <Chip label={t("price.category", { name: item().itemClass })} on={f().byCategory} onPress={() => props.set({ byCategory: !f().byCategory })} />
        </If>
      </View>
      <View class="flex-row flex-wrap items-center gap-x-3 gap-y-1">
        <Choice
          label={t("price.rarityFilter")}
          value={f().rarity || "any"}
          options={RARITIES.map((r) => ({ value: r || "any", title: tx(`price.rarityOption.${r || "any"}`) }))}
          onChange={(v) => props.set({ rarity: v === "any" ? "" : v })}
          class="w-20"
        />
        <EitherChoice label={t("price.corruptedFilter")} value={f().corrupted} onChange={(corrupted) => props.set({ corrupted })} />
        <EitherChoice label={t("price.mirrored")} value={f().mirrored} onChange={(mirrored) => props.set({ mirrored })} />
        <EitherChoice label={t("price.fractured")} value={f().fractured} onChange={(fractured) => props.set({ fractured })} />
        <If when={gameOf(props.c) === "poe1"}>
          <EitherChoice label={t("price.split")} value={f().split} onChange={(split) => props.set({ split })} />
          <EitherChoice label={t("price.synthesised")} value={f().synthesised} onChange={(synthesised) => props.set({ synthesised })} />
        </If>
        <Each of={INFLUENCES.filter((i) => i in f().influences)}>
          {(i) => <EitherChoice label={tx(`price.influence.${i()}`)} value={f().influences[i()]} onChange={(e) => props.set({ influences: { ...f().influences, [i()]: e } })} />}
        </Each>
      </View>
      <If when={numbersOf(props.c).length}>
        <View class="flex-row flex-wrap gap-y-1">
          <Each of={numbersOf(props.c)} key={(n) => n.key}>
            {(n) => <NumberRow label={n().label} r={f()[n().key] as Range} min={n().min} max={n().max} onChange={(r) => props.set({ [n().key]: r })} onSubmit={props.onSubmit} />}
          </Each>
        </View>
      </If>
      <If when={f().mods.length}>
        <View class="border-t border-border/40">
          <Each of={f().mods} key={(m) => m.id}>
            {(m) => <ModRow m={m()} onSubmit={props.onSubmit} onChange={(next) => props.set({ mods: f().mods.map((x) => (x.id === m().id ? next : x)) })} />}
          </Each>
        </View>
      </If>
    </View>
  );
}

/** A table's head cell. */
const Head = (props: { label: string; class: string }) => <Text class={`text-xs text-muted-foreground ${props.class}`}>{props.label}</Text>;
const ROW = "h-6 flex-row items-center gap-1.5 px-1";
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
          <View class={`${ROW} ${stripe(i())} ${Date.now() - Date.parse(r().indexed) > OLD ? "opacity-60" : ""}`} tooltip={priceCheckExtras()?.listing?.(r()) ?? undefined}>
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
      <Money amount={`${t("price.youHave")} × ${trim(props.have.amount)} → ${trim(props.have.total)}`} currency={props.currency} class="text-xs text-foreground" size={16} />
      <If when={props.stack}>
        {(s) => <Money amount={`${t("price.stack")} × ${trim(s().amount)} → ${trim(s().total)}`} currency={props.currency} class="text-xs text-foreground" size={16} />}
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
            <View class="flex-1">
              <Amount amount={r().each} currency={props.have} />
            </View>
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

/** The search on the realm's trade site as the filters are, for the player's browser: the last search's own page when
 * the filters are those it was made with; else the site's search page given the query (the official site's `?q=`). */
function siteSearchUrl(c: Checked, f: PriceFilters | null, league: string | null, changed: boolean): string | null {
  if (c.tradeUrl && !changed) return c.tradeUrl;
  const realm = [...realmsOf("poe1"), ...realmsOf("poe2")].find((r) => r.id === c.realm);
  if (!realm || !league) return null;
  const api = realm.realm === "poe2" ? "trade2" : "trade";
  if (!f) return `${realm.host}${api}/exchange/${encodeURIComponent(league)}`;
  const q = siteQuery(realm, JSON.stringify({ query: searchOf(c.item, f, gameOf(c)).query }));
  return `${realm.host}${api}/search/${encodeURIComponent(league)}?q=${encodeURIComponent(q)}`;
}

/** What the item would do for the build open in the editor, worn: its DPS and effective HP, once Path of Building says. */
function WornLine(props: { at: number }) {
  const w = () => (worn()?.at === props.at ? worn() : null);
  const change = (n: number) => (Math.abs(n) < 0.05 ? "±0%" : `${n > 0 ? "+" : "−"}${Math.abs(n).toFixed(1)}%`);
  const tone = (n: number) => (Math.abs(n) < 0.05 ? "text-muted-foreground" : n > 0 ? "text-positive" : "text-negative");
  return (
    <If when={w()}>
      {(r) => (
        <View class="flex-row flex-wrap items-baseline gap-x-2" testID="price-worn">
          <Text class="text-xs text-muted-foreground">{t("price.worn", { slot: tr(r().label), build: build.sidebar()?.summary.name ?? "" })}</Text>
          <Each of={(["dps", "ehp"] as const).filter((k) => r()[k] !== undefined)} key={(k) => k}>
            {(k) => <Text class={`text-xs tabular-nums ${tone(r()[k()]!)}`}>{`${t(`price.wornStat.${k()}`)} ${change(r()[k()]!)}`}</Text>}
          </Each>
          <If when={r().unread}>{(n) => <Text class="text-xs text-warning">{t("price.wornUnread", { n: n() })}</Text>}</If>
        </View>
      )}
    </If>
  );
}

const STATUSES: Status[] = ["securable", "online", "any"];

/** An item checked: its search's filters, a bar of the league, the listings' status, the currency, Search, the filters
 * folded and the search on the trade site; then what the site answered, dimmed while the filters are not those it
 * answered. Only a preset and Search (or Enter) ask the site again; `onTrade`: the trade site opened. */
function CheckedView(props: { c: Checked; onTrade?: () => void }) {
  const c = () => props.c;
  const draft = signal<PriceFilters | null>(props.c.filters);
  const bulkOnline = signal(props.c.bulkOnline);
  const league = signal<string | null>(props.c.league);
  const folded = signal(false);
  // the item's search as it was last asked, unless the player changed the filters while the site answered
  let given = JSON.stringify([props.c.filters, props.c.bulkOnline]);
  effect(() => {
    const kept = props.c.filters;
    const online = props.c.bulkOnline;
    const asked = props.c.league;
    later(() => {
      const untouched = JSON.stringify([draft(), bulkOnline()]) === given;
      given = JSON.stringify([kept, online]);
      if (props.c.asked && untouched) {
        draft.set(kept);
        bulkOnline.set(online);
      }
      if (asked) league.set(asked);
    });
  });
  const changed = () =>
    league() !== c().league || (c().filters ? !!draft() && JSON.stringify(draft()) !== JSON.stringify(c().filters) : bulkOnline() !== c().bulkOnline);
  /** The ways to search it at once: as it opened, exactly as it is, and Pro's. */
  const first = props.c.filters;
  const presets = () => [
    { key: "quick", label: t("price.preset.quick"), make: () => first! },
    { key: "exact", label: t("price.preset.exact"), make: () => exactFilters(first!) },
    ...(priceCheckExtras()?.presets ?? []).map((p) => ({ key: p.key, label: p.label(), make: () => p.make(first!, draft()!, c()) })),
  ];
  const usePreset = (make: () => PriceFilters | null) => {
    const f = make();
    if (!f) return;
    draft.set({ ...f, status: draft()!.status, currency: draft()!.currency });
    given = JSON.stringify([draft(), bulkOnline()]);
    void searchAgain(c().at, draft()!, league());
  };
  const search = () => {
    if (c().busy && !changed()) return;
    if (c().filters) void searchAgain(c().at, draft()!, league());
    else void exchangeAgain(c().at, bulkOnline(), league());
  };
  const leagues = () => {
    const list = siteLeagues()[c().realm] ?? [];
    const now = league();
    return (now && !list.includes(now) ? [now, ...list] : list).map((l) => ({ value: l, title: l }));
  };
  const options = priceOptions(appGame()).map((o) => ({ value: o || "any", title: tx(`price.priceOption.${o || "any"}`) }));
  const tradeUrl = () => siteSearchUrl(c(), draft(), league(), changed() || !c().asked);
  const results = () => c().asked && !c().busy;
  return (
    <View class="gap-2">
      <If when={first?.mods.length && draft()}>
        <View class="flex-row flex-wrap gap-1" testID="price-presets">
          <Each of={presets()} key={(p) => p.key}>
            {(p) => <Button plain label={p().label} size="sm" variant="outline" onPress={() => usePreset(p().make)} testID={`preset-${p().key}`} />}
          </Each>
        </View>
      </If>
      <If when={!folded()}>
        <If
          when={draft()}
          else={
            <View class="gap-px">
              <Text class="text-xs text-foreground">{c().item.name}</Text>
              <Text class="text-xs text-muted-foreground">{tx(`price.rarity.${c().item.rarity}`)}</Text>
            </View>
          }
        >
          {(f) => <Filters c={c()} f={f()} set={(change) => draft.set({ ...f(), ...change })} onSubmit={search} />}
        </If>
      </If>
      <WornLine at={c().at} />
      <If when={followState(c().realm, [])?.unknown}>
        <Text class="text-xs text-warning">{t("price.unknownCharacter")}</Text>
      </If>
      <View class="flex-row flex-wrap items-center gap-x-3 gap-y-1 border-t border-border pt-2">
        <If when={leagues().length}>
          <Choice label={t("price.league")} value={league() ?? ""} options={leagues()} onChange={(v) => league.set(v)} class="w-28" />
        </If>
        <If when={!draft()}>
          <Chip label={t("price.online")} on={bulkOnline()} onPress={() => bulkOnline.set(!bulkOnline())} />
        </If>
        <If when={draft()}>
          {(f) => (
            <View class="flex-row flex-wrap items-center gap-x-3 gap-y-1">
              <Choice
                label={t("price.statusLabel")}
                value={f().status}
                options={STATUSES.map((s) => ({ value: s, title: tx(`price.status.${s}`) }))}
                onChange={(v) => draft.set({ ...f(), status: v as Status })}
                class="w-24"
              />
              <Choice label={t("price.priceIn")} value={f().currency || "any"} options={options} onChange={(v) => draft.set({ ...f(), currency: v === "any" ? "" : v })} class="w-24" />
            </View>
          )}
        </If>
      </View>
      <View class="flex-row items-center gap-2">
        <Button plain label={t("price.search")} variant="primary" size="sm" busy={c().busy && !changed()} onPress={search} />
        <Button plain label={folded() ? t("price.expand") : t("price.collapse")} size="sm" variant="outline" onPress={() => folded.set(!folded())} />
        <View class="flex-1" />
        <If when={tradeUrl()}>
          <Button
            plain
            label={t("price.web")}
            trailingIcon="external-link"
            size="sm"
            variant="ghost"
            tooltip={t("price.tradeHint")}
            onPress={() => {
              openUrl(tradeUrl()!);
              props.onTrade?.();
            }}
          />
        </If>
      </View>
      <If when={!c().asked && !c().busy && draft()?.mods.length}>
        <Text class="text-xs text-muted-foreground">{t("price.choose")}</Text>
      </If>
      <If when={c().busy}>
        <Spinner size="sm" />
      </If>
      <If when={results()}>
        <View class={`gap-1 ${changed() ? "opacity-50" : ""}`}>
          <If when={changed()}>
            <Text class="text-xs text-warning">{t("price.stale")}</Text>
          </If>
          <If
            when={!c().error}
            else={
              <View class="flex-row items-center gap-2">
                <Text class="flex-1 text-xs text-destructive">{t("price.failed", { error: c().error! })}</Text>
                <Button plain label={t("price.retry")} size="sm" onPress={search} />
              </View>
            }
          >
            <View class="flex-row items-baseline gap-1.5">
              <Text class="text-xs text-muted-foreground">{t("price.matched")}</Text>
              <Text class="text-xs tabular-nums text-foreground">{String(c().total)}</Text>
            </View>
            <If when={c().listings.length || c().offers.length} else={<Text class="text-xs text-muted-foreground">{t("price.noListings")}</Text>}>
              {priceCheckExtras()?.summary?.(c()) ?? <View />}
              <If when={c().filters} else={<Offers c={c()} />}>
                <ListingTable c={c()} />
              </If>
            </If>
          </If>
        </View>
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

/** The pointer in points, and a mouse button down or not. */
function pointerNow(): { at: Point; pressed: boolean } | null {
  const p = parse<{ x: number; y: number; pressed: boolean } | null>(Pob.pricePointer());
  return p ? { at: toPoints(p, screens()), pressed: p.pressed } : null;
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
  let serial = 0;
  let win: WindowRef | null = null;
  let tick: ReturnType<typeof setInterval> | null = null;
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
  // a click out of it (in the game, which keeps the keyboard, so the window's focus does not say it): it closes
  const follows = () => {
    const state = win?.state();
    const p = pointerNow();
    if (!win || !state || !p) return;
    if (follow(p.at, p.pressed, { ...state.bounds.origin, ...state.bounds.size }) === "close") close();
  };
  // NSH releases listeners owned by an effect when it runs again. A result
  // arriving must not detach the close listener from an open panel.
  const visible = computed(() => !!lastShown() || !!notice());
  effect(() => {
    const open = visible();
    untracked(() => {
      if (!open) {
        stop();
        const previous = win;
        win = null;
        previous?.close();
        return;
      }
      if (win) return;
      placed = opening(pointerNow()?.at ?? null);
      let focused = false;
      win = Window.open(
        () => (
          <View class="flex-1 rounded-(--radius) border border-trim-hi/50 bg-background" desktop={{ windowDrag: true }}>
            <View class="h-6 flex-row items-center gap-1.5 border-b border-border bg-card pl-2 pr-0.5">
              <Text class="text-xs text-primary">{t("price.title")}</Text>
              <Text class="flex-1 truncate text-xs text-muted-foreground">{lastShown() ? marketOf(lastShown()!) : ""}</Text>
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
          id: `price-check-${++serial}`,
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
      // Native close/focus events can arrive after the next check has opened.
      const opened = win;
      win.on("close", () => {
        if (win !== opened) return;
        stop();
        win = null;
        if (lastShown() || notice()) close();
      });
      // another window took the keyboard (a click in the game, the browser): it closes
      win.on("focusChange", ({ focused: now }) => {
        if (win !== opened) return;
        if (focused && !now) close();
        focused = now;
      });
      // moved or sized by the player: it opens there since
      win.on("boundsChange", ({ bounds }) => {
        if (win !== opened) return;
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

/** How far under a roll its least may start, in percent. */
const SPREADS = [0, 5, 10, 15, 20, 30];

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
            <Badge plain label={t("price.taken")} tone="warning" icon="triangle-alert" />
          </If>
        </View>
        <Text class="text-xs text-muted-foreground">{t("price.hotkeyHint", { keys: s().shortcut })}</Text>
        <If when={copyBlocked()}>
          <Text class="text-sm text-warning">{t("price.elevated")}</Text>
        </If>
        <Switch label={t("price.auto")} checked={s().auto} onChange={(v: boolean) => changePriceSettings({ auto: v })} />
        <Text class="text-xs text-muted-foreground">{t("price.autoHint")}</Text>
        <Switch label={t("price.watch")} checked={s().watch} onChange={(v: boolean) => changePriceSettings({ watch: v })} />
        <Text class="text-xs text-muted-foreground">{t("price.watchHint")}</Text>
        <View class="flex-row flex-wrap items-center gap-4">
          <Choice
            label={t("price.tickLabel")}
            value={s().tick}
            options={(["auto", "none"] as const).map((v) => ({ value: v, title: t(`price.tick.${v}`) }))}
            onChange={(v) => changePriceSettings({ tick: v === "none" ? "none" : "auto" })}
            class="w-28"
          />
          <Choice
            label={t("price.spreadLabel")}
            value={String(s().spread)}
            options={SPREADS.map((n) => ({ value: String(n), title: n ? t("price.spreadPercent", { n }) : t("price.spreadExact") }))}
            onChange={(v) => changePriceSettings({ spread: Number(v) })}
            class="w-24"
          />
        </View>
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
