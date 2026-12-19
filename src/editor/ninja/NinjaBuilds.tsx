// The build list's Popular: what a league plays most, from poe.ninja (core.ts), each a press away from its
// characters on poe.ninja's own pages, shown in a window of POBT's as poelab's lab layout is (Lab.tsx); the character
// the page shows is opened in the build editor from there.
import { Clipboard, effect, openUrl, Scroll, signal, Text, View, WebView, type WebViewRef } from "nsh";
import { later } from "../../ui/later";
import { isAvailable as desktop, Window, type WindowRef } from "nsh/desktop";
import { Button, Empty, ErrorState, Icon, IconButton, Select, SkeletonList, toast } from "../../ui";
import { BODY, C } from "../../ui/launcher";
import { WASH } from "../../ui/motion";
import { openTab } from "../../app-settings";
import { nsmetry } from "../../analytics";
import { language, t, tr } from "../i18n";
import { openBuild, service, startService } from "../session";
import { buildsPage, CHARACTER_SCRIPT, characterOf, leagueName, NINJA_HOSTS, type NinjaCharacter, type NinjaGame, type NinjaStat, type NinjaWords, readNinjaMessage } from "./core";
import names from "./data/names.zh-CN.json";
import { loadNinjaLeagues, ninjaError, ninjaLeagues, ninjaLoading } from "./store";

/** The league chosen in Popular, by game: the first poe.ninja lists until one is. */
const chosen = signal<Partial<Record<NinjaGame, string>>>({});

const percent = (n: number) => `${n.toFixed(n < 10 ? 2 : 1)}%`;

/** The game's classes and leagues in Tencent's words, in Simplified Chinese: each game's own, as they differ. */
const words = (game: NinjaGame): NinjaWords | undefined => (language() === "zh-rCN" ? (names as Record<NinjaGame, NinjaWords>)[game] : undefined);

/** A class or ascendancy in the language in use: the game's own word, else the dictionary's. */
const classIn = (game: NinjaGame, en: string) => words(game)?.classes[en] ?? tr(en);

/** A class and skill of the league: its rank, class (in gold), skill, its share as a bar and a number, its trend. */
function StatRow(props: { game: NinjaGame; rank: number; stat: NinjaStat; top: number; onOpen: () => void }) {
  const s = () => props.stat;
  const hover = signal(false);
  const trend = () => (s().trend > 0 ? "popularRising" : s().trend < 0 ? "popularFalling" : "popularSteady");
  return (
    <View
      role="button"
      accessibilityLabel={[classIn(props.game, s().cls), s().skill ? tr(s().skill) : "", percent(s().percentage)].filter(Boolean).join(" · ")}
      onPress={props.onOpen}
      onMouseEnter={() => hover.set(true)}
      onMouseLeave={() => hover.set(false)}
      class={`h-11 flex-row items-center gap-3 pr-4 pl-3 ${WASH}`}
      style={{ backgroundColor: hover() ? "rgba(177,141,78,0.10)" : undefined }}
    >
      <Text class="w-6 text-right" style={{ fontFamily: BODY, fontSize: 13, color: C.dim }}>
        {String(props.rank)}
      </Text>
      <Text class="w-44 truncate" style={{ fontFamily: BODY, fontSize: 14, color: C.gold }}>
        {classIn(props.game, s().cls)}
      </Text>
      <Text class="flex-1 truncate" style={{ fontFamily: BODY, fontSize: 14, color: C.text }}>
        {s().skill ? tr(s().skill) : ""}
      </Text>
      <View class="w-40 flex-row items-center gap-2">
        <View class="h-1.5 flex-1 overflow-hidden rounded-full" style={{ backgroundColor: "rgba(177,141,78,0.15)" }}>
          <View class="h-full rounded-full" style={{ width: `${Math.max(2, (s().percentage / props.top) * 100)}%`, backgroundColor: C.trimHi }} />
        </View>
        <Text class="w-14 text-right" style={{ fontFamily: BODY, fontSize: 13, color: C.muted }}>
          {percent(s().percentage)}
        </Text>
      </View>
      <View class="w-5 items-center">
        <If when={s().trend !== 0} else={<Icon name="minus" size="sm" tone="muted" label={t(trend())} />}>
          <Icon name={s().trend > 0 ? "trending-up" : "trending-down"} size="sm" tone={s().trend > 0 ? "up" : "down"} label={t(trend())} />
        </If>
      </View>
      <Icon name="external-link" size="sm" tone="trim" />
    </View>
  );
}

