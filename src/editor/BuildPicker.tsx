// Choosing a build of Path of Building's builds folder, anywhere a screen needs one (the trade link's build, a
// comparison's target): a field that opens a panel with two ways to find it, remembered: Recent (every build, the
// most recently written or opened first) and Folders (by folder, as POB's build list keeps them); a search over both.
import { type JSX, Scroll, signal, Storage, View } from "nsh";
import { Badge, FIELD, Icon, Input, Popover, Row, Segmented, Spinner, Text } from "../ui";
import { t, tr } from "./i18n";
import { ago, byRecent, date, matches } from "./recent/core";
import { loadOpened, opened } from "./recent/opened";
import { type BuildEntry, type Game, listBuilds, listFolders, service, startService } from "./session";

export type PickMode = "recent" | "folders";

/** Every build of POB's builds folder (not the folders), once listed; read again each time a picker opens. */
export const everyBuild = signal<BuildEntry[]>([]);
export const listingBuilds = signal(false);

let listing: Promise<void> | undefined;

/** Lists every build of every folder of POB's builds folder (its Path of Building must be running). It starts after
 * the run that asks for it (a page's effect), so what it shows changes outside that run. */
export function loadEveryBuild(): Promise<void> {
  if (service.state() !== "ready") return Promise.resolve();
  listing ??= Promise.resolve().then(async () => {
    listingBuilds.set(true);
    try {
      const folders = ["", ...(await listFolders())];
      const found: BuildEntry[] = [];
      for (const sub of folders) {
        const { list } = await listBuilds(sub, "", "NAME");
        for (const e of list) if (!e.folder && e.name) found.push(e);
      }
      everyBuild.set(found);
    } catch (e) {
      console.warn(`builds: listing every folder: ${String((e as Error).message ?? e)}`);
    } finally {
      listingBuilds.set(false);
      listing = undefined;
    }
  });
  return listing;
}

/** A way of finding builds, remembered under `key`: Recent until one of `modes` is chosen. */
export function rememberedMode<M extends string = PickMode>(key: string, modes: readonly M[] = ["recent", "folders"] as unknown as M[]) {
  const mode = signal<M>("recent" as M);
  void Storage.getItem(key)
    .then((v) => modes.includes(v as M) && mode.set(v as M))
    .catch(() => {});
  return {
    mode,
    set: (m: M) => {
      mode.set(m);
      void Storage.setItem(key, m).catch(() => {});
    },
  };
}

/** How long ago a build was used, in words: "3 min ago", "Yesterday", or its date. */
export function usedAgo(at: number, opened?: boolean, now = Date.now()): string {
  const a = ago(at, now);
  const when = a.key === "date" ? (at ? date(at) : "") : t(a.key).replace("{n}", String(a.n));
  // opened in POBT, or only written: the list is in that order, so say which
  return when && opened !== undefined ? t(opened ? "usedOpened" : "usedEdited").replace("{t}", when) : when;
}

/** A build's class, its ascendancy when it has one, in the language in use. */
export function className(e: BuildEntry): string {
  const a = e.ascendClassName;
  return tr(a && a !== "None" ? a : (e.className ?? ""));
}

/** What the list shows in a mode: Recent, every match the most recent first; Folders, by folder (the top first), then
 * by name. */
export function shown(mode: PickMode, query: string): (BuildEntry & { usedAt: number; opened?: boolean })[] {
  const found = byRecent(
    everyBuild().filter((e) => matches(e, query, tr)),
    opened(),
  );
  if (mode === "recent") return found;
  return [...found].sort((a, b) => a.subPath.localeCompare(b.subPath) || (a.name ?? "").localeCompare(b.name ?? ""));
}

/** `value`: the path of the build chosen (shown in the field); `exclude`: paths shown but not chosen (the build
 * open, say), marked `excludeLabel`; `game`: the Path of Building to start when none runs yet. */
export function BuildPicker(props: {
  onPick: (entry: BuildEntry) => void;
  value?: string | null;
  exclude?: string[];
  excludeLabel?: string;
  game?: Game;
  label?: string;
  /** What the field shows in place of the chosen build's name (a state: Path of Building starting). */
  triggerContent?: JSX.Element;
  /** Above the list, in the panel: other choices than the folder's builds (`close` closes the panel). */
  top?: (close: () => void) => JSX.Element;
  class?: string;
  testID?: string;
}) {
  const open = signal(false);
  const query = signal("");
  const chosen = () => everyBuild().find((e) => e.path === props.value);
  const show = async () => {
    open.set(true);
    void loadOpened();
    if (props.game && service.state() !== "ready" && service.state() !== "loading") await startService(props.game);
    void loadEveryBuild();
  };
  const pick = (e: BuildEntry) => {
    open.set(false);
    query.set("");
    props.onPick(e);
  };
  return (
    <Popover
      open={open()}
      onOpenChange={(o) => (o ? void show() : open.set(false))}
      class="w-[460px] gap-2 p-2"
      trigger={
        <Row onPress={() => void show()} label={props.label ?? t("pickerChoose")} class={`h-7 min-h-7 py-0 ${FIELD} ${props.class ?? ""}`} testID={props.testID}>
          <View class="flex-1 flex-row items-center gap-1.5">
            <If
              when={props.triggerContent}
              else={<Text class={`flex-1 truncate text-sm ${chosen() || props.value ? "text-foreground" : "text-muted-foreground"}`}>{chosen()?.name ?? (props.value ? props.value.replace(/^.*[\\/]/, "").replace(/\.xml$/i, "") : t("pickerChoose"))}</Text>}
            >
              {props.triggerContent}
            </If>
          </View>
          <Icon name="chevron-down" size="sm" tone="muted" />
        </Row>
      }
    >
      <BuildPickerPanel query={query()} onQuery={query.set} value={props.value} exclude={props.exclude} excludeLabel={props.excludeLabel} top={props.top && (() => props.top!(() => open.set(false)))} onPick={pick} />
    </Popover>
  );
}

