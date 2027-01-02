// The build's loadouts (方案; Path of Building's loadouts: a passive tree with the skill set, item set and configuration of
// the same name), in the middle of the editor's header: the one in use, chosen from a drop-down; a new one (a copy of
// the one in use, or empty); a dialog to rename and delete them; and Import, another build brought in as a loadout or
// as an update of the one in use. Read through service/loadouts.lua; each change
// goes through POB and recalculates (session.ts `change`). Hidden on a POB without loadouts.
import { resource, signal, View } from "nsh";
import { linkOf, loadLinks, sameCharacter } from "../characters/links";
import { charactersOf, importCharacter, keyOf, linkTo, loadAccounts, reading, updateOpenBuild } from "../characters/store";
import { ch } from "../characters/strings";
import { Button, confirm, IconButton, Input, Modal, ModalScroll, Row, Segmented, Select, Switch, Text, TextArea, toast } from "../ui";
import { ClassThumb } from "./ClassArt";
import { language, t, tr } from "./i18n";
import { build, change, importIntoBuild, openBuilds, pob, service } from "./session";

/** A loadout as POB lists it: `name` POB's (what it is found by), `title` without POB's link in braces; then whose
 * passive tree it has, the points spent on it and its version. */
type Loadout = { name: string; title: string; className?: string; ascendClassName?: string; points?: number; version?: string };
type Loadouts = { available: boolean; loadouts: Loadout[]; active: string | null };

const changes = signal(0);
const after = (p: Promise<void>) => p.then(() => changes.set(changes() + 1));

/** The character the build open was made from. */
const linked = () => linkOf(build.sidebar()?.summary.path, openBuilds().active);

export function LoadoutSwitcher() {
  void loadLinks();
  loadAccounts();
  const update = () => {
    const link = linked();
    if (link) void updateOpenBuild(link).then((done) => done && changes.set(changes() + 1), (e) => toast(String((e as Error).message ?? e), "error"));
  };
  const data = resource(
    () => build.open() && `${build.revision()}:${changes()}`,
    () => pob<Loadouts>("loadouts.read"),
  );
  const list = () => data()?.loadouts ?? [];
  const adding = signal(false);
  const managing = signal(false);
  const importing = signal(false);
  return (
    <If when={data()?.available}>
      <View class="min-w-0 shrink flex-row items-center gap-1">
        <Select
          label={ls("version")}
          class="w-52 min-w-24 shrink"
          options={list().map((l) => ({ value: l.name, title: l.title }))}
          value={data()?.active ?? null}
          placeholder={ls("none")}
          onChange={(name) => void after(change("loadouts.switch", { name }))}
        />
        <IconButton icon="plus" label={ls("add")} onPress={() => adding.set(true)} />
        <IconButton icon="settings" label={ls("manage")} onPress={() => managing.set(true)} />
        {/* another build into this one: a new loadout of it, or an update of the one in use */}
        <Button label={ls("importShort")} icon="download" size="sm" onPress={() => importing.set(true)} testID="loadout-import" />
        {/* made from a character: the loadout in use brought up to it with one press */}
        <If when={linked()}>
          {(link) => <Button label={reading()?.step || ch("updateOpen")} icon="refresh-cw" size="sm" busy={!!reading()} disabled={!!reading()} tooltip={ch("updateOpenHint", { name: link().character })} onPress={update} testID="update-character" />}
        </If>
        <If when={importing()}>
          <ImportDialog onClose={() => importing.set(false)} />
        </If>
        <If when={adding()}>
          <AddDialog current={data()?.active ?? null} taken={list().map((l) => l.title)} onClose={() => adding.set(false)} />
        </If>
        <If when={managing()}>
          <ManageDialog
            list={list()}
            active={data()?.active ?? null}
            onAdd={() => {
              managing.set(false);
              adding.set(true);
            }}
            onClose={() => managing.set(false)}
          />
        </If>
      </View>
    </If>
  );
}

/** A new loadout: its name, and whether it starts as a copy of the one in use (else empty). */
function AddDialog(props: { current: string | null; taken: string[]; onClose: () => void }) {
  const name = signal("");
  const copy = signal(!!props.current);
  const busy = signal(false);
  const error = () => (props.taken.includes(name().trim()) ? ls("taken") : "");
  const add = async () => {
    if (!name().trim() || error()) return;
    busy.set(true);
    await after(change("loadouts.new", { name: name().trim(), copy: copy() ? props.current : null }));
    busy.set(false);
    props.onClose();
  };
  return (
    <Modal
      open
      onOpenChange={(o) => !o && props.onClose()}
      title={ls("addTitle")}
      description={ls("addHint")}
      footer={
        <View class="flex-row justify-end gap-2">
          <Button label={ls("cancel")} onPress={props.onClose} />
          <Button label={ls("add")} variant="primary" busy={busy()} disabled={!name().trim() || !!error()} onPress={() => void add()} />
        </View>
      }
    >
      <View class="gap-3">
        <Input accessibilityLabel={ls("name")} autoFocus value={name()} onChange={(v) => name.set(v)} placeholder={ls("namePlaceholder")} invalid={!!error()} onSubmit={() => void add()} />
        <If when={error()}>
          <Text variant="caption" tone="negative">
            {error()}
          </Text>
        </If>
        <If when={props.current}>
          <Switch checked={copy()} onChange={(on) => copy.set(on)} label={ls("copyCurrent")} />
        </If>
      </View>
    </Modal>
  );
}