/** Popular, in the build list's card: the leagues poe.ninja has statistics of, the one chosen's most played classes and
 * skills, each opening its characters on poe.ninja. */
export function PopularBuilds(props: { game: NinjaGame }) {
  effect(() => {
    const game = props.game;
    later(() => loadNinjaLeagues(game));
  });
  const league = () => {
    const list = ninjaLeagues();
    return list.find((l) => l.url === chosen()[props.game]) ?? list[0];
  };
  const open = (filter?: { cls?: string; skill?: string }) => {
    const l = league();
    if (!l) return;
    nsmetry.track("ninja_builds", { game: props.game, filtered: filter ? "1" : "0" });
    void openNinja(props.game, buildsPage(props.game, l.url, filter));
  };
  return (
    <View class="flex-1 gap-2">
      <View class="flex-row items-center gap-3 px-3">
        <Select
          label={t("popularLeague")}
          options={ninjaLeagues().map((l) => ({ value: l.url, title: leagueName(l.name, words(props.game)) }))}
          value={league()?.url ?? null}
          onChange={(v) => chosen.set({ ...chosen(), [props.game]: v })}
          class="w-64"
        />
        <If when={league()}>
          {(l) => (
            <Text style={{ fontFamily: BODY, fontSize: 12, color: C.muted }}>
              {t("popularCharacters").replace("{n}", l().total.toLocaleString())}
            </Text>
          )}
        </If>
        <View class="flex-1" />
        <IconButton icon="refresh-cw" label={t("popularRetry")} onPress={() => void loadNinjaLeagues(props.game, true)} />
        <Button label={t("popularAll")} icon="globe" disabled={!league()} onPress={() => open()} />
      </View>
      <Text class="px-3" style={{ fontFamily: BODY, fontSize: 12, color: C.dim }}>
        {t("popularHint")}
      </Text>
      <If
        when={league()}
        else={
          <If when={ninjaLoading()} else={
            <If when={ninjaError()} else={<Empty class="flex-1" icon="users" title={t("popularNone")} description="" />}>
              {(e) => (
                <View class="flex-1 justify-center">
                  <ErrorState message={t("popularFailed")} detail={e()} onRetry={() => void loadNinjaLeagues(props.game, true)} />
                </View>
              )}
            </If>
          }>
            <View class="px-3">
              <SkeletonList rows={8} rowClass="h-9" />
            </View>
          </If>
        }
      >
        {(l) => (
          <Scroll class="flex-1" scrollbar>
            <Each of={l().stats} key={(s: NinjaStat) => `${s.cls}|${s.skill ?? ""}`}>
              {(s, i) => <StatRow game={props.game} rank={i() + 1} stat={s()} top={l().stats[0]?.percentage || 1} onOpen={() => open({ cls: s().cls, skill: s().skill })} />}
            </Each>
          </Scroll>
        )}
      </If>
    </View>
  );
}

let browser: WindowRef | null = null;
/** The page shown in poe.ninja's window, set again when Popular opens another. */
const ninjaPage = signal("");
const ninjaGame = signal<NinjaGame>("poe1");

/** Opens poe.ninja's `url` in POBT's window where windows and a web view show pages (that window, if open, goes to
 * it), else in the system's browser. */
