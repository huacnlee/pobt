// The build's versions (Path of Building's loadouts: a passive tree with the skill set, item set and configuration of
// the same name), in the middle of the editor's header: the one in use, chosen from a drop-down; a new one (a copy of
// the one in use, or empty); and a dialog to rename and delete them. Read through service/loadouts.lua; each change
// goes through POB and recalculates (session.ts `change`). Hidden on a POB without loadouts.
import { resource, signal, View } from "nsh";
import { Button, confirm, IconButton, Input, Modal, Row, Select, Switch, Text } from "../ui";
import { language } from "./i18n";
import { build, change, pob } from "./session";

/** A loadout as POB lists it: `name` POB's (what it is found by), `title` without POB's link in braces. */
type Loadout = { name: string; title: string };
type Loadouts = { available: boolean; loadouts: Loadout[]; active: string | null };

const changes = signal(0);
const after = (p: Promise<void>) => p.then(() => changes.set(changes() + 1));

export function LoadoutSwitcher() {
  const data = resource(
    () => build.open() && `${build.revision()}:${changes()}`,
    () => pob<Loadouts>("loadouts.read"),
  );
  const list = () => data()?.loadouts ?? [];
  const adding = signal(false);
  const managing = signal(false);
  return (
    <If when={data()?.available}>
      <View class="flex-row items-center gap-1">
        <Text variant="caption" tone="muted">
          {ls("version")}
        </Text>
        <Select
          label={ls("version")}
          class="w-52"
          options={list().map((l) => ({ value: l.name, title: l.title }))}
          value={data()?.active ?? null}
          placeholder={ls("none")}
          onChange={(name) => void after(change("loadouts.switch", { name }))}
        />
        <IconButton icon="plus" label={ls("add")} onPress={() => adding.set(true)} />
        <IconButton icon="settings" label={ls("manage")} onPress={() => managing.set(true)} />
        <If when={adding()}>
          <AddDialog current={data()?.active ?? null} taken={list().map((l) => l.title)} onClose={() => adding.set(false)} />
        </If>
        <If when={managing()}>
          <ManageDialog list={list()} active={data()?.active ?? null} onClose={() => managing.set(false)} />
        </If>
      </View>
    </If>
  );
}

/** A new version: its name, and whether it starts as a copy of the one in use (else empty). */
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

/** The versions: each renamed in place, deleted (the last one stays), or used. */
function ManageDialog(props: { list: Loadout[]; active: string | null; onClose: () => void }) {
  const editing = signal<string | null>(null);
  const text = signal("");
  const rename = async (l: Loadout) => {
    const to = text().trim();
    editing.set(null);
    if (!to || to === l.title) return;
    await after(change("loadouts.rename", { name: l.name, to }));
  };
  const remove = async (l: Loadout) => {
    const ok = await confirm({ title: ls("deleteTitle"), description: ls("deleteHint").replace("{0}", l.title), action: ls("delete") });
    if (ok) await after(change("loadouts.delete", { name: l.name }));
  };
  return (
    <Modal
      open
      onOpenChange={(o) => !o && props.onClose()}
      title={ls("manageTitle")}
      description={ls("manageHint")}
      class="w-[560px]"
      footer={
        <View class="flex-row justify-end">
          <Button label={ls("done")} variant="primary" onPress={props.onClose} />
        </View>
      }
    >
      <View class="gap-1">
        <Each of={props.list} key={(l) => l.name}>
          {(l) => (
            <Row label={l().title} selected={l().name === props.active} onPress={() => void after(change("loadouts.switch", { name: l().name }))}>
              <View class="flex-1 flex-row items-center gap-2 px-2">
                <If
                  when={editing() === l().name}
                  else={
                    <Text class="flex-1 truncate" tone={l().name === props.active ? "primary" : "default"}>
                      {l().title}
                    </Text>
                  }
                >
                  <Input accessibilityLabel={ls("name")} autoFocus class="flex-1" value={text()} onChange={(v) => text.set(v)} onSubmit={() => void rename(l())} />
                </If>
                <If when={l().name === props.active}>
                  <Text variant="caption" tone="primary">
                    {ls("inUse")}
                  </Text>
                </If>
                <IconButton
                  icon={editing() === l().name ? "check" : "file-text"}
                  label={ls("rename")}
                  onPress={() => {
                    if (editing() === l().name) void rename(l());
                    else {
                      text.set(l().title);
                      editing.set(l().name);
                    }
                  }}
                />
                <IconButton icon="trash" label={ls("delete")} disabled={props.list.length < 2} onPress={() => void remove(l())} />
              </View>
            </Row>
          )}
        </Each>
      </View>
    </Modal>
  );
}

