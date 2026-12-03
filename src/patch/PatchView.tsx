// The price patch, a section of the market (Market → Price patch): the market's prices written into the game's own
// item names, so the game shows them on the ground, in tooltips and in the stash (`神圣石 ‹172C›`). One tab a game
// installed (POE1 · 腾讯服). A tab: the client; on the left what the patch labels (items and uniques, or one of them)
// in which language, Patch (with how far it is) and Restore; on the right the prices it writes, the market's (its
// source, league and age), and the patch installed. A client patches with its own market's prices: one of another
// game or realm than the market shown offers to show its market. The game must be closed; an update of the game puts
// its names back, and the page says so.
import { type JSX, resource, signal, Text, View } from "nsh";
import { Pob } from "pobt/native";
import { t } from "nsh/i18n";
import { Accordion, AccordionItem, Badge, Button, Card, confirm, Empty, ErrorState, Field, Icon, IconButton, ProgressBar, Row, Select, Separator, Spinner, Tabs, toast } from "../ui";
import { chooseMarketRealm, isTencent, realmName, realmsOf } from "../editor/market-realm";
import { checkedAt, engine } from "../market/data/engine";
import { tx } from "../market/data/i18n";
import { chooseGame, currentSource } from "../market/data/source";
import { go } from "../market/nav";
import { ago } from "../market/ui/format";
import { Disclaimer, Page } from "../market/ui/Page";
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
  marketPrices,
  type Outcome,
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

const gameName = (game: "poe1" | "poe2") => (game === "poe2" ? "POE2" : "POE1");
const realmOf = (tencent: boolean) => (tencent ? t("patch.tencent") : t("patch.official"));
/** A client, or a market: `POE1 · 腾讯服`. */
const clientName = (game: "poe1" | "poe2", tencent: boolean) => `${gameName(game)} · ${realmOf(tencent)}`;
const folderName = (root: string) => root.replace(/[\\/]+$/, "").split(/[\\/]/).pop() ?? root;

/** A game's tab: its game and realm once read (its folder's name beside them when another tab has the same), else
 * its folder's name. */
function tabLabel(root: string, all: Kept[]): string {
  const name = (r: string) => {
    const i = installOf(r);
    return i ? clientName(i.game, i.tencent) : folderName(r);
  };
  const own = name(root);
  return all.filter((g) => name(g.root) === own).length > 1 ? `${own} (${folderName(root)})` : own;
}

