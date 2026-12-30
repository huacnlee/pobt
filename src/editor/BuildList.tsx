// The editor's first screen: the builds Path of Building keeps, in its own builds folder and as its build list shows
// them (Modules/BuildListHelpers.lua: folders first, POB's sort and search). Opening one and saving writes the same
// file, so Path of Building and POBT share every build.
import { type ContextMenuEvent, effect, type PanEvent, resource, Scroll, signal, untracked, View } from "nsh";
import { later } from "../ui/later";
import { Tree, type TreeEntry, type TreeItem } from "nsh/base";
import { Menu } from "nsh/desktop";
import { Button, ButtonGroup, Empty, Icon, Modal, Segmented, Select, Text, Input } from "../ui";
import { BODY, BrassButton, C, DISPLAY, Gate, GoldRule, Plaque, Subtitle, textIn, Title } from "../ui/launcher";
import { WASH } from "../ui/motion";
import { adding, CharacterList } from "../characters/CharacterList";
import { ch } from "../characters/strings";
import { language, t, tr } from "./i18n";
import { pobConfiguring } from "../app-settings";
import { build, type BuildEntry, checkPobUpdate, deleteEntry, listBuilds, listFolders, moveEntry, newBuild, newFolder, openBuilds, openFile, pobUpdate, renameEntry, service, type SortMode } from "./session";
import { nsmetry } from "../analytics";
import { ON_WEB, website } from "../on-web";
import { SampleBuilds } from "./SampleBuilds";
import { Pob } from "pobt/native";
import { className, listingBuilds, loadEveryBuild, rememberedMode, shown, usedAgo } from "./BuildPicker";
import { loadOpened } from "./recent/opened";
import { PopularBuilds } from "./ninja/NinjaBuilds";
import { updatePob } from "./PobUpdateNotice";

/** Set to show the list's Characters, by the app's ways to them (the home, a sign-in wanted); the list shown takes it. */
export const showCharacters = signal(false);

/** The folders expanded and the sort: kept while the editor is open, as POB keeps them. */
const expanded = signal<string[]>([]);
const sort = signal<SortMode | undefined>(undefined);

