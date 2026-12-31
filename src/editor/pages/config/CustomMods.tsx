// The Configuration page's custom modifiers: lines of the user's own that Path of Building counts as if an item or a
// passive had them, in its groups (service/config.lua `mods`), each with a name and a switch. Beside what is typed,
// every line with a mark for whether POB reads it, checked as it is typed: a line it cannot read changes nothing.
import { cleanup, resource, signal, View } from "nsh";
import { Button, Card, confirm, Icon, IconButton, Input, Switch, Text, TextArea } from "../../../ui";
import { page } from "../../BuildEditor";
import { tr } from "../../i18n";
import { beforeLeaving } from "../../saving";
import { build, change, pob } from "../../session";
import { wordsOf } from "../../words";

type Line = { text: string; state: "" | "ok" | "no"; rest?: string };
type Group = { title: string; enabled: boolean; text: string; lines: Line[] };
type Mods = { groups: Group[]; many: boolean };

const w = wordsOf({
  en: {
    title: "Custom modifiers", hint: "One modifier a line, as an item or a passive writes it", placeholder: "+50 to maximum Life\n10% increased Attack Speed", add: "Add a group", remove: "Remove the group", removeAsk: "Remove this group and its lines?",
    on: "Counted", name: "Name of the group", read: "{0} read", unread: "{0} not read", rest: "not read: {0}", ok: "Read", no: "Not read", none: "What Path of Building makes of each line shows here",
  },
  "zh-rCN": {
    title: "自定义词缀", hint: "每行一条，写法与装备或天赋上的词缀相同", placeholder: "+50 to maximum Life\n10% increased Attack Speed", add: "添加一组", remove: "删除这一组", removeAsk: "删除这一组和其中的词缀？",
    on: "计入", name: "分组名称", read: "已识别 {0} 条", unread: "未识别 {0} 条", rest: "未识别的部分：{0}", ok: "已识别", no: "未识别", none: "这里会显示 Path of Building 对每一行的识别结果",
  },
  "zh-rTW": {
    title: "自訂詞綴", hint: "每行一條，寫法與裝備或天賦上的詞綴相同", placeholder: "+50 to maximum Life\n10% increased Attack Speed", add: "新增一組", remove: "刪除這一組", removeAsk: "刪除這一組和其中的詞綴？",
    on: "計入", name: "分組名稱", read: "已辨識 {0} 條", unread: "未辨識 {0} 條", rest: "未辨識的部分：{0}", ok: "已辨識", no: "未辨識", none: "這裡會顯示 Path of Building 對每一行的辨識結果",
  },
  "ko-KR": {
    title: "사용자 지정 속성", hint: "아이템이나 패시브에 적힌 그대로 한 줄에 하나씩", placeholder: "+50 to maximum Life\n10% increased Attack Speed", add: "그룹 추가", remove: "그룹 삭제", removeAsk: "이 그룹과 내용을 삭제할까요?",
    on: "적용", name: "그룹 이름", read: "{0}개 인식", unread: "{0}개 인식 못함", rest: "인식 못한 부분: {0}", ok: "인식됨", no: "인식 못함", none: "각 줄을 Path of Building이 어떻게 읽는지 여기에 표시됩니다",
  },
});

const fail = (e: unknown) => build.error.set(String((e as Error).message ?? e));

type Draft = { text?: string; title?: string };