/** Whose tree a loadout has: its ascendancy, or its class before it has one. */
const whose = (l: Loadout) => (l.ascendClassName && l.ascendClassName !== "None" ? l.ascendClassName : (l.className ?? ""));

/** The loadouts, each with the picture of its ascendancy, the points on its tree and the tree's version: one is used by
 * a press, renamed in place, or deleted (the last one stays). */
function ManageDialog(props: { list: Loadout[]; active: string | null; onAdd: () => void; onClose: () => void }) {
  const editing = signal<string | null>(null);
  const text = signal("");
  const rename = async (l: Loadout) => {
    const to = text().trim();
    editing.set(null);
    if (!to || to === l.title) return;
    await after(change("loadouts.rename", { name: l.name, to }));
  };
  const remove = async (l: Loadout) => {
    const ok = await confirm({ title: ls("deleteTitle"), description: ls("deleteHint").replace("{0}", l.title), action: ls("delete"), destructive: true });
    if (ok) await after(change("loadouts.delete", { name: l.name }));
  };
  const about = (l: Loadout) => [whose(l) && tr(whose(l)), l.points !== undefined && ls("points").replace("{0}", String(l.points)), l.version].filter(Boolean).join(" · ");
  return (
    <Modal
      open
      onOpenChange={(o) => !o && props.onClose()}
      title={ls("manageTitle")}
      class="w-[520px]"
      footer={
        <View class="flex-1 flex-row">
          <Button label={ls("add")} icon="plus" onPress={props.onAdd} />
        </View>
      }
    >
      <ModalScroll contentClass="py-3">
        <View class="gap-2" role="list" accessibilityLabel={ls("manageTitle")}>
          <Each of={props.list} key={(l) => l.name}>
            {(l) => {
              const used = () => l().name === props.active;
              const renaming = () => editing() === l().name;
              return (
                <Row
                  label={l().title}
                  selected={used()}
                  class={`h-14 overflow-hidden rounded border p-0 ${used() ? "border-trim-hi" : "border-border"}`}
                  onPress={() => !used() && !renaming() && void after(change("loadouts.switch", { name: l().name }))}
                >
                  <ClassThumb name={whose(l())} width={40} height={40} lit={used()} class="ml-3" />
                  <View class="min-w-0 flex-1 gap-1 pl-2">
                    <If when={renaming()} else={<Text class={`truncate ${used() ? "font-semibold" : ""}`}>{l().title}</Text>}>
                      <Input accessibilityLabel={ls("name")} autoFocus value={text()} onChange={(v) => text.set(v)} onSubmit={() => void rename(l())} />
                    </If>
                    <If when={!renaming()}>
                      <Text variant="caption" tone="muted" class="truncate">
                        {about(l())}
                      </Text>
                    </If>
                  </View>
                  <If when={used() && !renaming()}>
                    <Text variant="caption" tone="muted" class="shrink-0">
                      {ls("inUse")}
                    </Text>
                  </If>
                  <View class="shrink-0 flex-row pr-2">
                    <IconButton
                      icon={renaming() ? "check" : "pencil"}
                      label={ls("rename")}
                      onPress={() => {
                        if (renaming()) void rename(l());
                        else {
                          text.set(l().title);
                          editing.set(l().name);
                        }
                      }}
                    />
                    <IconButton icon="trash" label={ls("delete")} disabled={props.list.length < 2} onPress={() => void remove(l())} />
                  </View>
                </Row>
              );
            }}
          </Each>
        </View>
      </ModalScroll>
    </Modal>
  );
}

/** Another build (a code, a link) brought into the open one: as a new loadout, or in place of the loadout in use (an
 * update from the character). Its configuration is the loadout's only when ticked: by default the one in use stays. */
