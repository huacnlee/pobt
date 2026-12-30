// POBT's own build editor on the official Path of Building, running with no window: POB's builds (shared with POB),
// then a build with its sidebar and pages. Every number is POB's; the screens are POBT's.
import { Clipboard, computed, effect, type JSX, keymap, signal, Storage, untracked, View } from "nsh";
import { droppedFile } from "../dropped";
import { usePlannerSync } from "./planner";
import { PlannerDialog } from "./PlannerDialog";
import { ShareDialog } from "./ShareDialog";
import { plannerSync, ps } from "./planner";
import { LoadoutSwitcher } from "./Loadouts";
import { Button, ButtonGroup, Empty, Modal, ProgressBar, Tabs, Text, TextArea, Input, toast, type TabItem } from "../ui";
import { BuildList } from "./BuildList";
import { FADE } from "../ui/motion";
import { t, tr } from "./i18n";
import { AnalysisPage } from "./pages/Analysis";
import { CalcsPage } from "./pages/Calcs";
import { ComparePage } from "./pages/Compare";
import { ConfigPage } from "./pages/Config";
import { InsightsPage } from "./pages/Insights";
import { ItemsPage } from "./pages/Items";
import { NotesPage } from "./pages/Notes";
import { OverviewPage } from "./pages/Overview";
import { TradePage } from "./pages/Trade";
import { SkillsPage } from "./pages/Skills";
import { TreePage } from "./pages/Tree";
import { Pob } from "pobt/native";
import { build, exportCode, openBuild, openBuildFile, saveBuild, service, startService, step, type Game } from "./session";
import { Sidebar } from "./Sidebar";
import { OpenBuilds } from "./OpenBuilds";
import { PobUpdateNotice } from "./PobUpdateNotice";
import { nsmetry } from "../analytics";
import { ON_WEB } from "../on-web";
import { loadArt } from "./art";
import { ColoredText } from "./ColoredText";
import { editorHeader, type GroupKey, groupPages, registerGroupPage } from "../pro/registry";

export type PageKey = "overview" | "tree" | "skills" | "items" | "calcs" | "config" | "notes" | "analysis" | "trade" | "compare";
/** The page shown: kept across builds, as POB keeps its tab. Pages read it to load only while shown. */
export const page = signal<PageKey>((Pob.devEnv("POBT_PAGE") as PageKey) || "tree");
// the page shown, kept for the screens loaded again in a running POBT (session.ts resumeOpenBuild)
const PAGE_KEY = "editor.page";
/** The page shown before the screens were loaded again. */
export const lastPage = () => Storage.getItem(PAGE_KEY).then((p) => (p as PageKey | null) ?? null, () => null);
/** The page chosen in each group of tools (the build taken apart, against the trade sites, against other builds), kept
 * as the page is; the pages are those registered (src/pro/registry.ts). */
export const insightPage = signal("multipliers");
export const tradePage = signal("outfit");
export const comparePage = signal("match");
const CHOSEN: Record<GroupKey, typeof insightPage> = { analysis: insightPage, trade: tradePage, compare: comparePage };
/** The page a group shows: the one chosen, when the group has it, else its first. */
export function groupPage(group: GroupKey): string {
  const pages = groupPages(group);
  const chosen = CHOSEN[group]();
  return pages.some((p) => p.key === chosen) ? chosen : (pages[0]?.key ?? chosen);
}
/** Shows a group's page (the palette's way to it). */
export function openGroupPage(group: GroupKey, key: string) {
  CHOSEN[group].set(key);
  page.set(group);
}
/** Whether a group's page is the one on screen: such a page loads only then. */
export const insightShown = (key: string): boolean => page() === "analysis" && groupPage("analysis") === key;
export const compareShown = (key: string): boolean => page() === "compare" && groupPage("compare") === key;
export const tradeShown = (key: string): boolean => page() === "trade" && groupPage("trade") === key;

