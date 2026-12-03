// The price patch (Tools → Price patch): prices written into the game's own item names, so the game shows them on
// the ground, in tooltips and in the stash (`神圣石 ‹172C›`). One tab a game installed, named by its game and realm.
// A tab: the client (its folder, what it is); on the left what the patch labels (items and uniques, or one of them)
// in which language, Patch and Restore; on the right the prices (where from, which league, when they were taken,
// fetched as the tab opens) and the patch installed (when, from the prices of when). Tencent's clients are priced
// from poecurrency.top, the others from poe.ninja. The game must be closed; an update of the game undoes the patch.
import { type JSX, Scroll, signal, Text, View } from "nsh";
import { followLanguage, itemName, tx } from "../market/data/i18n";
import type { PriceSet, Priced } from "./core";
import { Pob } from "pobt/native";
import { t } from "nsh/i18n";
import { Accordion, AccordionItem, Badge, Button, Card, confirm, Empty, ErrorState, Field, Icon, IconButton, Input, ProgressBar, Row, Segmented, Select, Separator, Spinner, Tabs, toast } from "../ui";
import { ago } from "../market/ui/format";
import {
  addGame,
  apply,
  chooseLanguage,
  chooseScope,
  type Install,
  installs,
  inspect,
  type Kept,
  kept,
  loadGames,
  loadPrices,
  type Outcome,
  priceState,
  refresh,
  removeGame,
  restore,
  type Scope,
} from "./store";

/** A language of the game's names, by its code. */
const LANGUAGE_NAMES: Record<string, string> = {
  en: "English",
  fr: "Français",
  de: "Deutsch",
  pt: "Português",
  ru: "Русский",
  es: "Español",
  th: "ไทย",
  ko: "한국어",
  ja: "日本語",
  "zh-TW": "繁體中文",
  "zh-CN": "简体中文",
};

const SCOPES: Scope[] = ["all", "items", "uniques"];

/** An error as the page says it: the game running in words, the others as they came. */
function errorText(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  return m === "game-running" ? t("patch.gameRunning") : m;
}