export function CustomMods() {
  const mods = resource(
    () => page() === "config" && build.open() && build.revision() + 1,
    () => pob<Mods>("config.mods"),
  );
  // what is typed and POB has not read back, by the group's place
  const drafts = signal<Record<number, Draft>>({});
  const checked = signal<Record<number, { text: string; lines: Line[] }>>({});
  const timers = new Map<number, ReturnType<typeof setTimeout>>();
  const checks = new Map<number, ReturnType<typeof setTimeout>>();

  const send = async (i: number) => {
    clearTimeout(timers.get(i));
    timers.delete(i);
    const draft = drafts()[i];
    if (!draft) return;
    await change("config.modsSet", { index: i + 1, ...draft });
    // shown as sent at once: a name changes no number, so nothing would read it again
    if (mods()?.groups[i]) mods.mutate({ ...mods()!, groups: mods()!.groups.map((x, n) => (n === i ? { ...x, ...draft, lines: checked()[i]?.text === draft.text ? checked()[i]!.lines : x.lines } : x)) });
    // typed on meanwhile: that is still to go
    if (drafts()[i] === draft) drafts.update(({ [i]: _, ...rest }) => rest);
  };
  const flush = async () => {
    for (const i of [...timers.keys()]) await send(i);
  };
  const unregister = beforeLeaving(flush);
  cleanup(() => {
    unregister();
    for (const c of checks.values()) clearTimeout(c);
    void flush().catch(fail);
  });

  const type = (i: number, draft: Draft) => {
    drafts.update((d) => ({ ...d, [i]: { ...d[i], ...draft } }));
    clearTimeout(timers.get(i));
    timers.set(i, setTimeout(() => void send(i).catch(fail), 600));
    if (draft.text === undefined) return;
    const text = draft.text;
    clearTimeout(checks.get(i));
    checks.set(
      i,
      setTimeout(() => {
        void pob<{ lines: Line[] }>("config.modsCheck", { text }).then(
          ({ lines }) => drafts()[i]?.text === text && checked.update((c) => ({ ...c, [i]: { text, lines } })),
          () => {},
        );
      }, 150),
    );
  };
  /** Another set of groups: what is waiting goes first, for its place may be another's after. */
  const whole = async (op: string, args?: Record<string, unknown>) => {
    await flush();
    await change(op, args);
    checked.set({});
    mods.refetch();
  };
  const remove = async (i: number) => {
    const g = mods()?.groups[i];
    if (g?.text.trim() && !(await confirm({ title: w("removeAsk"), description: g.title, action: w("remove"), destructive: true }))) return;
    await whole("config.modsRemove", { index: i + 1 }).catch(fail);
  };

  return (
    <If when={mods()}>
      {(m) => (
        <Card
          title={w("title")}
          bodyClass=""
          actions={
            <If when={m().many}>
              <Button label={w("add")} icon="plus" size="sm" variant="ghost" onPress={() => void whole("config.modsAdd").catch(fail)} testID="mods-add" />
            </If>
          }
        >
          <View class="gap-3 p-3">
            <Text variant="caption" tone="muted">
              {w("hint")}
            </Text>
            <Each of={m().groups.map((group, i) => ({ group, i }))} key={(g) => g.i}>
              {(g) => {
                const i = g().i;
                const text = () => drafts()[i]?.text ?? g().group.text;
                const lines = () => (checked()[i]?.text === text() ? checked()[i]!.lines : g().group.lines);
                const count = (state: Line["state"]) => lines().filter((l) => l.state === state).length;
                return (
                  <View class="gap-2" classList={{ "border-t border-border pt-3": i > 0 }}>
                    <View class="flex-row items-center gap-3">
                      <If when={m().many}>
                        <Switch hideLabel checked={g().group.enabled} onChange={(enabled) => void whole("config.modsSet", { index: i + 1, enabled }).catch(fail)} label={`${w("on")}: ${g().group.title}`} />
                        <Input value={drafts()[i]?.title ?? g().group.title} onChange={(title) => type(i, { title })} accessibilityLabel={w("name")} placeholder={w("name")} class="w-56" />
                      </If>
                      <View class="flex-1" />
                      <If when={count("ok")}>
                        {(n) => (
                          <Text variant="caption" tone="positive">
                            {w("read", { 0: n() })}
                          </Text>
                        )}
                      </If>
                      <If when={count("no")}>
                        {(n) => (
                          <Text variant="caption" tone="warning">
                            {w("unread", { 0: n() })}
                          </Text>
                        )}
                      </If>
                      <If when={m().many}>
                        <IconButton icon="trash" size="sm" label={w("remove")} onPress={() => void remove(i)} />
                      </If>
                    </View>
                    <View class="flex-row items-stretch gap-3" classList={{ "opacity-60": !g().group.enabled }}>
                      <TextArea value={text()} onChange={(v) => type(i, { text: v })} placeholder={w("placeholder")} accessibilityLabel={`${w("title")} ${g().group.title}`} class="min-h-28 min-w-0 flex-1 font-mono text-xs" />
                      <View class="min-w-0 flex-1 gap-0.5 border-l border-trim/40 pl-3" accessibilityLiveRegion="polite">
                        <If when={count("ok") + count("no")} else={<Text variant="caption" tone="muted">{w("none")}</Text>}>
                          <Each of={lines().filter((l) => l.state)}>
                            {(l) => (
                              <View class="flex-row items-start gap-2 py-0.5">
                                <Icon name={l().state === "ok" ? "check" : "x"} size="sm" tone={l().state === "ok" ? "primary" : "warning"} label={l().state === "ok" ? w("ok") : w("no")} />
                                <View class="min-w-0 flex-1">
                                  <Text variant="caption">{tr(l().text)}</Text>
                                  <If when={l().rest}>
                                    {(rest) => (
                                      <Text variant="caption" tone="warning">
                                        {w("rest", { 0: rest() })}
                                      </Text>
                                    )}
                                  </If>
                                </View>
                              </View>
                            )}
                          </Each>
                        </If>
                      </View>
                    </View>
                  </View>
                );
              }}
            </Each>
          </View>
        </Card>
      )}
    </If>
  );
}