// The free app's page of a group: the AI analysis, under Analysis.
if (!ON_WEB) registerGroupPage("analysis", { key: "ai", label: () => t("aiTab"), order: 50, render: () => <AnalysisPage /> });
type EditorView = "list" | "import" | "build";
/** The build open in POB, by its file (its name, for one never saved); null without one. */
const openKey = computed(() => {
  const summary = build.open() ? build.sidebar()?.summary : undefined;
  return summary ? (summary.path ?? summary.name) : null;
});
/** The view chosen, and the build open when it was chosen. */
const chosenView = signal<{ view: EditorView; key: string | null }>({ view: "list", key: null });
/** What the editor shows: POB's builds (first), a pasted build code to open, or the open build. Another build open in
 * POB shows at once, whoever opened it (the builds list, the trade link page, an AI agent): a build other than the one
 * open when a view was chosen; going back to the list leaves the same build open, and the list stays. */
const view = Object.assign(
  (): EditorView => {
    const key = openKey();
    const c = chosenView();
    return key && key !== c.key ? "build" : c.view;
  },
  { set: (v: EditorView) => chosenView.set({ view: v, key: untracked(openKey) }) },
);

/** Shows the builds, the import of a build code, or the build open (the palette's way to them). */
export const showEditorView = (v: EditorView) => view.set(v);
/** Save As's dialog, open (the header's button, the palette). */
export const savingAs = signal(false);

/** The title bar's back, a level up: from a build or the import to the builds; false on the builds (the launcher is
 * next). */
export function editorBack(): boolean {
  if (view() === "list") return false;
  view.set("list");
  return true;
}
/** What the title bar's back leads to, when it is not the launcher. */
export const editorBackLabel = (): string | undefined => (view() === "list" ? undefined : t("backToBuilds"));
/** The screen the editor shows, for analytics: the builds, the import, or the open build's page. */
export const editorScreen = (): string =>
  view() === "list"
    ? "builds"
    : view() === "import"
      ? "import"
      : page() === "analysis" || page() === "trade" || page() === "compare"
        ? `${page()}/${groupPage(page() as GroupKey)}`
        : page();

function Starting() {
  return (
    <View class="flex-1 items-center justify-center gap-4 p-8">
      <If
        when={service.state() === "failed"}
        else={
          <View class="w-96 gap-3">
            <Text variant="title" class="text-center">
              {t("loadingData")}
            </Text>
            <ProgressBar value={null} />
          </View>
        }
      >
        <Empty class="flex-1" title={t("dataFailed")} description={service.error()} />
      </If>
    </View>
  );
}

function OpenBuild(props: { onCancel: () => void }) {
  const text = signal("");
  const busy = signal(false);
  const own = signal("");
  // Its own failure, or the one of the build opened for it (POBT_BUILD).
  const error = Object.assign(() => own() || build.error(), { set: own.set });
  const open = async () => {
    if (!text().trim() || busy()) return;
    busy.set(true);
    error.set("");
    try {
      await openBuild(text());
      nsmetry.track("build_import", { game: service.game() ?? "" });
      view.set("build");
    } catch (e) {
      error.set(String((e as Error).message ?? e));
    } finally {
      busy.set(false);
    }
  };
  return (
    <View class="flex-1 items-center justify-center p-8">
      <View class="w-full max-w-xl gap-3 rounded-(--radius) border border-border bg-card p-5">
        <Text variant="title">{t("importTitle")}</Text>
        <Text tone="muted">{`${t("importHint")} ${t("dropBuild")}`}</Text>
        <TextArea
          value={text()}
          onChange={(v) => text.set(v)}
          placeholder={t("importPlaceholder")}
          accessibilityLabel={t("importPlaceholder")}
          autoFocus
          class="h-36 font-mono text-xs"
        />
        <If when={error()}>
          <Text tone="destructive" variant="caption">
            {`${t("importFailed")}: ${error()}`}
          </Text>
        </If>
        <View class="flex-row justify-end gap-2">
          <Button label={tr("Cancel")} variant="ghost" onPress={props.onCancel} />
          <Button label={t("paste")} onPress={async () => text.set(await Clipboard.readText())} />
          <Button label={t("open")} variant="primary" busy={busy()} disabled={!text().trim()} onPress={() => void open()} />
        </View>
      </View>
    </View>
  );
}

