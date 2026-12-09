// The price check's page (a section of the Market tab: 查价) and its window. The page: how to check (the hotkey, its
// keys, watching the clipboard), and the items checked this run with their prices. The window: the item checked last,
// over the game, with its search's filters to change and search again (Awakened PoE Trade's way, MIT).
import { effect, type JSX, openUrl, Scroll, signal, Text, untracked, View } from "nsh";
import { Window, type WindowRef } from "nsh/desktop";
import { Badge, Button, Card, Checkbox, Empty, IconButton, Input, NumberField, Spinner, Switch } from "../ui";
import { t, tx } from "../market/data/i18n";
import { Page } from "../market/ui/Page";
import { trim } from "../market/ui/format";
import { realmNameOf } from "../editor/market-realm";
import type { PriceFilters, Range } from "./core/price";
import { type Checked, changePriceSettings, checked, copyBlocked, hotkeyTaken, lastShown, notice, priceSettings, searchAgain, startPriceCheck } from "./store";

/** A currency of the trade site (its id: "divine") in the player's words: 神圣石, Divine Orb. */
const currencyName = (id: string) => {
  const name = tx(`price.currency.${id}`);
  return name === `price.currency.${id}` ? id : name;
};

/** A price: its amount, then its currency, apart. */
function Amount(props: { amount: number; currency: string; big?: boolean }) {
  return (
    <View class="flex-row items-baseline gap-1.5">
      <Text class={`font-mono font-semibold tabular-nums text-primary ${props.big ? "text-xl" : "text-base"}`}>{trim(props.amount)}</Text>
      <Text class={`text-foreground ${props.big ? "text-sm" : "text-xs"}`}>{currencyName(props.currency)}</Text>
    </View>
  );
}

/** What the site asks for an item checked: its cheapest prices with how many ask each, or the exchange's rates. */
function Prices(props: { c: Checked; big?: boolean }) {
  const c = () => props.c;
  return (
    <View class="gap-1">
      <If when={!c().busy} else={<Spinner size="sm" />}>
        <If when={!c().error} else={<Text class="text-sm text-destructive">{t("price.failed", { error: c().error! })}</Text>}>
          <If when={c().prices.length || c().rates.length} else={<Text class="text-sm text-muted-foreground">{t("price.noListings")}</Text>}>
            <View class="gap-0.5">
              <Each of={c().prices.slice(0, props.big ? 5 : 3)} key={(p) => `${p.amount} ${p.currency}`}>
                {(p) => (
                  <View class="flex-row items-baseline justify-between gap-4 border-b border-border/40 py-0.5">
                    <Amount amount={p().amount} currency={p().currency} big={props.big} />
                    <Text class="text-xs text-muted-foreground">{t("price.sellers", { count: p().count })}</Text>
                  </View>
                )}
              </Each>
              <Each of={c().rates.slice(0, props.big ? 5 : 3)} key={(r) => `${r.have} ${r.each} ${r.stock}`}>
                {(r) => (
                  <View class="flex-row items-baseline justify-between gap-4 border-b border-border/40 py-0.5">
                    <Amount amount={r().each} currency={r().have} big={props.big} />
                    <Text class="text-xs text-muted-foreground">{t("price.stock", { stock: r().stock })}</Text>
                  </View>
                )}
              </Each>
            </View>
            <Text class="text-xs text-muted-foreground">{t("price.total", { count: c().total })}</Text>
          </If>
        </If>
      </If>
    </View>
  );
}

/** An item checked: its name and base, rarity, what it costs, and its search on the trade site. */
function CheckedRow(props: { c: Checked; big?: boolean }) {
  const i = () => props.c.item;
  return (
    <View class="flex-row items-start gap-3">
      <View class="flex-1 gap-1">
        <Text class={`text-foreground ${props.big ? "font-display text-lg" : "text-sm"}`}>{i().name}</Text>
        <View class="flex-row flex-wrap items-center gap-1.5">
          <Badge label={tx(`price.rarity.${i().rarity}`)} />
          <If when={i().base !== i().name}>
            <Text class="text-xs text-muted-foreground">{i().base}</Text>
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
        </View>
        <Prices c={props.c} big={props.big} />
      </View>
      <If when={props.c.tradeUrl}>
        {(url) => <IconButton icon="external-link" size="sm" label={t("price.trade")} onPress={() => openUrl(url())} />}
      </If>
    </View>
  );
}

/** A number filter: ticked or not, its least (and most) value. */
function RangeRow(props: { label: string; r: Range; onChange: (r: Range) => void; withMax?: boolean }) {
  return (
    <View class="flex-row items-center gap-2">
      <Checkbox label={props.label} hideLabel checked={props.r.on} onChange={(on: boolean) => props.onChange({ ...props.r, on })} />
      <Text class={`flex-1 text-sm ${props.r.on ? "text-foreground" : "text-muted-foreground"}`} onPress={() => props.onChange({ ...props.r, on: !props.r.on })}>
        {props.label}
      </Text>
      <NumberField label={`${props.label} ${t("price.min")}`} placeholder={t("price.min")} value={props.r.min} onChange={(min) => props.onChange({ ...props.r, min, on: true })} class="w-16" />
      <If when={props.withMax}>
        <NumberField label={`${props.label} ${t("price.max")}`} placeholder={t("price.max")} value={props.r.max} onChange={(max) => props.onChange({ ...props.r, max, on: true })} class="w-16" />
      </If>
    </View>
  );
}