/** The picker's list, in its popover and wherever builds are picked from (the build's name in the editor's header):
 * Recent or Folders, searched by `query` (a build's name or class), each build a row; `top` above the list. */
export function BuildPickerPanel(props: {
  query: string;
  onQuery: (query: string) => void;
  onPick: (entry: BuildEntry) => void;
  value?: string | null;
  exclude?: string[];
  excludeLabel?: string;
  top?: () => JSX.Element;
}) {
  const { mode, set } = rememberedMode("builds.pickMode");
  void loadOpened();
  void loadEveryBuild();
  const list = () => shown(mode(), props.query);
  /** In Folders, where a folder starts: its heading goes above its first build. */
  const heading = (i: number) => {
    if (mode() !== "folders") return null;
    const l = list();
    return i === 0 || l[i - 1]!.subPath !== l[i]!.subPath ? l[i]!.subPath.replace(/\/$/, "") || t("topFolder") : null;
  };
  return (
    <>
      <View class="flex-row items-center gap-2">
        <Segmented
          label={t("pickerChoose")}
          items={[
            { value: "recent", label: t("pickerRecent") },
            { value: "folders", label: t("pickerFolders") },
          ]}
          value={mode()}
          onChange={set}
        />
        <Input value={props.query} onChange={props.onQuery} onSubmit={() => list()[0] && !props.exclude?.includes(list()[0]!.path) && props.onPick(list()[0]!)} icon="search" placeholder={t("searchBuilds")} accessibilityLabel={t("searchBuilds")} autoFocus class="flex-1" />
      </View>
      <If when={props.top}>{(top) => top()()}</If>
      <If
        when={list().length}
        else={
          <View class="h-24 items-center justify-center">
            <If when={listingBuilds() || service.state() === "loading"} else={<Text class="text-sm text-muted-foreground">{t("pickerNone")}</Text>}>
              <Spinner />
            </If>
          </View>
        }
      >
        <Scroll class="max-h-96" contentClass="gap-0.5" scrollbar>
          <Each of={list()} key={(e: BuildEntry & { usedAt: number; opened?: boolean }) => e.path}>
            {(e, i) => (
              <>
                <If when={heading(i())}>{(h) => <Text class="px-2 pt-2 pb-0.5 text-xs font-semibold text-muted-foreground">{h()}</Text>}</If>
                <PickRow entry={e()} usedAt={e().usedAt} opened={mode() === "recent" ? e().opened : undefined} folder={mode() === "recent"} chosen={e().path === props.value} excluded={props.exclude?.includes(e().path) ? (props.excludeLabel ?? t("pickerCurrent")) : null} onPick={() => props.onPick(e())} />
              </>
            )}
          </Each>
        </Scroll>
      </If>
    </>
  );
}

/** A build in the picker: its name, then class, level and (Recent) folder muted; when it was used at its end. */
function PickRow(props: { entry: BuildEntry; usedAt: number; opened?: boolean; folder: boolean; chosen: boolean; excluded: string | null; onPick: () => void }) {
  const e = () => props.entry;
  const line = () =>
    [className(e()), e().level ? `${t("level")} ${e().level}` : "", props.folder ? e().subPath.replace(/\/$/, "") : ""].filter(Boolean).join(" · ");
  const body = () => (
    <>
      <View class="flex-1 gap-0.5">
        <Text class={`text-sm line-clamp-1 ${props.chosen ? "text-primary" : "text-foreground"}`}>{e().name ?? ""}</Text>
        <Text class="text-xs text-muted-foreground line-clamp-1">{line()}</Text>
      </View>
      <If when={props.excluded} else={<Text class="text-xs tabular-nums text-muted-foreground">{usedAgo(props.usedAt, props.opened)}</Text>}>
        {(label) => <Badge label={label()} />}
      </If>
    </>
  );
  return (
    <If when={!props.excluded} else={<View class="min-h-8 flex-row items-center gap-3 px-2.5 py-1.5 opacity-50">{body()}</View>}>
      <Row choose selected={props.chosen} onPress={props.onPick} label={e().name ?? ""}>
        {body()}
      </Row>
    </If>
  );
}