/** Save As: a name for a build never saved (or saved elsewhere), in the builds folder's top. */
function SaveAs(props: { open: boolean; onClose: () => void }) {
  const name = signal(build.sidebar()?.summary.name ?? "");
  const exists = signal(false);
  const busy = signal(false);
  const save = async (overwrite: boolean) => {
    if (!name().trim()) return;
    busy.set(true);
    try {
      const r = await saveBuild({ name: name().trim(), overwrite });
      if (r.exists) exists.set(true);
      else props.onClose();
    } finally {
      busy.set(false);
    }
  };
  return (
    <Modal
      open={props.open}
      onOpenChange={(open) => open || props.onClose()}
      title={t("saveAs")}
      footer={
        <View class="flex-row justify-end gap-2">
          <Button label={tr("Cancel")} variant="ghost" onPress={props.onClose} />
          <If when={exists()}>
            <Button label={t("overwrite")} variant="destructive" busy={busy()} onPress={() => void save(true)} />
          </If>
          <Button label={t("save")} variant="primary" busy={busy()} disabled={!name().trim()} onPress={() => void save(false)} />
        </View>
      }
    >
      <View class="gap-2">
        <Input
          value={name()}
          onChange={(v) => {
            name.set(v);
            exists.set(false);
          }}
          onSubmit={() => void save(false)}
          accessibilityLabel={t("buildName")}
          placeholder={t("buildName")}
          autoFocus
        />
        <If when={exists()}>
          <Text tone="warning" variant="caption">
            {t("exists")}
          </Text>
        </If>
      </View>
    </Modal>
  );
}

function Header() {
  const planning = signal(false);
  const sharing = signal(false);
  const tools = () => [
    ...(service.game() === "poe2"
      ? [{ icon: "map" as const, label: plannerSync() ? `${ps("title")} · ${ps("syncOn")}` : ps("title"), onPress: () => planning.set(true) }]
      : []),
    { icon: "share-2" as const, label: t("ovShare"), onPress: () => sharing.set(true) },
    { icon: "file-plus" as const, label: t("saveAs"), onPress: () => naming.set(true) },
  ];
  // Undo and Redo of the whole build (service.lua's history: a try-on, an allocation, a config change, each one step),
  // also by their keys while the editor shows (a text field keeps them for its own text)
  const history = () => build.history();
  const steps = () => [
    { icon: "undo" as const, label: `${t("undo")} (${keymap.label("mod+z")})`, onPress: () => void step("undo"), disabled: !history().undo || build.busy(), testID: "undo" },
    { icon: "redo" as const, label: `${t("redo")} (${keymap.label("mod+shift+z")})`, onPress: () => void step("redo"), disabled: !history().redo || build.busy(), testID: "redo" },
  ];
  effect(() =>
    keymap.bind({
      "mod+z": () => void step("undo"),
      "mod+shift+z": () => void step("redo"),
      "mod+y": () => void step("redo"),
    }),
  );
  const saveState = signal<"" | "saving" | "saved">("");
  const naming = savingAs;
  const sum = () => build.sidebar()?.summary;
  const save = async () => {
    if (!sum()?.path) return naming.set(true);
    saveState.set("saving");
    try {
      await saveBuild();
      nsmetry.track("build_save", { game: service.game() ?? "" });
      saveState.set("saved");
      setTimeout(() => saveState.set(""), 1500);
    } catch (e) {
      saveState.set("");
      build.error.set(String((e as Error).message ?? e));
    }
  };
  return (
    <View selectable class="h-12 flex-row items-center gap-3 border-b border-border bg-card px-3">
      <OpenBuilds name={sum()?.name ?? ""} onOpenAnother={() => view.set("list")} />
      <If when={sum()?.unsaved}>
        <View class="size-2 rounded-full bg-primary" accessibilityLabel={t("unsavedMark")} />
      </If>
      <Text tone="muted" class="min-w-0 shrink truncate">
        {`${tr(sum()?.ascendClassName && sum()?.ascendClassName !== "None" ? sum()!.ascendClassName : (sum()?.className ?? ""))} · ${t("level")} ${sum()?.level ?? ""}`}
      </Text>
      <If when={sum()?.points}>
        {/* POB's own points line ("118 / 123   8 / 8"), as it draws it */}
        <ColoredText text={sum()!.points} raw class="shrink-0 font-mono text-xs" />
      </If>
      {/* the middle: the build's versions (POB's loadouts); on a narrow window it narrows first, its choice down to a
          minimum, so nothing in the header is drawn over another */}
      <View class="min-w-0 flex-1 flex-row items-center justify-center">
        <LoadoutSwitcher />
      </View>
      <If when={build.busy()}>
        <Text variant="caption" tone="muted" class="truncate">
          {build.loading() ? `${t("switchingTo")} ${build.loading()}…` : t("calculating")}
        </Text>
      </If>
      {/* what Pro adds (the market everything trade-related follows) */}
      <Each of={editorHeader()}>{(part) => part()(service.game() ?? "poe1")}</Each>
      {/* the build's tools, one group of icons named by their hints: the translation check, the game's build planner,
          a share, a copy under another name; then the save (importing into the build is beside its loadouts) */}
      <ButtonGroup label={t("history")} items={steps()} />
      <ButtonGroup label={ps("tools")} items={tools()} />
      <Button
        label={saveState() === "saving" ? t("saving") : saveState() === "saved" ? t("saved") : t("save")}
        variant="primary"
        size="sm"
        onPress={() => void save()}
      />
      <If when={planning()}>
        <PlannerDialog onClose={() => planning.set(false)} />
      </If>
      <If when={sharing()}>
        <ShareDialog onClose={() => sharing.set(false)} />
      </If>
      <If when={naming()}>
        <SaveAs open={naming()} onClose={() => naming.set(false)} />
      </If>
    </View>
  );
}