const EN = {
  version: "Version",
  none: "No version",
  add: "New version",
  manage: "Manage versions",
  addTitle: "New version",
  addHint: "A version has its own passive tree, skills, items and configuration: one for the campaign, one for mapping, one for the endgame…",
  name: "Name",
  namePlaceholder: "Campaign, Early maps, Endgame…",
  copyCurrent: "Start as a copy of the version in use",
  taken: "A version of that name is there already.",
  cancel: "Cancel",
  manageTitle: "Versions",
  manageHint: "Press a version to use it.",
  inUse: "In use",
  rename: "Rename",
  delete: "Delete",
  deleteTitle: "Delete this version?",
  deleteHint: "{0}: its passive tree, skills, items and configuration go with it.",
  done: "Done",
};
type Key = keyof typeof EN;
const STRINGS: Record<string, Partial<Record<Key, string>>> = {
  "zh-rCN": {
    version: "版本",
    none: "无版本",
    add: "新建版本",
    manage: "管理版本",
    addTitle: "新建版本",
    addHint: "每个版本有自己的天赋树、技能、装备和配置：剧情一套、开荒一套、终局一套……",
    name: "名称",
    namePlaceholder: "剧情、开荒、异界、终局……",
    copyCurrent: "以当前版本为副本开始",
    taken: "已有同名版本。",
    cancel: "取消",
    manageTitle: "版本",
    manageHint: "点按一个版本即可切换。",
    inUse: "使用中",
    rename: "重命名",
    delete: "删除",
    deleteTitle: "删除这个版本？",
    deleteHint: "{0}：它的天赋树、技能、装备和配置会一起删除。",
    done: "完成",
  },
  "zh-rTW": {
    version: "版本",
    none: "無版本",
    add: "新建版本",
    manage: "管理版本",
    addTitle: "新建版本",
    addHint: "每個版本有自己的天賦樹、技能、裝備和設定：劇情一套、開荒一套、終局一套……",
    name: "名稱",
    namePlaceholder: "劇情、開荒、異界、終局……",
    copyCurrent: "以目前版本為副本開始",
    taken: "已有同名版本。",
    cancel: "取消",
    manageTitle: "版本",
    manageHint: "點按一個版本即可切換。",
    inUse: "使用中",
    rename: "重新命名",
    delete: "刪除",
    deleteTitle: "刪除這個版本？",
    deleteHint: "{0}：它的天賦樹、技能、裝備和設定會一起刪除。",
    done: "完成",
  },
  "ko-KR": {
    version: "버전",
    none: "버전 없음",
    add: "새 버전",
    manage: "버전 관리",
    addTitle: "새 버전",
    addHint: "버전마다 패시브 트리, 스킬, 아이템, 설정이 따로 있습니다: 캠페인, 초반 맵, 엔드게임…",
    name: "이름",
    namePlaceholder: "캠페인, 초반 맵, 엔드게임…",
    copyCurrent: "사용 중인 버전의 사본으로 시작",
    taken: "같은 이름의 버전이 이미 있습니다.",
    cancel: "취소",
    manageTitle: "버전",
    manageHint: "버전을 누르면 그 버전을 사용합니다.",
    inUse: "사용 중",
    rename: "이름 바꾸기",
    delete: "삭제",
    deleteTitle: "이 버전을 삭제할까요?",
    deleteHint: "{0}: 패시브 트리, 스킬, 아이템, 설정이 함께 삭제됩니다.",
    done: "완료",
  },
};

/** A string of the versions in the language in use; reactive. */
function ls(key: Key): string {
  const lang = language();
  return (lang && STRINGS[lang]?.[key]) || EN[key];
}