/** Shows the market of a client: its game, and a realm of its kind (Tencent's, or the official one). */
function showMarketOf(i: Install) {
  const realm = realmsOf(i.game).find((r) => isTencent(r) === i.tencent);
  chooseGame(i.game);
  if (realm) chooseMarketRealm(i.game, realm.id);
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
function ScopeChoice(props: { value: Scope; onChange: (s: Scope) => void }) {
  return (
    <View class="gap-2">
      <Each of={SCOPES}>
        {(s) => (
          <Row selected={props.value === s()} onPress={() => props.onChange(s())} choose class="rounded-(--radius) border border-border px-3 py-2" testID={`patch-scope-${s()}`}>
            <View class="flex-row items-center gap-3">
              <Icon name={props.value === s() ? "circle-check" : "minus"} tone={props.value === s() ? "primary" : "muted"} />
              <View class="flex-1 gap-0.5">
                <Text class="text-sm font-semibold text-foreground">{t(`patch.scope.${s()}`)}</Text>
                <Text class="text-xs text-muted-foreground">{t(`patch.scope.${s()}Hint`)}</Text>
              </View>
            </View>
          </Row>
        )}
      </Each>
    </View>
  );
}

/** One game's tab. */
function GamePanel(props: { game: Kept }) {
  const busy = signal<"apply" | "restore" | null>(null);
  // How far a patch is: the market's prices made labels, then the native side's steps (`Pob.pricePatchProgress`).
  const progress = signal<{ step: string; done: number; total: number } | null>(null);
  const last = signal<Outcome | null>(null);
  const opened = signal<string[]>([]);
  const failed = () => {
    const i = installs()[props.game.root];
    return i && "error" in i ? i.error : null;
  };
  const language = (i: Install) => props.game.language ?? i.language ?? i.languages[0] ?? "en";
  const scope = (): Scope => props.game.scope ?? "all";
  /** Whether the market shown is this client's (its game and its kind of realm). */
  const ownMarket = (i: Install) => currentSource().game === i.game && currentSource().tencent === i.tencent;
  // The prices it writes: the market's, again with each update of it.
  const prices = resource(
    () => [engine.version(), currentSource().key] as const,
    () => marketPrices(currentSource().game),
  );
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
      const set = await marketPrices(i.game);
      const meta = engine.meta();
      const done = await apply({
        root: i.root,
        language: language(i),
        items: scope() === "uniques" ? [] : set.items,
        uniques: scope() === "items" ? [] : set.uniques,
        source: currentSource().key,
        pricesAt: meta?.at ?? "",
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
            <Card bodyClass="p-4 gap-2">
              <View class="flex-row items-center gap-3">
                <Text class="font-display text-lg text-foreground">{clientName(i().game, i().tencent)}</Text>
                <Badge label={i().ggpk ? "Content.ggpk" : "Bundles2"} />
                <View class="flex-1" />
                <IconButton icon="folder-open" size="sm" label={t("patch.openFolder")} onPress={() => Pob.openDir(props.game.root)} />
                <IconButton icon="trash" size="sm" label={t("patch.forget")} onPress={() => removeGame(props.game.root)} />
              </View>
              <Text class="text-sm text-muted-foreground">{props.game.root}</Text>
            </Card>
            {/* an update of the game put its names back */}
            <If when={i().undone}>
              <Card class="border-warning/60" bodyClass="p-4 flex-row items-center gap-3">
                <Icon name="triangle-alert" tone="warning" />
                <Text class="flex-1 text-sm text-foreground">{t("patch.undone")}</Text>
              </Card>
            </If>
            {/* another game's or realm's market is shown */}
            <If when={!ownMarket(i())}>
              <Card class="border-primary/50" bodyClass="p-4 flex-row items-center gap-3">
                <Icon name="info" tone="primary" />
                <Text class="flex-1 text-sm text-foreground">
                  {t("patch.otherMarket", { market: clientName(currentSource().game, currentSource().tencent), client: clientName(i().game, i().tencent) })}
                </Text>
                <Button label={t("patch.showMarket", { market: clientName(i().game, i().tencent) })} variant="gold" size="sm" onPress={() => showMarketOf(i())} testID="patch-show-market" />
              </Card>
            </If>
            <View class="flex-row flex-wrap items-start gap-4">
              {/* what the patch labels, and doing it */}
              <Card title={t("patch.content")} class="min-w-80 flex-1" bodyClass="p-4 gap-4">
                <Field label={t("patch.scope.title")}>
                  <ScopeChoice value={scope()} onChange={(s) => chooseScope(props.game.root, s)} />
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
                    disabled={!!busy() || !ownMarket(i()) || !prices()}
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
                <Text class="text-xs text-muted-foreground">{t("patch.afterUpdate")}</Text>
              </Card>
              {/* the prices it writes, and the patch installed */}
              <Card
                title={t("patch.prices")}
                class="min-w-80 flex-1"
                bodyClass="p-4 gap-3"
                actions={<Button label={t("patch.seePrices")} size="sm" variant="ghost" trailingIcon="chevron-right" onPress={() => go("market")} />}
              >
                <Line label={t("patch.source")}>
                  <Text class="text-sm text-foreground">
                    {`${clientName(currentSource().game, currentSource().tencent)} · ${currentSource().tencent ? t("patch.fromPoecurrency") : t("patch.fromNinja")}`}
                  </Text>
                </Line>
                <Line label={t("patch.league")}>
                  <Text class="text-sm text-foreground">{engine.meta()?.league ?? "—"}</Text>
                </Line>
                <Line label={t("patch.pricesAt")}>
                  <If when={engine.meta()} else={<Spinner size="sm" />}>
                    {(m) => <Text class="text-sm tabular-nums text-foreground">{whenAgo(checkedAt(m()))}</Text>}
                  </If>
                </Line>
                <If when={prices()}>
                  {(set) => (
                    <Line label={t("patch.count")}>
                      <Text class="text-sm tabular-nums text-foreground">{t("patch.countBoth", { items: set().items.length, uniques: set().uniques.length })}</Text>
                    </Line>
                  )}
                </If>
                <If when={currentSource().tencent}>
                  <Text class="text-xs text-muted-foreground">{t("patch.borrowed")}</Text>
                </If>
                <Separator />
                <Line label={t("patch.status")}>
                  <If when={i().patch} else={<Text class="text-sm text-muted-foreground">{i().undone ? t("patch.undoneShort") : t("patch.none")}</Text>}>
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
          </View>
        )}
      </If>
    </View>
  );
}

export function PatchPage() {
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
    <Page
      title={t("patch.title")}
      subtitle={t("patch.subtitle")}
      testID="page-patch"
      actions={<Button label={t("patch.add")} icon="folder-plus" size="sm" onPress={add} testID="patch-add" />}
      footer={<Disclaimer />}
    >
      <Text class="text-sm text-muted-foreground">{t("patch.intro")}</Text>
      <If when={list().length}>
        <Tabs
          label={t("patch.games")}
          items={list().map((g) => ({ value: g.root, label: tabLabel(g.root, list()) }))}
          value={shown()?.root ?? ""}
          onChange={(root: string) => chosen.set(root)}
          class="h-9 border-b border-border"
        />
      </If>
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
      <Text class="text-xs text-muted-foreground">{t("patch.notes")}</Text>
    </Page>
  );
}