/** Each page; `shown`: whether it is the one shown. */
const PAGES: Record<PageKey, (shown: () => boolean) => JSX.Element> = {
  overview: () => <OverviewPage />,
  tree: (shown) => <TreePage shown={shown()} />,
  skills: () => <SkillsPage />,
  items: () => <ItemsPage />,
  calcs: () => <CalcsPage />,
  config: () => <ConfigPage />,
  notes: () => <NotesPage />,
  analysis: () => <InsightsPage />,
  trade: () => <TradePage />,
  compare: () => <ComparePage />,
};

/** The pages that make their own selectable areas: a drag in a selectable view selects its text, so a page with a
 * canvas dragged to pan or with sliders marks its other parts selectable itself. */
const OWN_SELECTION = new Set<PageKey>(["tree", "analysis", "compare"]);

/** The tabs of the groups of tools: shown when the group has a page. */
const GROUP_TABS = new Set<PageKey>(["analysis", "trade", "compare"]);

function BuildView() {
  // PoE2: the game's build planner follows the build while it is open here (planner.ts)
  usePlannerSync();
  effect(() => void Storage.setItem(PAGE_KEY, page()).catch(() => {}));
  const all = (): TabItem<PageKey>[] => [
    { value: "overview", label: t("overviewTab") },
    { value: "tree", label: tr("Tree") },
    { value: "skills", label: tr("Skills") },
    { value: "items", label: tr("Items") },
    { value: "calcs", label: tr("Calcs") },
    { value: "config", label: tr("Configuration") },
    { value: "notes", label: tr("Notes") },
    { value: "analysis", label: t("tabInsights") },
    { value: "trade", label: t("tabTrade") },
    { value: "compare", label: t("tabCompare") },
  ];
  // a group whose every page is POBT Pro's, not opened by the account, has a crown on its tab
  const locked = (key: PageKey) => GROUP_TABS.has(key) && groupPages(key as GroupKey).every((p) => p.locked?.());
  const tabs = () =>
    all()
      .filter((tab) => !GROUP_TABS.has(tab.value) || groupPages(tab.value as GroupKey).length > 0)
      .map((tab) => (locked(tab.value) ? { ...tab, icon: "crown" as const } : tab));
  // a group with no page (POBT_PAGE) shows the tree
  const shown = () => (tabs().some((tab) => tab.value === page()) ? page() : "tree");
  // The pages shown at least once: one is made the first time it is shown, then kept (not every page at once).
  const made = computed<string[]>((before) => {
    const key = shown();
    return before?.includes(key) ? before : [...(before ?? []), key];
  });
  return (
    <View class="flex-1">
      <Header />
      <View class="flex-1 flex-row">
        <Sidebar />
        <View class="flex-1">
          <Tabs items={tabs()} value={shown()} onChange={(k) => page.set(k)} label="Build" class="h-9 border-b border-border px-2" />
          <If when={build.error()}>
            <Text tone="destructive" variant="caption" class="px-3 py-1">
              {build.error()}
            </Text>
          </If>
          {/* Pages, once shown, stay mounted and sized when hidden so state survives and the tree canvas keeps its
              recording (display:none collapses it and forces a full re-record on show). */}
          <View class="flex-1">
            <Each of={tabs().map((tab) => tab.value).filter((key) => key === shown() || made().includes(key))}>
              {(key) => (
                <View
                  // its text is selected and copied as a web page's; not the tree's (a canvas, dragged to pan) or a
                  // group's, whose pages choose for themselves (`GroupPage`)
                  selectable={!OWN_SELECTION.has(key())}
                  class={`absolute inset-0 flex ${FADE}`}
                  classList={{ "opacity-0": shown() !== key(), "opacity-100": shown() === key() }}
                  // hidden, not only no target: a view in it saying `pointerEvents: "auto"` would take presses again
                  style={{ visibility: shown() === key() ? "visible" : "hidden" }}
                  accessibilityElementsHidden={shown() !== key()}
                >
                  {PAGES[key()](() => shown() === key())}
                </View>
              )}
            </Each>
          </View>
        </View>
      </View>
    </View>
  );
}