export async function openNinja(game: NinjaGame, url: string): Promise<void> {
  if (!desktop || !(await WebView.available())) {
    void openUrl(url);
    toast(t("ninjaInBrowser"), "info");
    return;
  }
  ninjaGame.set(game);
  ninjaPage.set(url);
  if (browser) {
    browser.focus();
    return;
  }
  const close = () => {
    const w = browser;
    browser = null;
    w?.close();
  };
  browser = Window.open(() => <NinjaBrowser onClose={close} />, {
    id: "poe-ninja",
    kind: "normal",
    title: "poe.ninja · POBT",
    defaultSize: { width: 1280, height: 880 },
    restoreBounds: true,
  });
  browser.on("close", () => (browser = null));
}

/** Opens a character's build from poe.ninja in the build editor, on its game's Path of Building, and shows it. */
async function openCharacter(c: NinjaCharacter, game: NinjaGame) {
  if (service.state() !== "ready" || service.game() !== game) await startService(game);
  openTab("pob");
  await openBuild(c.code, c.name);
  nsmetry.track("ninja_open", { game });
  Window.get("main")?.focus();
  toast(t("ninjaOpened").replace("{name}", c.name ?? t("ninjaUnknown")), "success");
}

/** poe.ninja's pages, in a window of POBT's: back, forward and reload; the character the page shows (handed over by
 * `CHARACTER_SCRIPT`) with Open in POBT. */
function NinjaBrowser(props: { onClose: () => void }) {
  let web: WebViewRef | undefined;
  const found = signal<NinjaCharacter | null>(null);
  const at = signal("");
  const nav = signal({ back: false, forward: false });
  const busy = signal(false);
  // a character is the one the page shows: going to another page forgets it, unless it is the same character's
  const shown = () => {
    const c = found();
    if (!c) return null;
    const here = characterOf(at());
    const from = characterOf(c.page);
    return !here || !from || (here.account === from.account && here.name === from.name) ? c : null;
  };
  const take = (data: string) => {
    const c = readNinjaMessage(data);
    if (c) found.set(c);
  };
  const open = async () => {
    const c = shown();
    if (!c || busy()) return;
    busy.set(true);
    try {
      await openCharacter(c, ninjaGame());
    } catch (e) {
      toast(String(e instanceof Error ? e.message : e), "error");
    } finally {
      busy.set(false);
    }
  };
  const who = () => {
    const c = shown();
    if (!c) return "";
    return [c.name ?? t("ninjaUnknown"), c.cls ? classIn(ninjaGame(), c.cls) : "", c.level ? `${t("level")} ${c.level}` : ""].filter(Boolean).join(" · ");
  };
  return (
    <View class="flex-1 bg-background">
      <View class="flex-row items-center gap-2 border-b border-border bg-card px-3 py-2">
        <IconButton icon="chevron-left" size="sm" label={t("ninjaBack")} disabled={!nav().back} onPress={() => web?.goBack()} />
        <IconButton icon="chevron-right" size="sm" label={t("ninjaForward")} disabled={!nav().forward} onPress={() => web?.goForward()} />
        <IconButton icon="refresh-cw" size="sm" label={t("ninjaReload")} onPress={() => web?.reload()} />
        <If when={shown()} else={<Text class="flex-1 text-xs text-muted-foreground">{t("ninjaHint")}</Text>}>
          <Text class="flex-1 truncate text-sm text-primary">{who()}</Text>
          <IconButton
            icon="copy"
            label={t("copyCode")}
            onPress={() => {
              const c = shown();
              if (c) void Clipboard.writeText(c.code).then(() => toast(t("copied"), "success"));
            }}
          />
          <Button label={t("ninjaOpen")} icon="download" variant="primary" busy={busy()} onPress={() => void open()} />
        </If>
        <IconButton icon="x" size="sm" label={t("ninjaClose")} onPress={props.onClose} />
      </View>
      <WebView
        ref={(r) => (web = r)}
        class="flex-1"
        src={ninjaPage()}
        allowNavigation={NINJA_HOSTS}
        injectedJavaScriptBeforeContentLoaded={CHARACTER_SCRIPT}
        onMessage={(e) => take(e.data)}
        onNavigationStateChange={(e) => {
          at.set(e.url);
          nav.set({ back: e.canGoBack, forward: e.canGoForward });
        }}
        onError={(e) => toast(e.message, "error")}
      />
    </View>
  );
}