function ago(seconds?: number): string {
  if (!seconds) return "";
  const d = new Date(seconds * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** A folder's id in the tree: its sub path ("Act/" for Builds/Act). */
const folderId = (e: BuildEntry) => `${e.subPath}${e.folder}/`;

/** A build's diamond: lit, and larger, while the build is open in the editor (switched to from its header). */
function Bullet(props: { path: string }) {
  const open = () => openBuilds().list.some((b) => b.summary.path === props.path);
  const size = () => (open() ? 7 : 5);
  return (
    <View
      accessibilityLabel={open() ? t("openBuilds") : undefined}
      style={{ width: size(), height: size(), backgroundColor: open() ? C.gold : C.trim, transform: [{ rotate: "45deg" }] }}
    />
  );
}

/** A build in Recent: its name, its folder after it (muted), class, level and when it was last written or opened. */
function RecentRow(props: { entry: BuildEntry; usedAt: number; opened?: boolean; compared?: boolean; onOpen: () => void; onMenu: (e: ContextMenuEvent) => void }) {
  const e = () => props.entry;
  const hover = signal(false);
  return (
    <View
      role="button"
      accessibilityLabel={e().name}
      onPress={props.onOpen}
      onContextMenu={props.onMenu}
      onMouseEnter={() => hover.set(true)}
      onMouseLeave={() => hover.set(false)}
      class={`h-10 flex-row items-center gap-3 pr-4 pl-3 ${WASH}`}
      style={{ backgroundColor: hover() ? "rgba(177,141,78,0.10)" : undefined }}
    >
      <View class="w-4 items-center">
        <Bullet path={e().path} />
      </View>
      <View class="flex-1 flex-row items-baseline gap-2">
        <Text class="shrink truncate" style={{ fontFamily: BODY, fontSize: 14, color: C.text }}>
          {e().name ?? ""}
        </Text>
        <Text class="shrink truncate" style={{ fontFamily: BODY, fontSize: 12, color: C.dim }}>
          {e().subPath.replace(/\/$/, "")}
        </Text>
      </View>
      <Text class="w-40 truncate" style={{ fontFamily: BODY, fontSize: 13, color: C.gold }}>
        {className(e())}
      </Text>
      <Text class="w-20 text-right" style={{ fontFamily: BODY, fontSize: 13, color: C.muted }}>
        {e().level ? `${t("level")} ${e().level}` : ""}
      </Text>
      <Text class="w-36 text-right" style={{ fontFamily: BODY, fontSize: 12, color: C.dim }}>
        {usedAgo(props.usedAt, props.opened, props.compared)}
      </Text>
    </View>
  );
}

/** A row's height in the list: where a drag ends is a row by it. */
const ROW = 40;

/** A row of the list. `drag`: dragging it moves it onto a folder, as in POB's build list (`dragging` while it is
 * dragged, `target` while one is dragged over this folder and can go into it; `onHover`: the mouse is `y` down it). */
type Drag = { onStart: (e: PanEvent) => void; onEnd: (e: PanEvent) => void; onHover: (y: number) => void; dragging: boolean; target: boolean };

function Row(props: { entry?: BuildEntry; tree: TreeEntry; onMenu?: (e: ContextMenuEvent) => void; drag: Drag }) {
  const e = () => props.entry;
  const cls = () => {
    const a = e()?.ascendClassName;
    return tr(a && a !== "None" ? a : (e()?.className ?? ""));
  };
  return (
    <View
      class="h-10 flex-1 flex-row items-center gap-3 pr-4"
      style={{
        paddingLeft: 12 + props.tree.depth * 18,
        opacity: props.drag.dragging ? 0.5 : 1,
        backgroundColor: props.drag.target ? "rgba(177,141,78,0.30)" : undefined,
        boxShadow: props.drag.target ? `inset 0 0 0 1px ${C.trimHi}` : undefined,
      }}
      onContextMenu={props.onMenu}
      onPanStart={(ev) => e() && props.drag.onStart(ev)}
      onPanEnd={(ev) => props.drag.onEnd(ev)}
      onMouseMove={(ev) => props.drag.onHover(ev.position.y)}
    >
      <View class="w-4 items-center">
        <If when={props.tree.folder} else={<Bullet path={e()?.path ?? ""} />}>
          <View class="transition-transform duration-180 group-aria-expanded:rotate-90 motion-reduce:transition-none">
            <Icon name="chevron-right" size="sm" tone="trim" />
          </View>
        </If>
      </View>
      <Text
        class="flex-1 truncate"
        style={{
          fontFamily: props.tree.folder ? DISPLAY : BODY,
          fontSize: 14,
          fontWeight: props.tree.folder ? "700" : "400",
          letterSpacing: props.tree.folder ? 1 : 0,
          color: props.tree.folder ? C.goldHi : props.tree.disabled ? C.dim : C.text,
        }}
      >
        {props.tree.label}
      </Text>
      <If when={e() && !e()!.folder}>
        <Text class="w-40 truncate" style={{ fontFamily: BODY, fontSize: 13, color: C.gold }}>
          {cls()}
        </Text>
        <Text class="w-20 text-right" style={{ fontFamily: BODY, fontSize: 13, color: C.muted }}>
          {e()?.level ? `${t("level")} ${e()!.level}` : ""}
        </Text>
        <Text class="w-36 text-right" style={{ fontFamily: BODY, fontSize: 12, color: C.dim }}>
          {ago(e()?.modified)}
        </Text>
      </If>
    </View>
  );
}

/** Path of Building's version and its own update, as the Check for Update / Update Ready button of its build list: an
 * update POB downloaded shows as a button that applies it; otherwise a check, which says so when it is up to date. */
function PobUpdateBar() {
  const u = () => pobUpdate.state();
  // A check the user asked for that found nothing says so for a while.
  const upToDate = signal(false);
  let asked = 0;
  effect(() => {
    const s = u();
    if (!asked || !s || s.checking || s.checked < asked) return;
    asked = 0;
    if (!s.available && !s.error) {
      later(() => upToDate.set(true));
      setTimeout(() => upToDate.set(false), 4000);
    }
  });
  const check = () => {
    asked = Math.floor(Date.now() / 1000);
    upToDate.set(false);
    checkPobUpdate();
  };
  const note = () => {
    const s = u();
    if (pobUpdate.error()) return pobUpdate.error();
    if (!s) return "";
    if (s.checking) return t("pobUpdateChecking");
    if (s.error) return t("pobUpdateFailed");
    return upToDate() ? t("pobUpToDate") : "";
  };
  return (
    <If when={u() && !u()!.dev}>
      <View class="flex-row items-center gap-3">
        <Text style={{ fontFamily: BODY, fontSize: 12, color: pobUpdate.error() || u()?.error ? C.red : C.muted }}>
          {[`Path of Building ${u()?.version ?? ""}`, note()].filter(Boolean).join("  ·  ")}
        </Text>
        <If
          when={u()?.available}
          else={<Button label={t("pobUpdateCheck")} size="sm" variant="ghost" busy={u()?.checking} onPress={check} />}
        >
          <Button label={t("pobUpdateApply")} size="sm" busy={pobUpdate.applying()} tooltip={t("pobUpdateHint")} onPress={() => void updatePob()} />
        </If>
      </View>
    </If>
  );
}

export function BuildList(props: { onImport: () => void; onOpened: () => void; onListed: () => void }) {
  const filter = signal("");
  const typed = signal("");
  const error = signal("");
  // Recent (every build, the most recently written or opened first), Characters (the accounts' own), Folders (POB's tree)
  // or Popular (what poe.ninja says a league plays most): remembered
  const { mode, set: setMode } = rememberedMode("builds.listMode", ON_WEB ? (["recent", "folders", "samples"] as const) : (["recent", "characters", "folders", "popular"] as const));
  effect(() => {
    if (!showCharacters()) return;
    later(() => {
      setMode("characters");
      showCharacters.set(false);
    });
  });
  void loadOpened();
  effect(() => {
    if (mode() === "recent") later(() => loadEveryBuild());
  });
  const recent = () => shown("recent", typed());
  let timer: ReturnType<typeof setTimeout> | undefined;
  const search = (v: string) => {
    typed.set(v);
    clearTimeout(timer);
    timer = setTimeout(() => filter.set(v), 200);
  };
  // The top folder (or, while searching, POB's matches in every folder); the folders under it as they are expanded.
  const top = resource(
    () => ({ filter: filter(), sort: sort() }),
    (k) => listBuilds("", k.filter, k.sort),
  );
  // the folders' contents read, for the sort they were read in: another sort shows none until read again
  const read = signal<{ sort: SortMode | undefined | null; by: Record<string, BuildEntry[]> }>({ sort: null, by: {} });
  const inside = (): Record<string, BuildEntry[]> => (read().sort === sort() ? read().by : {});
  const load = (sub: string) => {
    const s = sort();
    void listBuilds(sub, "", s).then(
      (f) => {
        const r = read();
        read.set({ sort: s, by: { ...(r.sort === s ? r.by : {}), [sub]: f.list } });
      },
      (err) => error.set(String((err as Error).message ?? err)),
    );
  };
  // The expanded folders are read as the list shows (again after a new sort).
  effect(() => {
    sort();
    untracked(() => {
      for (const sub of expanded()) load(sub);
    });
  });
  const entries = () => top()?.list ?? [];
  const byId = new Map<string, BuildEntry>();
  const itemsOf = (list: BuildEntry[]): TreeItem[] =>
    list.map((e) => {
      if (!e.folder) {
        byId.set(e.path, e);
        return { id: e.path, label: e.name ?? "" };
      }
      const id = folderId(e);
      byId.set(id, e);
      const kids = inside()[id];
      return {
        id,
        label: e.folder,
        // Until it is read, one muted row says it is being read (a folder needs a child to expand).
        children: kids ? (kids.length ? itemsOf(kids) : [{ id: `${id}#empty`, label: t("emptyFolder"), disabled: true }]) : [{ id: `${id}#…`, label: "…", disabled: true }],
      };
    });
  const items = () => itemsOf(entries());
  const open = (id: string) => {
    const e = byId.get(id);
    if (!e || e.folder) return;
    openEntry(e);
  };
  const openEntry = (e: BuildEntry) => {
    // The build screen shows at once (loading); POB reads the file behind it.
    error.set("");
    props.onOpened();
    nsmetry.track("build_open", { game: service.game() ?? "" });
    void openFile(e).catch((err) =>
      build.error.set(`${t("openFailed")}: ${String((err as Error).message ?? err)}`),
    );
  };
  const sorts = () => [
    { value: "NAME", title: t("sortName") },
    { value: "CLASS", title: t("sortClass") },
    { value: "EDITED", title: t("sortEdited") },
    { value: "LEVEL", title: t("sortLevel") },
  ];
  // The toolbar's New folder makes one in the folder selected, or the selected build's, or the top.
  const selected = signal<string | null>(null);
  const target = () => {
    const e = byId.get(selected() ?? "");
    return e ? (e.folder ? folderId(e) : e.subPath) : "";
  };
  // The dialog open: a name for a new folder in `parent`, a new name for a build or a folder (or its copy), or deleting it.
  const dialog = signal<Dialog | null>(null);
  // Reads the top again and the folders open; `open` (a folder's id) is opened too.
  const refresh = (open?: string) => {
    top.refetch();
    void loadEveryBuild();
    if (open && !expanded().includes(open)) expanded.set([...expanded(), open]);
    for (const sub of expanded()) load(sub);
  };
  const named = async (name: string) => {
    const d = dialog();
    if (!d || d.kind === "delete") return;
    if (d.kind === "newFolder") {
      const sub = await newFolder(d.parent, name);
      refresh(d.parent || undefined);
      selected.set(sub);
      return;
    }
    const path = await renameEntry(d.entry, name, d.kind === "copy");
    if (d.kind === "rename" && d.entry.folder) {
      // the folder's id changes: what was open in it is open under the new one
      const was = folderId(d.entry);
      const now = `${d.entry.subPath}${name}/`;
      expanded.set(expanded().map((id) => (id.startsWith(was) ? now + id.slice(was.length) : id)));
    }
    refresh();
    selected.set(d.entry.folder ? `${d.entry.subPath}${name}/` : path);
  };
  // Moves a build or a folder into the folder `to` ("" the top): what was open in a folder stays open under its new place.
  const move = async (e: BuildEntry, to: string) => {
    error.set("");
    try {
      const path = await moveEntry(e, to);
      if (e.folder) {
        const was = folderId(e);
        const now = `${to}${e.folder}/`;
        expanded.set(expanded().map((id) => (id.startsWith(was) ? now + id.slice(was.length) : id)));
        refresh(to || undefined);
        selected.set(now);
      } else {
        refresh(to || undefined);
        selected.set(path);
      }
    } catch (err) {
      error.set(String((err as Error).message ?? err));
    }
  };
  // Where an entry can go: the top and every folder, but where it is and (a folder) itself and the folders in it.
  const destinations = (e: BuildEntry, folders: string[]) =>
    ["", ...folders].filter((to) => to !== e.subPath && !(e.folder && to.startsWith(folderId(e))));
  // The rows shown, in order: a drag ends on the row it is moved to, by the rows' height.
  const rows = () => {
    const out: string[] = [];
    const walk = (list: TreeItem[]) => {
      for (const item of list) {
        out.push(item.id);
        if (item.children && expanded().includes(item.id)) walk(item.children);
      }
    };
    walk(items());
    return out;
  };
  // The entry dragged, from its row (`from`, `grab` down it, `y` on the page), and the folder (its id) it is over.
  const dragged = signal<BuildEntry | null>(null);
  const over = signal<string | null>(null);
  let from = 0;
  let grab = ROW / 2;
  let startY = 0;
  const rowAt = (dy: number) => rows()[from + Math.floor((grab + dy) / ROW)] ?? null;
  const canDrop = (id: string | null) => {
    const d = dragged();
    const f = id ? byId.get(id) : undefined;
    return !!d && !!f?.folder && destinations(d, [folderId(f)]).includes(folderId(f));
  };
  const drag = (id: string): Drag => ({
    onStart: (ev) => {
      const e = byId.get(id);
      if (!e) return;
      from = rows().indexOf(id);
      startY = ev.origin.y;
      dragged.set(e);
    },
    onEnd: (ev) => {
      const d = dragged();
      const at = ev.cancelled ? null : rowAt(ev.translation.y);
      const to = canDrop(at) ? folderId(byId.get(at!)!) : null;
      dragged.set(null);
      over.set(null);
      grab = ROW / 2;
      if (d && to) void move(d, to);
    },
    // where the mouse is down the row it presses (a touch: its middle)
    onHover: (y) => {
      if (!dragged()) grab = y;
    },
    get dragging() {
      return dragged() === byId.get(id);
    },
    get target() {
      return over() === id && canDrop(id);
    },
  });
  const remove = async (e: BuildEntry) => {
    await deleteEntry(e);
    if (e.folder) expanded.set(expanded().filter((id) => !id.startsWith(folderId(e))));
    refresh();
    selected.set(null);
  };
  // The right-click menu of a build, of a folder, or (no entry) of the list's empty space: POB's build list's actions.
  const menu = async (e: BuildEntry | undefined, ev: ContextMenuEvent) => {
    if (e) selected.set(e.folder ? folderId(e) : e.path);
    const folders = e ? await listFolders().catch(() => []) : [];
    const newHere = { label: t("newFolder"), onSelect: () => dialog.set({ kind: "newFolder", parent: e ? (e.folder ? folderId(e) : e.subPath) : "" }) };
    void Menu.popup(
      e
        ? [
            !e.folder && { label: t("openBuild"), onSelect: () => openEntry(e) },
            !e.folder && { type: "separator" as const },
            { label: t("rename"), onSelect: () => dialog.set({ kind: "rename", entry: e }) },
            { label: t("copy"), onSelect: () => dialog.set({ kind: "copy", entry: e }) },
            destinations(e, folders).length > 0 && {
              label: t("moveTo"),
              submenu: destinations(e, folders).map((to) => ({ label: to ? to.slice(0, -1) : t("topFolder"), onSelect: () => void move(e, to) })),
            },
            { label: t("delete"), onSelect: () => dialog.set({ kind: "delete", entry: e }) },
            { type: "separator" as const },
            newHere,
          ]
        : [newHere],
      ev.pagePosition,
    );
  };
  const nameDialog = () => {
    const d = dialog();
    return d && d.kind !== "delete" ? d : null;
  };
  const create = () => {
    props.onOpened();
    nsmetry.track("build_new", { game: service.game() ?? "" });
    void newBuild().catch((err) => build.error.set(String((err as Error).message ?? err)));
  };
  return (
    <View class="flex-1 items-center" style={{ backgroundColor: C.bg }}>
      <Gate />
      <View class="w-full max-w-5xl flex-1 gap-5 px-6 pt-4 pb-4">
        {/* The launcher's title */}
        <View class="items-center gap-1">
          <Title width={560} />
          <GoldRule width={460} />
          <Subtitle>{t(ON_WEB ? "buildsHintWeb" : "buildsHint")}</Subtitle>
        </View>
        <View class="flex-row items-center gap-3">
          <Segmented
            label={t("builds")}
            items={[
              { value: "recent", label: t("pickerRecent"), testID: "builds-recent" },
              ...(ON_WEB ? [] : [{ value: "characters", label: ch("tab"), testID: "builds-characters" }]),
              { value: "folders", label: t("pickerFolders"), testID: "builds-folders" },
              ...(ON_WEB ? [{ value: "samples", label: t("samples"), testID: "builds-samples" }] : [{ value: "popular", label: t("pickerPopular"), testID: "builds-popular" }]),
            ]}
            value={mode()}
            onChange={(v) => setMode(v as "recent" | "characters" | "folders" | "popular" | "samples")}
          />
          {/* the search and, by folder, its order: one field; Popular has none */}
          <If when={mode() !== "popular" && mode() !== "samples"}>
          <View class="flex-row items-center">
            <Input
              value={typed()}
              onChange={search}
              icon="search"
              placeholder={mode() === "characters" ? ch("tab") : t("searchBuilds")}
              accessibilityLabel={t("searchBuilds")}
              class={mode() === "folders" ? "w-72 rounded-r-none" : "w-72"}
            />
            <If when={mode() === "folders"}>
              <Select
                label={t("sortBy")}
                options={sorts()}
                value={top()?.sort ?? sort() ?? "NAME"}
                onChange={(v) => sort.set(v as SortMode)}
                class="-ml-px w-28 rounded-l-none"
              />
            </If>
          </View>
          </If>
          <If when={typed() && (mode() === "recent" || mode() === "folders")}>
            <Text style={{ fontFamily: BODY, fontSize: 12, color: C.muted }}>{`${mode() === "recent" ? recent().length : entries().length}`}</Text>
          </If>
          <View class="flex-1" />
          {/* importing is what is done most; a new build less so */}
          <If when={mode() === "characters"}>
            <Button label={ch("add")} icon="plus" onPress={() => adding.set(true)} testID="characters-add" />
          </If>
          <ButtonGroup
            label={t("builds")}
            items={[
              { icon: "folder-plus", label: t("newFolder"), onPress: () => dialog.set({ kind: "newFolder", parent: target() }), testID: "builds-new-folder" },
              { icon: "file-plus", label: t("create"), onPress: create, testID: "builds-new" },
            ]}
          />
          {/* each game's Path of Building (install it, choose its folder), in the list's place with a way back */}
          <If when={!ON_WEB}>
            <BrassButton label={t("pobConfigure")} dark onPress={() => pobConfiguring.set(true)} testID="builds-config" />
          </If>
          <BrassButton label={t("importCode")} onPress={props.onImport} />
        </View>
        <If when={error() || build.error() || top.error()}>
          <Text style={{ fontFamily: BODY, fontSize: 12, color: C.red }}>{error() || build.error() || String(top.error())}</Text>
        </If>
        {/* The list, in a game card's double trim, its title plaque over the top edge */}
        <View class="flex-1" style={{ paddingTop: 22 }}>
          <View
            class="flex-1 overflow-hidden"
            onContextMenu={(ev) => void menu(undefined, ev)}
            onMouseMove={(ev) => dragged() && over.set(rowAt(ev.pagePosition.y - startY))}
            style={{
              borderWidth: 1,
              borderColor: C.trimHi,
              backgroundColor: C.panel,
              boxShadow: "inset 0 0 0 3px rgba(0,0,0,0.7), inset 0 0 0 4px rgba(177,141,78,0.45), 0 0 36px rgba(140,170,220,0.12)",
              paddingTop: 30,
              paddingHorizontal: 4,
              paddingBottom: 4,
            }}
          >
            <If when={mode() !== "popular"} else={<PopularBuilds game={service.game() ?? "poe1"} />}>
            <If when={mode() !== "samples"} else={<SampleBuilds onOpened={props.onOpened} />}>
            <If when={mode() !== "characters"} else={<CharacterList game={service.game() ?? "poe1"} query={typed()} onOpened={props.onOpened} onListed={props.onListed} />}>
            <If
              when={mode() === "folders"}
              else={
                <If
                  when={recent().length}
                  // who has no build yet starts from a sample, on the web
                  else={<If when={ON_WEB && !typed() && !listingBuilds()} else={<Empty class="flex-1" title={listingBuilds() ? "" : t(typed() ? "pickerNone" : "emptyFolder")} description={listingBuilds() || typed() ? "" : t("emptyFolderHint")} />}><SampleBuilds onOpened={props.onOpened} /></If>}
                >
                  <Scroll class="flex-1" scrollbar>
                    <Each of={recent()} key={(e: BuildEntry & { usedAt: number; opened?: boolean; compared?: boolean }) => e.path}>
                      {(e) => <RecentRow entry={e()} usedAt={e().usedAt} opened={e().opened} compared={e().compared} onOpen={() => openEntry(e())} onMenu={(ev) => void menu(e(), ev)} />}
                    </Each>
                  </Scroll>
                </If>
              }
            >
            <Tree
              items={items()}
              expanded={expanded()}
              onExpandedChange={(e) => expanded.set(e.expanded)}
              onExpand={(e) => load(e.id)}
              onAction={(e) => open(e.id)}
              selected={selected()}
              onSelectedChange={(e) => selected.set(e.selected)}
              accessibilityLabel={t("builds")}
              class="flex-1"
              itemClass={`group ${WASH} hover:bg-[rgba(177,141,78,0.10)] selected:bg-[rgba(177,141,78,0.22)] focus-visible:bg-[rgba(177,141,78,0.16)] disabled:opacity-60`}
              renderItem={(e) => <Row entry={byId.get(e.id)} tree={e} onMenu={(ev) => void menu(byId.get(e.id), ev)} drag={drag(e.id)} />}
              empty={<Empty class="flex-1" title={top.loading() ? "" : t("emptyFolder")} description={top.loading() ? "" : t("emptyFolderHint")} />}
            />
            </If>
            </If>
            </If>
            </If>
          </View>
          <View style={{ position: "absolute", top: 0, left: 0, right: 0, alignItems: "center", pointerEvents: "box-none" }}>
            <View style={{ width: 260 }}>
              <Plaque kind={() => "dark"} height={46}>
                <Text style={{ fontFamily: DISPLAY, fontSize: 19, fontWeight: "700", letterSpacing: 3, color: C.goldHi }}>
                  {t("builds")}
                </Text>
              </Plaque>
            </View>
          </View>
        </View>
        <View class="flex-row items-center gap-3">
          <Text class="flex-1 truncate" style={{ fontFamily: BODY, fontSize: 12, color: C.muted }}>
            {ON_WEB ? "" : `${top()?.buildPath ?? ""}  ·  `}
            {t("openHint")}
          </Text>
          <If when={!ON_WEB}>
            <PobUpdateBar />
          </If>
        </View>
        <If when={ON_WEB}>
          <View class="flex-row items-center gap-4 px-4 py-3" style={{ borderWidth: 1, borderColor: C.trimHi, backgroundColor: C.panel }}>
            <View class="flex-1 gap-0.5">
              <Text style={{ fontFamily: BODY, fontSize: 15, fontWeight: "700", color: C.goldHi }}>{t("desktopTitle")}</Text>
              <Text style={{ fontFamily: BODY, fontSize: 13, color: C.text }}>{t("desktopMore")}</Text>
            </View>
            <BrassButton label={t("desktopGet")} onPress={() => Pob.openUrl(`${website(language())}#download`)} testID="desktop-get" />
          </View>
        </If>
      </View>
      <NameDialog
        open={!!nameDialog()}
        title={t(nameDialog()?.kind === "rename" ? "rename" : nameDialog()?.kind === "copy" ? "copy" : "newFolder")}
        initial={(() => {
          const d = nameDialog();
          return d && d.kind !== "newFolder" ? (d.entry.folder ?? d.entry.name ?? "") : "";
        })()}
        where={(() => {
          const d = nameDialog();
          return d ? (d.kind === "newFolder" ? d.parent : d.entry.subPath) : "";
        })()}
        onClose={() => dialog.set(null)}
        onName={named}
      />
      <ConfirmDelete entry={(() => {
        const d = dialog();
        return d?.kind === "delete" ? d.entry : null;
      })()} onClose={() => dialog.set(null)} onDelete={remove} />
    </View>
  );
}

type Dialog = { kind: "newFolder"; parent: string } | { kind: "rename" | "copy" | "delete"; entry: BuildEntry };


/** A name for a new folder, or a new name for a build or a folder (or its copy), in `where` ("" for the top). */
function NameDialog(props: { open: boolean; title: string; initial: string; where: string; onClose: () => void; onName: (name: string) => Promise<void> }) {
  const name = signal("");
  const error = signal("");
  const busy = signal(false);
  // each opening starts from the entry's name
  effect(() => {
    if (!props.open) return;
    const first = props.initial;
    later(() => {
      name.set(first);
      error.set("");
    });
  });
  const done = async () => {
    if (!name().trim()) return;
    busy.set(true);
    try {
      await props.onName(name().trim());
      props.onClose();
    } catch (e) {
      error.set(String((e as Error).message ?? e));
    } finally {
      busy.set(false);
    }
  };
  return (
    <Modal
      open={props.open}
      onOpenChange={(open) => open || props.onClose()}
      title={props.title}
      footer={
        <View class="flex-row justify-end gap-2">
          <Button label={tr("Cancel")} variant="ghost" onPress={props.onClose} />
          <Button label={t("ok")} variant="primary" busy={busy()} disabled={!name().trim()} onPress={() => void done()} />
        </View>
      }
    >
      <View class="gap-2">
        <If when={props.where}>
          <Text tone="muted" variant="caption">
            {props.where}
          </Text>
        </If>
        <Input
          value={name()}
          onChange={(v) => {
            name.set(v);
            error.set("");
          }}
          onSubmit={() => void done()}
          accessibilityLabel={t("name")}
          placeholder={t("name")}
          autoFocus
        />
        <If when={error()}>
          <Text tone="destructive" variant="caption">
            {error()}
          </Text>
        </If>
      </View>
    </Modal>
  );
}

/** Asks before deleting a build, or a folder with all it holds: it cannot be undone. */
function ConfirmDelete(props: { entry: BuildEntry | null; onClose: () => void; onDelete: (e: BuildEntry) => Promise<void> }) {
  const error = signal("");
  const busy = signal(false);
  const go = async () => {
    const e = props.entry;
    if (!e) return;
    busy.set(true);
    try {
      await props.onDelete(e);
      error.set("");
      props.onClose();
    } catch (err) {
      error.set(String((err as Error).message ?? err));
    } finally {
      busy.set(false);
    }
  };
  const close = () => {
    error.set("");
    props.onClose();
  };
  return (
    <Modal
      open={!!props.entry}
      onOpenChange={(open) => open || close()}
      title={t("delete")}
      footer={
        <View class="flex-row justify-end gap-2">
          <Button label={tr("Cancel")} variant="ghost" onPress={close} />
          <Button label={t("delete")} variant="destructive" busy={busy()} onPress={() => void go()} />
        </View>
      }
    >
      <View class="gap-2">
        <Text>
          {props.entry?.folder ? t("deleteFolder").replace("{name}", props.entry.folder) : t("deleteBuild").replace("{name}", props.entry?.name ?? "")}
        </Text>
        <If when={error()}>
          <Text tone="destructive" variant="caption">
            {error()}
          </Text>
        </If>
      </View>
    </Modal>
  );
}
