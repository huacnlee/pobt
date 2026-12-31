// The sales made, day by day, as the account's own trade site lists them (data/sales.ts), in one currency at the
// market's rates now. The site tells what was sold and not what was bought: the page says what came in, and makes no
// spending or profit up (the Ledger has those, of the trades written in it).
import { effect, resource, signal, Text, untracked, View } from "nsh";
import { Pob } from "pobt/native";
import { appGame } from "../../app-settings";
import { marketLeague, marketRealm } from "../../editor/market-realm";
import { appActions, onAccountsChanged } from "../../pro/registry";
import { openSessionDialog } from "../../SessionDialog";
import { byDay, type Rates, type Sale, type SaleDay, salesCsv, total, worth } from "../core/sales";
import { engine } from "../data/engine";
import { itemName, leagueText, searchText, t } from "../data/i18n";
import { currencyRates, loadSales, sales } from "../data/sales";
import { ago, day, inUnit, trim } from "../ui/format";
import { ItemArt } from "../ui/ItemArt";
import { Page } from "../ui/Page";
import { Amount, currencyLabel } from "../ui/Price";
import { Stat } from "../ui/Stat";
import { Accordion, AccordionItem, Button, Card, Empty, Icon, IconButton, Input, Select, SkeletonList, toast, TooltipBubble } from "../../ui";

// an account signed in or forgotten: its site is asked again, once the page has been opened
onAccountsChanged(() => void (untracked(sales.of) && loadSales(untracked(appGame), true)));

/** The days shown ("all": every one kept), and the currency they are added up in (null: Divine Orbs, or the market's
 * base unit while it has no price of one). */
const span = signal("30");
const chosenCurrency = signal<string | null>(null);
const SPANS = ["7", "30", "90", "all"];
/** The currencies a player counts in. */
const COUNTED = ["chaos", "exalted", "divine"];