export function ImportDialog(props: { onClose: () => void }) {
  const text = signal("");
  // a character of the accounts kept (the build's own first), or a code
  const mine = () => charactersOf(service.game() ?? "poe1");
  const from = signal<"character" | "code">(mine().length ? "character" : "code");
  const own = linked();
  const first = mine().find((o) => own && sameCharacter(linkTo(o), own)) ?? mine()[0];
  const picked = signal<string | null>(first ? keyOf(first) : null);
  const character = () => mine().find((o) => keyOf(o) === picked());
  // an update of the loadout in use by default (a character re-imported); a new loadout when chosen
  const mode = signal<"add" | "replace">("replace");
  const name = signal("");
  const config = signal(false);
  const busy = signal(false);
  const error = signal("");
  const ready = () => (from() === "character" ? !!character() : !!text().trim()) && (mode() === "replace" || !!name().trim());
  const go = async () => {
    if (!ready() || busy()) return;
    busy.set(true);
    error.set("");
    try {
      const how = { mode: mode(), name: name().trim(), config: config() };
      if (from() === "character") await importCharacter(character()!, how);
      else await importIntoBuild(text(), how);
      changes.set(changes() + 1);
      props.onClose();
    } catch (e) {
      const m = String((e as Error).message ?? e);
      error.set(m === "busy" ? ls("importBusy") : m);
    } finally {
      busy.set(false);
    }
  };
  return (
    <Modal
      open
      onOpenChange={(o) => !o && props.onClose()}
      title={ls("importTitle")}
      description={ls("importHint")}
      class="w-[560px]"
      footer={
        <View class="flex-row justify-end gap-2">
          <Button label={ls("cancel")} onPress={props.onClose} />
          <Button testID="import-go" label={ls("importGo")} variant="primary" busy={busy()} disabled={!ready()} onPress={() => void go()} />
        </View>
      }
    >
      <View class="gap-3">
        <If when={mine().length}>
          <Segmented<"character" | "code">
            label={ls("importTitle")}
            value={from()}
            onChange={(v) => from.set(v as "character" | "code")}
            items={[
              { value: "character", label: ch("fromCharacter"), testID: "import-from-character" },
              { value: "code", label: ch("fromCode"), testID: "import-from-code" },
            ]}
          />
        </If>
        <If
          when={from() === "character"}
          else={<TextArea value={text()} onChange={(v) => text.set(v)} placeholder={ls("importPlaceholder")} accessibilityLabel={ls("importPlaceholder")} autoFocus class="h-24" />}
        >
          <Select
            label={ch("choose")}
            value={picked()}
            onChange={(v) => picked.set(v)}
            searchable={mine().length > 8}
            options={mine().map((o) => ({ value: keyOf(o), title: [o.character.name, tr(o.character.class ?? ""), `${t("level")} ${o.character.level}`, o.character.league].filter(Boolean).join(" · ") }))}
          />
        </If>
        <Segmented<"add" | "replace">
          label={ls("importAs")}
          value={mode()}
          onChange={(m) => mode.set(m as "add" | "replace")}
          items={[
            { value: "add", label: ls("asNew") },
            { value: "replace", label: ls("asReplace") },
          ]}
        />
        <If when={mode() === "add"}>
          <Input accessibilityLabel={ls("name")} value={name()} onChange={(v) => name.set(v)} placeholder={ls("namePlaceholder")} onSubmit={() => void go()} />
        </If>
        <Switch checked={config()} onChange={(on) => config.set(on)} label={ls("importConfig")} />
        <Text variant="caption" tone="muted">
          {config() ? ls("importConfigOn") : ls("importConfigOff")}
        </Text>
        <If when={error()}>
          <Text variant="caption" tone="negative">
            {error()}
          </Text>
        </If>
      </View>
    </Modal>
  );
}

