// The price check's page (a section of the Market tab: 查价) and its window. The page: how to check (the hotkey, its
// keys, watching the clipboard), and the items checked this run with their prices. The window: the item checked last,
// over the game, closed by a press or after a while.
import { effect, type JSX, openUrl, Text, untracked, View } from "nsh";
import { Window, type WindowRef } from "nsh/desktop";
import { Badge, Button, Card, Empty, IconButton, Input, Switch } from "../ui";
import { t, tx } from "../market/data/i18n";
import { Page } from "../market/ui/Page";
import { trim } from "../market/ui/format";
import { realmNameOf } from "../editor/market-realm";
import { type Checked, changePriceSettings, checked, hotkeyTaken, lastShown, priceSettings, startPriceCheck } from "./store";

/** A price in the market's base unit, in divines once it is worth one. */
function amount(c: Checked, value: number): string {
  if (c.divine > 0 && value >= c.divine) return `${trim(value / c.divine)} div`;
  return `${trim(value)} ${c.unit}`;
}

/** What an item checked is worth, or why not. */
function Worth(props: { c: Checked; big?: boolean }) {
  const p = () => props.c.priced;
  return (
    <If
      when={p()}
      else={<Text class="text-sm text-muted-foreground">{props.c.error ? t("price.failed", { error: props.c.error }) : props.c.item.rarity === "rare" || props.c.item.rarity === "magic" ? t("price.rare") : t("price.unknown")}</Text>}
    >
      {(x) => (
        <View class="items-end">
          <Text class={`font-mono tabular-nums text-primary ${props.big ? "text-2xl" : "text-base"}`}>{amount(props.c, x().total)}</Text>
          <If when={props.c.item.stack > 1}>
            <Text class="text-xs tabular-nums text-muted-foreground">{`${props.c.item.stack} × ${amount(props.c, x().price.chaos)}`}</Text>
          </If>
          <If when={x().price.borrowed}>
            <Text class="text-xs text-muted-foreground">{t("price.borrowed")}</Text>
          </If>
        </View>
      )}
    </If>
  );
}

/** An item checked: its name and base, rarity, price, and its search on the trade site. */
function CheckedRow(props: { c: Checked; big?: boolean }) {
  const i = () => props.c.item;
  return (
    <View class="flex-row items-center gap-3">
      <View class="flex-1 gap-0.5">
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
      </View>
      <Worth c={props.c} big={props.big} />
      <If when={props.c.tradeUrl}>
        {(url) => <IconButton icon="external-link" size="sm" label={t("price.trade")} onPress={() => openUrl(url())} />}
      </If>
    </View>
  );
}

/** The window of the item checked last: over the game, closed by its button, Escape, or after 15 seconds. */
export function PriceWindow(): JSX.Element {
  let win: WindowRef | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const close = () => lastShown.set(null);
  effect(() => {
    const c = lastShown();
    untracked(() => {
      if (timer) clearTimeout(timer);
      if (!c) {
        win?.close();
        win = null;
        return;
      }
      timer = setTimeout(close, 15_000);
      if (win) return;
      win = Window.open(
        () => (
          <View class="flex-1 gap-2 rounded-(--radius) border border-trim-hi/40 bg-background/95 p-3" desktop={{ windowDrag: true }}>
            <View class="flex-row items-center gap-2">
              <Text class="flex-1 text-xs text-muted-foreground">{lastShown() ? `${t("price.title")} · ${realmNameOf(lastShown()!.realm || "pc")}` : ""}</Text>
              <IconButton icon="x" size="sm" label={t("price.close")} onPress={close} />
            </View>
            <If when={lastShown()}>{(x) => <CheckedRow c={x()} big />}</If>
          </View>
        ),
        {
          id: "price-check",
          kind: "panel",
          title: "POBT",
          defaultSize: { width: 420, height: 130 },
          restoreBounds: true,
          level: "floating",
          frame: "none",
          transparent: true,
          shadow: false,
          taskbar: false,
          focusable: false,
          activate: false,
          closeOnEscape: true,
        },
      );
      win.on("close", () => {
        win = null;
        if (lastShown()) close();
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
        <Switch label={t("price.watch")} checked={s().watch} onChange={(v: boolean) => changePriceSettings({ watch: v })} />
        <Text class="text-xs text-muted-foreground">{t("price.watchHint")}</Text>
      </Card>
      <Card title={t("price.checked")} bodyClass="p-4 gap-3" actions={checked().length ? <Button label={t("price.clear")} size="sm" variant="ghost" onPress={() => checked.set([])} /> : undefined}>
        <If when={checked().length} else={<Empty icon="search" title={t("price.none")} description={t("price.noneHint")} />}>
          <Each of={checked()} key={(c) => c.at}>
            {(c) => <CheckedRow c={c()} />}
          </Each>
        </If>
      </Card>
      <Text class="text-xs text-muted-foreground">{t("price.notes")}</Text>
    </Page>
  );
}