/** A filter of a count of 1 to 6 (links, sockets): ticked, and the least asked, picked. */
function CountRow(props: { label: string; r: Range; onChange: (r: Range) => void }) {
  return (
    <View class="flex-row items-center gap-2">
      <View class="flex-1">
        <Checkbox label={props.label} checked={props.r.on} onChange={(on: boolean) => props.onChange({ ...props.r, on })} />
      </View>
      <View role="radiogroup" accessibilityLabel={`${props.label} ${t("price.min")}`} class="flex-row rounded-sm bg-foreground/10">
        <Each of={[1, 2, 3, 4, 5, 6]}>
          {(n) => {
            const on = () => props.r.min === n();
            return (
              <View
                role="radio"
                accessibilityLabel={`${props.label} ${n()}`}
                accessibilityState={{ checked: on() }}
                onPress={() => props.onChange({ ...props.r, min: n(), on: true })}
                class={`h-6 w-6 items-center justify-center rounded-sm ${on() ? "bg-primary/30" : "hover:bg-foreground/10"}`}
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

/** The filters of an item's search, to change and search again (Awakened PoE Trade's price check): changed here, and
 * searched by the button. */
export function FiltersEditor(props: { c: Checked }) {
  const draft = signal<PriceFilters>(props.c.filters!);
  // the item's search as it was last asked
  effect(() => {
    const kept = props.c.filters;
    untracked(() => kept && draft.set(kept));
  });
  const f = () => draft();
  const set = (change: Partial<PriceFilters>) => draft.set({ ...f(), ...change });
  const item = () => props.c.item;
  return (
    <View class="gap-1">
      <View class="flex-row flex-wrap items-center gap-x-3">
        <Checkbox label={t("price.online")} checked={f().online} onChange={(online: boolean) => set({ online })} />
        <If when={item().rarity === "unique"}>
          <Checkbox label={t("price.byName")} checked={f().byName} onChange={(byName: boolean) => set({ byName })} />
        </If>
        <Checkbox label={t("price.byBase")} checked={f().byBase} onChange={(byBase: boolean) => set({ byBase })} />
        <Checkbox
          label={item().corrupted ? t("price.corrupted") : t("price.notCorrupted")}
          checked={f().corrupted.on}
          onChange={(on: boolean) => set({ corrupted: { ...f().corrupted, on } })}
        />
      </View>
      <If when={item().gemLevel}>
        <RangeRow label={t("price.gemLevel")} r={f().gemLevel} onChange={(gemLevel) => set({ gemLevel })} />
      </If>
      <If when={item().quality}>
        <RangeRow label={t("price.quality")} r={f().quality} onChange={(quality) => set({ quality })} />
      </If>
      <If when={item().itemLevel}>
        <RangeRow label={t("price.itemLevelFilter")} r={f().itemLevel} onChange={(itemLevel) => set({ itemLevel })} />
      </If>
      <If when={item().links}>
        <CountRow label={t("price.links")} r={f().links} onChange={(links) => set({ links })} />
      </If>
      <If when={item().sockets}>
        <CountRow label={t("price.sockets")} r={f().sockets} onChange={(sockets) => set({ sockets })} />
      </If>
      <Each of={f().mods} key={(m) => m.id}>
        {(m) => (
          <RangeRow
            label={m().text}
            r={m()}
            withMax
            onChange={(r) => set({ mods: f().mods.map((x) => (x.id === m().id ? { ...x, ...r } : x)) })}
          />
        )}
      </Each>
      <View class="flex-row justify-end pt-1">
        <Button label={t("price.search")} size="sm" disabled={props.c.busy} onPress={() => void searchAgain(props.c.at, f())} />
      </View>
    </View>
  );
}

/** The window of the item checked last: over the game, its filters and prices; closed by its button or Escape, one
 * with no filters (a currency's rates, a notice) after 30 seconds too. */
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
      // a search's filters stay to be changed; a rate or a notice goes after a while
      if (!c?.filters) timer = setTimeout(close, 30_000);
      if (win) return;
      win = Window.open(
        () => (
          <View class="flex-1 gap-2 rounded-(--radius) border border-trim-hi/40 bg-background/95 p-3" desktop={{ windowDrag: true }}>
            <View class="flex-row items-center gap-2">
              <Text class="flex-1 text-xs text-muted-foreground">{lastShown() ? `${t("price.title")} · ${realmNameOf(lastShown()!.realm || "pc")}` : t("price.title")}</Text>
              <IconButton icon="x" size="sm" label={t("price.close")} onPress={close} />
            </View>
            <If when={lastShown()} else={<Text class="text-sm text-warning">{notice() ?? ""}</Text>}>
              {(x) => (
                <Scroll class="flex-1" contentClass="gap-3" scrollbar>
                  <CheckedRow c={x()} big />
                  <If when={x().filters}>
                    <FiltersEditor c={x()} />
                  </If>
                </Scroll>
              )}
            </If>
          </View>
        ),
        {
          id: "price-check",
          kind: "panel",
          title: "POBT",
          defaultSize: { width: 460, height: 520 },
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
      <Card title={t("price.checked")} bodyClass="p-4 gap-3" actions={checked().length ? <Button label={t("price.clear")} size="sm" variant="ghost" onPress={() => checked.set([])} /> : undefined}>
        <If when={checked().length} else={<Empty icon="search" title={t("price.none")} description={t("price.noneHint")} />}>
          <Each of={checked()} key={(c) => c.at}>
            {(c) => (
              <View class="gap-2">
                <CheckedRow c={c()} />
                {/* the newest item's search, to change here as in the window */}
                <If when={c().filters && c().at === checked()[0]?.at}>
                  <FiltersEditor c={c()} />
                </If>
              </View>
            )}
          </Each>
        </If>
      </Card>
      <Text class="text-xs text-muted-foreground">{t("price.notes")}</Text>
    </Page>
  );
}
