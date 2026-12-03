// The price patch (Tools → Price patch): prices written into the game's own item names, so the game shows them on
// the ground, in tooltips and in the stash (`神圣石 ‹172C›`). One card a game installed: what it is, its names'
// language, the patch installed; Patch writes today's prices (Tencent's client: poecurrency.top's; the others':
// poe.ninja's), Restore puts the game's names back. The game must be closed; an update of the game undoes the patch.
import { type JSX, resource, Scroll, signal, Text, View } from "nsh";
import { Pob } from "pobt/native";
import { t } from "nsh/i18n";
import { Accordion, AccordionItem, Badge, Button, Card, confirm, Empty, ErrorState, Field, IconButton, Select, Spinner, toast } from "../ui";
import { Disclaimer } from "../market/ui/Page";
import { ago } from "../market/ui/format";
import { pricesFor } from "./prices";
import { addGame, apply, chooseLanguage, inspect, type Install, type Kept, kept, loadGames, type Outcome, removeGame, restore } from "./store";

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

/** An error as the page says it: the game running in words, the others as they came. */
function errorText(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  return m === "game-running" ? t("patch.gameRunning") : m;
}

function GameCard(props: { game: Kept }) {
  const info = resource(
    () => props.game.root,
    (root) => inspect(root),
  );
  const busy = signal<"apply" | "restore" | null>(null);
  const last = signal<Outcome | null>(null);
  const opened = signal<string[]>([]);
  const language = () => props.game.language ?? info()?.language ?? info()?.languages[0] ?? "en";
  const run = async (i: Install) => {
    busy.set("apply");
    try {
      const prices = await pricesFor(i.game, i.tencent);
      const done = await apply({ root: i.root, language: language(), items: prices.items, uniques: prices.uniques });
      last.set(done);
      toast(t("patch.done", { items: done.items, uniques: done.uniques }));
      info.refetch();
    } catch (e) {
      toast(errorText(e), "error");
    } finally {
      busy.set(null);
    }
  };
  const undo = async (i: Install) => {
    if (!(await confirm({ title: t("patch.restoreTitle"), description: t("patch.restoreAsk"), action: t("patch.restore") }))) return;
    busy.set("restore");
    try {
      toast((await restore(i.root)) ? t("patch.restored") : t("patch.nothingToRestore"));
      last.set(null);
      info.refetch();
    } catch (e) {
      toast(errorText(e), "error");
    } finally {
      busy.set(null);
    }
  };
  return (
    <Card testID="patch-game">
      <View class="gap-3">
        <View class="flex-row items-center gap-2">
          <Text class="flex-1 truncate text-sm text-foreground">{props.game.root}</Text>
          <IconButton icon="folder-open" size="sm" label={t("patch.openFolder")} onPress={() => Pob.openDir(props.game.root)} />
          <IconButton icon="x" size="sm" label={t("patch.forget")} onPress={() => removeGame(props.game.root)} />
        </View>
        <If when={info.error()}>
          <Text class="text-sm text-destructive">{errorText(info.error())}</Text>
        </If>
        <If when={info()} else={info.error() ? undefined : <Spinner size="sm" />}>
          {(i) => (
            <View class="gap-3">
              <View class="flex-row flex-wrap items-center gap-2">
                <Badge label={i().game === "poe2" ? "Path of Exile 2" : "Path of Exile"} tone="primary" />
                <Badge label={i().tencent ? t("patch.tencent") : t("patch.official")} />
                <Badge label={i().ggpk ? "Content.ggpk" : "Bundles2"} />
                <Text class="text-xs text-muted-foreground">{i().tencent ? t("patch.fromPoecurrency") : t("patch.fromNinja")}</Text>
              </View>
              <Field label={t("patch.language")} hint={language() === "en" ? t("patch.englishHint") : t("patch.languageHint")}>
                <Select
                  label={t("patch.language")}
                  value={language()}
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
                  disabled={!!busy()}
                  onPress={() => run(i())}
                  testID="patch-apply"
                />
                <If when={i().patch}>
                  <Button label={t("patch.restore")} icon="rotate-ccw" busy={busy() === "restore"} disabled={!!busy()} onPress={() => undo(i())} />
                </If>
                <Text class="flex-1 text-sm text-muted-foreground">
                  {i().patch
                    ? t("patch.installed", { items: i().patch!.items, uniques: i().patch!.uniques, ago: ago(new Date(i().patch!.at * 1000).toISOString()) })
                    : t("patch.none")}
                </Text>
              </View>
              <If when={last()?.unmatched.length}>
                <Accordion value={opened()} onChange={(v) => opened.set(v)}>
                  <AccordionItem value="unmatched" header={<Text class="text-sm text-muted-foreground">{t("patch.unmatched", { n: last()!.unmatched.length })}</Text>}>
                    <Text class="text-xs text-muted-foreground">{last()!.unmatched.join(" · ")}</Text>
                  </AccordionItem>
                </Accordion>
              </If>
            </View>
          )}
        </If>
      </View>
    </Card>
  );
}

/** The tool's page, headed as the market's pages are (market/ui/Page.tsx) but under no navigation of its own. */
function Screen(props: { title: string; subtitle: string; actions: JSX.Element; children: JSX.Element }) {
  return (
    <View selectable testID="page-patch" class="flex-1 bg-background">
      <View class="h-12 flex-row items-center gap-3 border-b border-border bg-card px-3">
        <Text role="header" class="shrink truncate font-display text-lg tracking-widest text-primary">
          {props.title}
        </Text>
        <Text class="flex-1 truncate text-sm text-muted-foreground">{props.subtitle}</Text>
        <View class="flex-row items-center gap-2">{props.actions}</View>
      </View>
      <Scroll class="flex-1" contentClass="gap-4 p-4" scrollbar>
        {props.children}
      </Scroll>
      <Disclaimer />
    </View>
  );
}

export function PatchView() {
  const games = resource(() => loadGames());
  const add = async () => {
    const root = await Pob.pickDir();
    if (!root) return;
    try {
      await inspect(root);
      addGame(root);
    } catch (e) {
      toast(t("patch.notAGame", { error: errorText(e) }), "error");
    }
  };
  return (
    <Screen title={t("patch.title")} subtitle={t("patch.subtitle")} actions={<Button label={t("patch.add")} icon="folder-plus" size="sm" onPress={add} testID="patch-add" />}>
      <Text class="max-w-3xl text-sm text-muted-foreground">{t("patch.intro")}</Text>
      <If when={games.error()}>{(e) => <ErrorState message={errorText(e())} onRetry={() => games.refetch()} />}</If>
      <If when={kept()} else={games.error() ? undefined : <Spinner />}>
        {(list) => (
          <If when={list().length} else={<Empty icon="folder-open" title={t("patch.noGames")} description={t("patch.noGamesHint")} action={<Button label={t("patch.add")} icon="folder-plus" onPress={add} />} />}>
            <View class="max-w-3xl gap-3">
              <Each of={list()} key={(g) => g.root}>
                {(g) => <GameCard game={g()} />}
              </Each>
            </View>
          </If>
        )}
      </If>
      <Text class="max-w-3xl text-xs text-muted-foreground">{t("patch.notes")}</Text>
    </Screen>
  );
}