/** The editor, filling its parent, on the Path of Building of `game`; `onBack` goes back to the launcher. `file`: a
 * build's XML file to open at once (POBT_BUILD, tests). */
export function BuildEditor(props: { game: Game; file?: string; onBack: () => void }) {
  // Not started, or started on the other game (chosen again in the launcher): that one stops, its build closes.
  if (service.state() === "idle" || (service.game() && service.game() !== props.game)) {
    view.set("list");
    const text = props.file ? Pob.readBuildFile(props.file) : "";
    if (props.file && !text) build.error.set(`${props.file}: not readable`);
    loadArt(props.game);
    void startService(props.game).then(async () => {
      if (text && !build.open()) {
        await openBuild(text)
          .then(() => view.set("build"))
          .catch((e) => build.error.set(String((e as Error).message ?? e)));
      }
    });
  }
  // a build's file dropped anywhere on the editor opens beside the builds open
  const drop = (e: Parameters<typeof droppedFile>[0]) => {
    const file = droppedFile(e);
    if (!file || service.state() !== "ready" || build.busy()) return;
    void openBuildFile(file)
      .then(() => view.set("build"))
      .catch((err) => toast(`${t("importFailed")}: ${String((err as Error).message ?? err)}`, "error"));
  };
  return (
    <View class="flex-1 bg-background" onFileDrop={drop}>
      <If when={service.state() === "ready"} else={<Starting />}>
        <PobUpdateNotice />
        <If when={view() === "build" && (build.open() || build.loading() !== null)} else={
          <If when={view() === "import"} else={<BuildList onImport={() => view.set("import")} onOpened={() => view.set("build")} onListed={() => view.set("list")} />}>
            <OpenBuild onCancel={() => view.set("list")} />
          </If>
        }>
          <If when={build.open()} else={<Opening />}>
            <BuildView />
          </If>
        </If>
      </If>
    </View>
  );
}

/** A build being opened: shown the moment it is asked for, while POB reads it. */
function Opening() {
  return (
    <View class="flex-1">
      <View class="h-12 flex-row items-center gap-3 border-b border-border px-3">
        <Text variant="display" tone="primary" class="tracking-widest">
          {build.loading() ?? ""}
        </Text>
      </View>
      <View class="flex-1 items-center justify-center gap-3">
        <Text tone="muted">{t("loadingBuild")}</Text>
        <ProgressBar value={null} class="w-48" accessibilityLabel={t("loadingBuild")} />
      </View>
    </View>
  );
}