/** A time as `2026-12-03 21:00`, in this computer's time zone. */
function when(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

const whenAgo = (iso: string) => `${when(iso)} · ${ago(iso)}`;

const installOf = (root: string): Install | undefined => {
  const i = installs()[root];
  return i && !("error" in i) ? i : undefined;
};

const gameName = (i: Install) => (i.game === "poe2" ? "Path of Exile 2" : "Path of Exile");
const realmName = (i: Install) => (i.tencent ? t("patch.tencent") : t("patch.official"));
const folderName = (root: string) => root.replace(/[\\/]+$/, "").split(/[\\/]/).pop() ?? root;

/** A game's tab: its game and realm once read (its folder's name beside them when another tab has the same), else
 * its folder's name. */
function tabLabel(root: string, all: Kept[]): string {
  const name = (r: string) => {
    const i = installOf(r);
    return i ? `${gameName(i)} · ${realmName(i)}` : folderName(r);
  };
  const own = name(root);
  return all.filter((g) => name(g.root) === own).length > 1 ? `${own} (${folderName(root)})` : own;
}

/** A line of a panel: its name, and what it is. */
function Line(props: { label: string; children: JSX.Element }) {
  return (
    <View class="flex-row items-start gap-3">
      <Text class="w-24 text-sm text-muted-foreground">{props.label}</Text>
      <View class="flex-1">{props.children}</View>
    </View>
  );
}

/** What the patch labels: one choice of three, each with what it means. */
function ScopeChoice(props: { value: Scope; onChange: (s: Scope) => void; tencent: boolean }) {
  return (
    <View class="gap-2">
      <Each of={SCOPES}>
        {(s) => (
          <Row selected={props.value === s()} onPress={() => props.onChange(s())} choose class="rounded-(--radius) border border-border px-3 py-2" testID={`patch-scope-${s()}`}>
            <View class="flex-row items-center gap-3">
              <Icon name={props.value === s() ? "circle-check" : "minus"} tone={props.value === s() ? "primary" : "muted"} />
              <View class="flex-1 gap-0.5">
                <Text class="text-sm font-semibold text-foreground">{t(`patch.scope.${s()}`)}</Text>
                <Text class="text-xs text-muted-foreground">{props.tencent && s() !== "items" ? t("patch.scope.noUniques") : t(`patch.scope.${s()}Hint`)}</Text>
              </View>
            </View>
          </Row>
        )}
      </Each>
    </View>
  );
}

/** The most rows the price list shows: the dearest of those the search finds. */
const LIST_ROWS = 200;

/** A price's name as the page shows it: Tencent's Chinese as it came, else the English in the app's language (the
 * market's names), the English beside it when they differ. */
const shownName = (p: Priced) => p.local ?? itemName(p.en ?? "");

/** The prices the patch writes, dearest first, as the market lists them: items or uniques, found by either name. */
function PriceList(props: { set: PriceSet; tencent: boolean }) {
  const kind = signal<"items" | "uniques">("items");
  const query = signal("");
  const rows = () => {
    const q = query().trim().toLowerCase();
    const list = kind() === "uniques" ? props.set.uniques : props.set.items;
    return [...list]
      .filter((p) => !q || `${shownName(p)} ${p.en ?? ""}`.toLowerCase().includes(q))
      .sort((a, b) => b.value - a.value)
      .slice(0, LIST_ROWS);
  };
  return (
    <Card title={t("patch.list")} bodyClass="p-4 gap-3" testID="patch-list">
      <View class="flex-row items-center gap-3">
        <If when={!props.tencent}>
          <Segmented
            label={t("patch.list")}
            value={kind()}
            onChange={(k) => kind.set(k)}
            items={[
              { value: "items" as const, label: `${t("patch.scope.items")} ${props.set.items.length}` },
              { value: "uniques" as const, label: `${t("patch.scope.uniques")} ${props.set.uniques.length}` },
            ]}
          />
        </If>
        <Input value={query()} onChange={(v) => query.set(v)} placeholder={t("patch.search")} icon="search" accessibilityLabel={t("patch.search")} class="w-72" />
        <Text class="flex-1 text-right text-xs text-muted-foreground">{t("patch.listHint", { n: LIST_ROWS })}</Text>
      </View>
      <View>
        <Each of={rows()} key={(p) => `${p.local ?? ""}|${p.en ?? ""}`}>
          {(p) => (
            <View class="min-h-8 flex-row items-center gap-3 border-b border-border/50 px-1">
              <Text class="flex-1 truncate text-sm text-foreground">{shownName(p())}</Text>
              <If when={p().en && p().en !== shownName(p())}>
                <Text class="flex-1 truncate text-xs text-muted-foreground">{p().en!}</Text>
              </If>
              <Text class="w-28 text-right text-sm font-semibold tabular-nums text-primary">{p().label}</Text>
            </View>
          )}
        </Each>
        <If when={!rows().length}>
          <Text class="py-4 text-center text-sm text-muted-foreground">{t("patch.listEmpty")}</Text>
        </If>
      </View>
    </Card>
  );
}

/** One game's tab. */
function GamePanel(props: { game: Kept }) {
  const busy = signal<"apply" | "restore" | null>(null);
  // How far a patch is: fetching the prices, then the native side's steps (`Pob.pricePatchProgress`).
  const progress = signal<{ step: string; done: number; total: number } | null>(null);
  const last = signal<Outcome | null>(null);
  const opened = signal<string[]>([]);
  const failed = () => {
    const i = installs()[props.game.root];
    return i && "error" in i ? i.error : null;
  };
  const language = (i: Install) => props.game.language ?? i.language ?? i.languages[0] ?? "en";
  const scope = (): Scope => props.game.scope ?? "all";
  // The prices are fetched as the tab shows, once a run (Refresh asks again).
  let asked = "";
  const priced = (i: Install) => {
    const key = `${i.game}:${i.tencent}`;
    if (asked !== key) {
      asked = key;
      void loadPrices(i.game, i.tencent).catch(() => {});
    }
    return priceState(i.game, i.tencent);
  };
  const run = async (i: Install) => {
    busy.set("apply");
    progress.set({ step: "prices", done: 0, total: 7 });
    const timer = setInterval(() => {
      const json = Pob.pricePatchProgress();
      if (json) {
        const p = JSON.parse(json) as { step: string; done: number; total: number };
        progress.set({ step: p.step, done: p.done + 1, total: p.total + 1 });
      }
    }, 200);
    try {
      const set = await loadPrices(i.game, i.tencent);
      const done = await apply({
        root: i.root,
        language: language(i),
        items: scope() === "uniques" ? [] : set.items,
        uniques: scope() === "items" ? [] : set.uniques,
        source: set.source,
        pricesAt: set.at,
      });
      last.set(done);
      toast(t("patch.done", { items: done.items, uniques: done.uniques }));
      await refresh(i.root);
    } catch (e) {
      toast(errorText(e), "error");
    } finally {
      clearInterval(timer);
      progress.set(null);
      busy.set(null);
    }
  };
  const undo = async (i: Install) => {
    if (!(await confirm({ title: t("patch.restoreTitle"), description: t("patch.restoreAsk"), action: t("patch.restore") }))) return;
    busy.set("restore");
    try {
      toast((await restore(i.root)) ? t("patch.restored") : t("patch.nothingToRestore"));
      last.set(null);
      await refresh(i.root);
    } catch (e) {
      toast(errorText(e), "error");
    } finally {
      busy.set(null);
    }
  };
  return (
    <View class="gap-4" testID="patch-game">
      <If when={failed()}>{(e) => <ErrorState message={errorText(e())} onRetry={() => refresh(props.game.root)} />}</If>
      <If when={installOf(props.game.root)} else={failed() ? undefined : <Spinner />}>
        {(i) => (
          <View class="gap-4">
            {/* the client */}
            <Card bodyClass="p-4 gap-3">
              <View class="flex-row items-center gap-3">
                <Text class="font-display text-lg text-foreground">{gameName(i())}</Text>
                <Badge label={realmName(i())} tone="primary" />
                <Badge label={i().ggpk ? "Content.ggpk" : "Bundles2"} />
                <View class="flex-1" />
                <IconButton icon="folder-open" size="sm" label={t("patch.openFolder")} onPress={() => Pob.openDir(props.game.root)} />
                <IconButton icon="trash" size="sm" label={t("patch.forget")} onPress={() => removeGame(props.game.root)} />
              </View>
              <Text class="text-sm text-muted-foreground">{props.game.root}</Text>
            </Card>
            <View class="flex-row flex-wrap items-start gap-4">
              {/* what the patch labels, and doing it */}
              <Card title={t("patch.content")} class="min-w-80 flex-1" bodyClass="p-4 gap-4">
                <Field label={t("patch.scope.title")}>
                  <ScopeChoice value={scope()} onChange={(s) => chooseScope(props.game.root, s)} tencent={i().tencent} />
                </Field>
                <Field label={t("patch.language")} hint={language(i()) === "en" ? t("patch.englishHint") : t("patch.languageHint")}>
                  <Select
                    label={t("patch.language")}
                    value={language(i())}
                    onChange={(v) => chooseLanguage(props.game.root, v)}
                    options={i().languages.map((l) => ({ value: l, title: LANGUAGE_NAMES[l] ?? l }))}
                    class="w-56"
                  />
                </Field>
                <View class="flex-row items-center gap-3">
                  <Button
                    label={i().patch ? t("patch.update") : t("patch.apply")}
                    icon="wand-sparkles"
                    variant="primary"
                    busy={busy() === "apply"}
                    disabled={!!busy() || !priced(i())?.set}
                    onPress={() => run(i())}
                    testID="patch-apply"
                  />
                  <If when={i().patch}>
                    <Button label={t("patch.restore")} icon="rotate-ccw" busy={busy() === "restore"} disabled={!!busy()} onPress={() => undo(i())} />
                  </If>
                </View>
                <If when={progress()}>
                  {(p) => (
                    <View class="gap-1.5" testID="patch-progress">
                      <ProgressBar value={p().done / p().total} accessibilityLabel={t("patch.progress")} />
                      <Text class="text-xs tabular-nums text-muted-foreground">{`${tx(`patch.step.${p().step}`)} · ${p().done + 1}/${p().total}`}</Text>
                    </View>
                  )}
                </If>
                <Text class="text-xs text-muted-foreground">{t("patch.closeGame")}</Text>
              </Card>
              {/* the prices, and the patch installed */}
              <Card
                title={t("patch.prices")}
                class="min-w-80 flex-1"
                bodyClass="p-4 gap-3"
                actions={<IconButton icon="refresh-cw" size="sm" label={t("patch.refresh")} disabled={priced(i())?.loading} onPress={() => void loadPrices(i().game, i().tencent, true).catch(() => {})} />}
              >
                <Line label={t("patch.source")}>
                  <Text class="text-sm text-foreground">{i().tencent ? "poecurrency.top" : "poe.ninja"}</Text>
                </Line>
                <Line label={t("patch.league")}>
                  <Text class="text-sm text-foreground">{priced(i())?.set?.league || t("patch.currentLeague")}</Text>
                </Line>
                <Line label={t("patch.pricesAt")}>
                  <If when={priced(i())?.set} else={priced(i())?.error ? <Text class="text-sm text-destructive">{priced(i())!.error!}</Text> : <Spinner size="sm" />}>
                    {(set) => <Text class="text-sm tabular-nums text-foreground">{whenAgo(set().at)}</Text>}
                  </If>
                </Line>
                <If when={priced(i())?.set}>
                  {(set) => (
                    <Line label={t("patch.count")}>
                      <Text class="text-sm tabular-nums text-foreground">
                        {i().tencent ? t("patch.countItems", { items: set().items.length }) : t("patch.countBoth", { items: set().items.length, uniques: set().uniques.length })}
                      </Text>
                    </Line>
                  )}
                </If>
                <Separator />
                <Line label={t("patch.status")}>
                  <If when={i().patch} else={<Text class="text-sm text-muted-foreground">{t("patch.none")}</Text>}>
                    {(p) => (
                      <View class="gap-1">
                        <Text class="text-sm tabular-nums text-foreground">{t("patch.patchedAt", { when: whenAgo(new Date(p().at * 1000).toISOString()) })}</Text>
                        <If when={p().pricesAt}>
                          <Text class="text-xs tabular-nums text-muted-foreground">{t("patch.usedPrices", { when: when(p().pricesAt) })}</Text>
                        </If>
                        <Text class="text-xs tabular-nums text-muted-foreground">{t("patch.countBoth", { items: p().items, uniques: p().uniques })}</Text>
                      </View>
                    )}
                  </If>
                </Line>
                <If when={last()?.unmatched.length}>
                  <Accordion value={opened()} onChange={(v) => opened.set(v)}>
                    <AccordionItem value="unmatched" header={<Text class="text-sm text-muted-foreground">{t("patch.unmatched", { n: last()!.unmatched.length })}</Text>}>
                      <Text class="text-xs text-muted-foreground">{last()!.unmatched.join(" · ")}</Text>
                    </AccordionItem>
                  </Accordion>
                </If>
              </Card>
            </View>
            <If when={priced(i())?.set}>{(set) => <PriceList set={set()} tencent={i().tencent} />}</If>
          </View>
        )}
      </If>
    </View>
  );
}

/** The tool's page, headed as the market's pages are (market/ui/Page.tsx), its games' tabs under the header. */
function Screen(props: { actions: JSX.Element; tabs?: JSX.Element; children: JSX.Element }) {
  return (
    <View selectable testID="page-patch" class="flex-1 bg-background">
      <View class="h-12 flex-row items-center gap-3 border-b border-border bg-card px-4">
        <Text role="header" class="shrink truncate font-display text-lg tracking-widest text-primary">
          {t("patch.title")}
        </Text>
        <Text class="flex-1 truncate text-sm text-muted-foreground">{t("patch.subtitle")}</Text>
        <View class="flex-row items-center gap-2">{props.actions}</View>
      </View>
      {props.tabs}
      <Scroll class="flex-1" contentClass="gap-4 p-4" scrollbar>
        {props.children}
      </Scroll>
      <View class="border-t border-border bg-card px-4 py-1.5">
        <Text class="text-xs text-muted-foreground">{`${t("patch.notes")} ${t("common.notAffiliated")}`}</Text>
      </View>
    </View>
  );
}

export function PatchView() {
  followLanguage();
  const loaded = signal<string | null>(null);
  void loadGames().then(
    () => loaded.set(""),
    (e) => loaded.set(errorText(e)),
  );
  const chosen = signal<string | null>(null);
  // Each game kept is read once (again after a patch: `refresh`).
  const read = new Set<string>();
  const list = (): Kept[] => {
    const all = kept() ?? [];
    for (const g of all) {
      if (!read.has(g.root)) {
        read.add(g.root);
        void refresh(g.root);
      }
    }
    return all;
  };
  const shown = (): Kept | undefined => list().find((g) => g.root === chosen()) ?? list()[0];
  const add = async () => {
    const root = await Pob.pickDir();
    if (!root) return;
    try {
      await inspect(root);
      addGame(root);
      chosen.set(root);
    } catch (e) {
      toast(t("patch.notAGame", { error: errorText(e) }), "error");
    }
  };
  return (
    <Screen
      actions={<Button label={t("patch.add")} icon="folder-plus" size="sm" onPress={add} testID="patch-add" />}
      tabs={
        <If when={list().length}>
          <Tabs
            label={t("patch.games")}
            items={list().map((g) => ({ value: g.root, label: tabLabel(g.root, list()) }))}
            value={shown()?.root ?? ""}
            onChange={(root: string) => chosen.set(root)}
            class="h-9 border-b border-border bg-background px-1"
          />
        </If>
      }
    >
      <Text class="text-sm text-muted-foreground">{t("patch.intro")}</Text>
      <If when={loaded() !== null} else={<Spinner />}>
        <If when={!loaded()} else={<ErrorState message={loaded()!} />}>
          <If
            when={shown()}
            else={<Empty icon="folder-open" title={t("patch.noGames")} description={t("patch.noGamesHint")} action={<Button label={t("patch.add")} icon="folder-plus" onPress={add} />} />}
          >
            {(g) => (
              <Each of={[g()]} key={(x) => x.root}>
                {(x) => <GamePanel game={x()} />}
              </Each>
            )}
          </If>
        </If>
      </If>
    </Screen>
  );
}