const csvName = (what: string) => `POBT ${sales.of()?.league ?? ""} ${what}.csv`.replace(/[\\/:*?"<>|]/g, "_");

function save(list: Sale[], what: string) {
  const text = salesCsv(list, [t("sales.time"), t("sales.item"), t("sales.count"), t("sales.amount"), t("sales.currency")]);
  const dir = Pob.saveDownload(csvName(what), text);
  if (!dir) return toast(t("sales.saveFailed"), "error");
  toast(t("sales.saved"));
  Pob.openDir(dir);
}

const clock = (iso: string) => {
  const at = new Date(iso);
  return `${String(at.getHours()).padStart(2, "0")}:${String(at.getMinutes()).padStart(2, "0")}`;
};

function SaleRow(props: { sale: Sale; currency: string; rates: Rates }) {
  /** What it is in the currency the page counts in, where it was sold for another. */
  const counted = () => (props.sale.currency === props.currency ? undefined : worth(props.sale, props.currency, props.rates));
  return (
    <View class="flex-row items-center gap-3 px-4 py-1.5 hover:bg-accent/50">
      <ItemArt icon={props.sale.icon} name={props.sale.name} size={28} />
      <Text class="min-w-0 shrink text-sm text-foreground line-clamp-1">{`${props.sale.count > 1 ? `${trim(props.sale.count)} × ` : ""}${itemName(props.sale.name)}`}</Text>
      <Icon name="arrow-right" size="sm" tone="muted" />
      <Amount amount={trim(props.sale.amount)} currency={props.sale.currency} />
      <View class="flex-1" />
      <If when={counted() !== undefined}>
        <Amount amount={`≈ ${trim(counted()!)}`} currency={props.currency} class="text-sm text-muted-foreground" size={16} />
      </If>
      <Text class="w-14 text-right text-xs tabular-nums text-muted-foreground">{clock(props.sale.time)}</Text>
    </View>
  );
}

function Day(props: { of: SaleDay; currency: string; rates: Rates }) {
  const made = () => total(props.of.sales, props.currency, props.rates);
  const when = () => (props.of.ago === 0 ? t("sales.today") : props.of.ago === 1 ? t("sales.yesterday") : t("sales.daysAgo", { n: props.of.ago }));
  return (
    <View class="flex-row items-start gap-2">
      <View class="min-w-0 flex-1">
        <AccordionItem
          value={props.of.day}
          label={`${when()} ${t("sales.trades", { n: props.of.sales.length })}`}
          testID={`sales-${props.of.day}`}
          header={
            <>
              <Text class="w-24 text-sm font-semibold text-foreground">{when()}</Text>
              <Text class="w-20 text-xs text-muted-foreground">{day(props.of.day)}</Text>
              <Text class="flex-1 text-sm text-muted-foreground">{t("sales.trades", { n: props.of.sales.length })}</Text>
              <Unknown n={made().unknown} />
              <Amount amount={`+${trim(made().earned)}`} currency={props.currency} class="text-sm font-semibold text-up" />
            </>
          }
        >
          <View class="py-1">
            <Each of={props.of.sales} key={(s: Sale) => `${s.time}|${s.id}`}>
              {(s) => <SaleRow sale={s()} currency={props.currency} rates={props.rates} />}
            </Each>
          </View>
        </AccordionItem>
      </View>
      <View class="h-11 justify-center">
        <IconButton icon="download" size="sm" label={t("sales.exportDay", { day: day(props.of.day) })} onPress={() => save(props.of.sales, props.of.day)} />
      </View>
    </View>
  );
}

/** Sales in a currency the market has no price of: they are not in the sum. */
function Unknown(props: { n: number }) {
  return (
    <If when={props.n}>
      <View tooltip={<TooltipBubble text={t("sales.unknown", { n: props.n })} />} accessibilityLabel={t("sales.unknown", { n: props.n })}>
        <Icon name="triangle-alert" size="sm" tone="warning" />
      </View>
    </If>
  );
}

/** Why the site gave no history, and what to do about it. */
function Trouble(props: { error: string }) {
  const tencent = () => marketRealm(appGame()).id.startsWith("tencent");
  const text = () => {
    const e = props.error;
    if (e === "needs-login") return t(tencent() ? "sales.loginTencent" : "sales.loginOfficial");
    if (e === "unsupported") return t("sales.unsupported");
    if (e === "no-league") return t("sales.noLeague");
    if (e.startsWith("rate-limited:")) return t("sales.busy", { n: e.slice(13) });
    if (e === "network: disconnected") return t("sales.disconnected");
    if (e.startsWith("network: HTTP 403")) return t("sales.turnedAway");
    return t("sales.failed", { error: e.replace(/^network: /, "") });
  };
  return (
    <View class="flex-row items-center gap-3 rounded-(--radius) border border-border px-4 py-2" testID="sales-trouble">
      <Icon name="triangle-alert" size="sm" tone="warning" />
      <Text class="flex-1 text-sm text-foreground">{text()}</Text>
      <If when={props.error === "needs-login"}>
        <Button size="sm" variant="outline" label={t("sales.signIn")} onPress={() => (tencent() ? openSessionDialog({ expired: Pob.priceSession("tencent") }) : appActions()?.openCharacters())} testID="sales-sign-in" />
      </If>
      <If when={props.error.startsWith("network: ")}>
        <Button size="sm" variant="outline" icon="refresh-cw" label={t("common.retry")} disabled={sales.busy()} onPress={() => void loadSales(untracked(appGame), true)} testID="sales-retry" />
      </If>
    </View>
  );
}

export function Sales() {
  const query = signal("");
  const open = signal<string[]>([]);
  const rates = resource(engine.version, () => currencyRates());
  const load = (force = false) => void loadSales(untracked(appGame), force);
  // the game, its realm or league changes, and each time the market updates
  effect(() => {
    appGame();
    marketRealm(appGame());
    marketLeague(appGame());
    engine.version();
    untracked(() => load());
  });

  const all = () => sales.kept()?.sales ?? [];
  const known = (): Rates => rates() ?? new Map();
  const currency = () => chosenCurrency() ?? (known().has("divine") ? "divine" : inUnit("base"));
  const found = () => {
    const words = query().trim().toLowerCase().split(/\s+/).filter(Boolean);
    return words.length ? all().filter((s) => words.every((w) => searchText(s.name).toLowerCase().includes(w))) : all();
  };
  const days = () => byDay(found(), span() === "all" ? null : Number(span()));
  const shown = () => days().flatMap((d) => d.sales);
  const sum = () => total(shown(), currency(), known());
  const spanTitle = (v: string) => (v === "all" ? t("sales.allTime") : t("sales.lastDays", { n: Number(v) }));
  return (
    <Page
      title={t("sales.title")}
      subtitle={sales.of() ? `${leagueText(sales.of()!.league)}${sales.kept() ? ` · ${ago(sales.kept()!.at)}` : ""}` : t("sales.subtitle")}
      actions={
        <>
          <IconButton icon="refresh-cw" size="sm" label={t("sales.refresh")} disabled={sales.busy()} onPress={() => load(true)} testID="sales-refresh" />
          <Button size="sm" variant="outline" icon="download" label={t("sales.export")} disabled={!shown().length} onPress={() => save(shown(), spanTitle(span()))} testID="sales-export" />
        </>
      }
      testID="page-sales"
    >
      <If when={sales.error()}>{(e) => <Trouble error={e()} />}</If>
      <Card>
        <View class="flex-row flex-wrap gap-10">
          <Stat label={t("sales.income")} value={(cls) => <Amount amount={trim(sum().earned)} currency={currency()} class={cls} size={22} />} tone="up" />
          <Stat label={t("sales.sold")} value={String(shown().length)} />
          <Stat label={t("sales.perDay")} value={(cls) => <Amount amount={trim(days().length ? sum().earned / days().length : 0)} currency={currency()} class={cls} size={22} />} />
        </View>
        <Text class="pt-3 text-xs text-muted-foreground">{t("sales.note")}</Text>
        <If when={sum().unknown}>
          <Text class="text-xs text-warning">{t("sales.unknown", { n: sum().unknown })}</Text>
        </If>
      </Card>
      <View class="flex-row items-center gap-3">
        <Input value={query()} onChange={(v) => query.set(v)} placeholder={t("sales.search")} icon="search" class="w-72 shrink" accessibilityLabel={t("sales.search")} testID="sales-search" />
        <View class="flex-1" />
        <Select label={t("sales.currency")} class="w-36" value={currency()} onChange={(v) => chosenCurrency.set(v)} options={COUNTED.filter((c) => known().has(c) || c === currency()).map((c) => ({ value: c, title: currencyLabel(c) }))} />
        <Select label={t("sales.span")} class="w-36" value={span()} onChange={(v) => span.set(v)} options={SPANS.map((v) => ({ value: v, title: spanTitle(v) }))} />
      </View>
      <If
        when={days().length}
        else={
          <If when={sales.busy() && !sales.kept()} else={<Empty icon="shopping-cart" title={t(all().length ? "sales.noneFound" : "sales.none")} description={t("sales.noneHint")} />}>
            <SkeletonList rows={6} rowClass="h-10" />
          </If>
        }
      >
        <Accordion value={open()} onChange={(v) => open.set(v)}>
          <Each of={days()} key={(d) => d.day}>
            {(d) => <Day of={d()} currency={currency()} rates={known()} />}
          </Each>
        </Accordion>
      </If>
    </Page>
  );
}