const EN = {
  version: "Loadout",
  none: "No loadout",
  add: "New loadout",
  manage: "Manage loadouts",
  addTitle: "New loadout",
  addHint: "A loadout has its own passive tree, skills, items and configuration: one for the campaign, one for mapping, one for the endgame…",
  name: "Name",
  namePlaceholder: "Campaign, Early maps, Endgame…",
  copyCurrent: "Start as a copy of the loadout in use",
  taken: "A loadout of that name is there already.",
  cancel: "Cancel",
  manageTitle: "Loadouts",
  points: "{0} points",
  inUse: "In use",
  rename: "Rename",
  delete: "Delete",
  deleteTitle: "Delete this loadout?",
  deleteHint: "{0}: its passive tree, skills, items and configuration go with it.",
  importTitle: "Import into this build",
  importHint: "A build code, a link, or a WeGame share link: as a new loadout of this build, or in place of the loadout in use (to update it).",
  importPlaceholder: "Paste a build code or a link",
  importAs: "Import as",
  asNew: "A new loadout",
  asReplace: "Replace the loadout in use",
  importConfig: "Take its configuration too",
  importConfigOff: "The configuration in use stays (enemy, buffs, conditions…).",
  importConfigOn: "Its configuration replaces the one in use.",
  importGo: "Import",
  importShort: "Import",
  importBusy: "Characters are being read already: try again once it is done.",
};
type Key = keyof typeof EN;
const STRINGS: Record<string, Partial<Record<Key, string>>> = {
  "zh-rCN": {
    version: "方案",
    none: "无方案",
    add: "新建方案",
    manage: "管理方案",
    addTitle: "新建方案",
    addHint: "每个方案有自己的天赋树、技能、装备和配置：剧情一套、开荒一套、终局一套……",
    name: "名称",
    namePlaceholder: "剧情、开荒、异界、终局……",
    copyCurrent: "以当前方案为副本开始",
    taken: "已有同名方案。",
    cancel: "取消",
    manageTitle: "方案",
    points: "{0} 点天赋",
    inUse: "使用中",
    rename: "重命名",
    delete: "删除",
    deleteTitle: "删除这个方案？",
    deleteHint: "{0}：它的天赋树、技能、装备和配置会一起删除。",
    importTitle: "导入到当前构筑",
    importHint: "构筑分享码、链接或 WeGame 分享链接：作为当前构筑的新方案，或替换正在使用的方案（用于更新）。",
    importPlaceholder: "粘贴构筑分享码或链接",
    importAs: "导入为",
    asNew: "新方案",
    asReplace: "替换当前方案",
    importConfig: "同时覆盖配置",
    importConfigOff: "保留当前的配置（敌人、增益、条件等）。",
    importConfigOn: "用导入构筑的配置替换当前配置。",
    importGo: "导入",
    importShort: "导入",
    importBusy: "正在读取角色，完成后再试。",
  },
  "zh-rTW": {
    version: "方案",
    none: "無方案",
    add: "新建方案",
    manage: "管理方案",
    addTitle: "新建方案",
    addHint: "每個方案有自己的天賦樹、技能、裝備和設定：劇情一套、開荒一套、終局一套……",
    name: "名稱",
    namePlaceholder: "劇情、開荒、異界、終局……",
    copyCurrent: "以目前方案為副本開始",
    taken: "已有同名方案。",
    cancel: "取消",
    manageTitle: "方案",
    points: "{0} 點天賦",
    inUse: "使用中",
    rename: "重新命名",
    delete: "刪除",
    deleteTitle: "刪除這個方案？",
    deleteHint: "{0}：它的天賦樹、技能、裝備和設定會一起刪除。",
    importTitle: "匯入到目前構築",
    importHint: "構築分享碼、連結或 WeGame 分享連結：作為目前構築的新方案，或取代正在使用的方案（用於更新）。",
    importPlaceholder: "貼上構築分享碼或連結",
    importAs: "匯入為",
    asNew: "新方案",
    asReplace: "取代目前方案",
    importConfig: "同時覆蓋設定",
    importConfigOff: "保留目前的設定（敵人、增益、條件等）。",
    importConfigOn: "用匯入構築的設定取代目前設定。",
    importGo: "匯入",
    importShort: "匯入",
    importBusy: "正在讀取角色，完成後再試。",
  },
  "ko-KR": {
    version: "로드아웃",
    none: "로드아웃 없음",
    add: "새 로드아웃",
    manage: "로드아웃 관리",
    addTitle: "새 로드아웃",
    addHint: "로드아웃마다 패시브 트리, 스킬, 아이템, 설정이 따로 있습니다: 캠페인, 초반 맵, 엔드게임…",
    name: "이름",
    namePlaceholder: "캠페인, 초반 맵, 엔드게임…",
    copyCurrent: "사용 중인 로드아웃의 사본으로 시작",
    taken: "같은 이름의 로드아웃이 이미 있습니다.",
    cancel: "취소",
    manageTitle: "로드아웃",
    points: "{0}포인트",
    inUse: "사용 중",
    rename: "이름 바꾸기",
    delete: "삭제",
    deleteTitle: "이 로드아웃을 삭제할까요?",
    deleteHint: "{0}: 패시브 트리, 스킬, 아이템, 설정이 함께 삭제됩니다.",
    importTitle: "이 빌드로 가져오기",
    importHint: "빌드 코드나 링크: 이 빌드의 새 로드아웃으로, 또는 사용 중인 로드아웃을 대신해(업데이트) 가져옵니다.",
    importPlaceholder: "빌드 코드나 링크를 붙여넣기",
    importAs: "가져오기 방식",
    asNew: "새 로드아웃",
    asReplace: "사용 중인 로드아웃 교체",
    importConfig: "설정도 덮어쓰기",
    importConfigOff: "사용 중인 설정(적, 버프, 조건 등)을 유지합니다.",
    importConfigOn: "가져온 빌드의 설정으로 바꿉니다.",
    importGo: "가져오기",
    importShort: "가져오기",
    importBusy: "캐릭터를 읽는 중입니다. 끝난 뒤 다시 시도하세요.",
  },
};

/** A string of the versions in the language in use; reactive. */
function ls(key: Key): string {
  const lang = language();
  return (lang && STRINGS[lang]?.[key]) || EN[key];
}
