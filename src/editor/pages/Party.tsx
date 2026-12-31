// The Party page: what other players' builds give this one, through Path of Building's own Party tab
// (service/party.lua). A supporting build's code or link shows what it carries (auras, curses, warcries, links, what
// it does to enemies); the user takes the kinds they want, sees each effect that is on this build, takes them off and
// puts them back, or clears them. Exporting this build's own support for others is a switch here too.
import { resource, Scroll, signal, View } from "nsh";
import { Badge, Button, Card, Checkbox, Empty, ErrorState, Icon, Input, Skeleton, Switch, Text } from "../../ui";
import { Diamond, PartTitle } from "../../ui/ornament";
import { ON_WEB } from "../../on-web";
import { page } from "../BuildEditor";
import { plain } from "../ColoredText";
import { t, tr } from "../i18n";
import { build, change, pob } from "../session";
import { codeOfWeGameShare, isWeGameShare } from "../wegame-share";
import { wordsOf } from "../words";

type Kind = "Aura" | "Curse" | "Warcry Skills" | "Link Skills" | "EnemyConditions" | "EnemyMods" | "Party Member Stats";
type KindData = { id: Kind; entries: { name: string; effect?: number }[]; text: string };
type Party = { available: boolean; applied: boolean; exporting: boolean; kinds: KindData[] };
type Offer = { support: boolean; kinds: KindData[] };

const w = wordsOf({
  en: {
    tab: "Party", title: "Bring in a supporting build", hint: "Paste the build code or link of the player who supports you. Their build must be exported with Export Support on.", placeholder: "Build code or link", look: "Look",
    take: "Take", replace: "Replace what is here", append: "Add to what is here", takeN: "Take {0}", nothing: "Nothing of this kind", noSupport: "This build carries no support. Ask its player to turn on Export Support in Path of Building's Import/Export tab (or here in POBT) and to copy the code again.",
    now: "What the party gives this build", on: "Counted in this build", clearAll: "Clear all", clear: "Clear", none: "Nothing from a party yet", more: "Details", less: "Hide details",
    own: "Support others with this build", ownHint: "Adds this build's auras, curses, warcries and enemy effects to its code, for others to bring in here.", missing: "This version of Path of Building has no Party tab.",
    rules: "Of one aura from several players, Path of Building counts the strongest; your own curses come before the party's.", unknown: "Path of Building does not know this site", web: "Other sites' links cannot be read in the browser: paste the build code.",
    Aura: "Auras", Curse: "Curses", "Warcry Skills": "Warcries", "Link Skills": "Links", EnemyConditions: "Conditions on enemies", EnemyMods: "Effects on enemies", "Party Member Stats": "The supporter's stats", extraAura: "Extra aura effects", otherEffects: "Other effects",
  },
  "zh-rCN": {
    tab: "队伍", title: "导入辅助玩家的构筑", hint: "粘贴辅助玩家的构筑代码或链接。对方导出时需要打开“导出辅助效果”。", placeholder: "构筑代码或链接", look: "查看",
    take: "导入", replace: "替换现有内容", append: "追加到现有内容", takeN: "导入 {0} 类", nothing: "没有这类效果", noSupport: "这个构筑没有带辅助效果。请对方在 Path of Building 的导入/导出页（或 POBT 的本页）打开“导出辅助效果”，再重新复制代码。",
    now: "队伍给这个构筑的效果", on: "计入这个构筑", clearAll: "全部清除", clear: "清除", none: "还没有来自队伍的效果", more: "详情", less: "收起详情",
    own: "用这个构筑辅助别人", ownHint: "把这个构筑的光环、诅咒、战吼和对敌人的效果写进它的代码，别人就能在这里导入。", missing: "这个版本的 Path of Building 没有队伍页。",
    rules: "多名玩家有同一个光环时，Path of Building 只计算最强的一个；你自己的诅咒优先于队友的。", unknown: "Path of Building 不认识这个网站", web: "浏览器里读不到其他网站的链接，请粘贴构筑代码。",
    Aura: "光环", Curse: "诅咒", "Warcry Skills": "战吼", "Link Skills": "链接技能", EnemyConditions: "敌人的状态", EnemyMods: "对敌人的效果", "Party Member Stats": "辅助玩家的属性", extraAura: "额外光环效果", otherEffects: "其他效果",
  },
  "zh-rTW": {
    tab: "隊伍", title: "匯入輔助玩家的配置", hint: "貼上輔助玩家的配置代碼或連結。對方匯出時需要開啟「匯出輔助效果」。", placeholder: "配置代碼或連結", look: "檢視",
    take: "匯入", replace: "取代現有內容", append: "加到現有內容", takeN: "匯入 {0} 類", nothing: "沒有這類效果", noSupport: "這個配置沒有帶輔助效果。請對方在 Path of Building 的匯入/匯出頁（或 POBT 的本頁）開啟「匯出輔助效果」，再重新複製代碼。",
    now: "隊伍給這個配置的效果", on: "計入這個配置", clearAll: "全部清除", clear: "清除", none: "還沒有來自隊伍的效果", more: "詳情", less: "收起詳情",
    own: "用這個配置輔助別人", ownHint: "把這個配置的光環、詛咒、戰吼和對敵人的效果寫進它的代碼，別人就能在這裡匯入。", missing: "這個版本的 Path of Building 沒有隊伍頁。",
    rules: "多名玩家有同一個光環時，Path of Building 只計算最強的一個；你自己的詛咒優先於隊友的。", unknown: "Path of Building 不認識這個網站", web: "瀏覽器裡讀不到其他網站的連結，請貼上配置代碼。",
    Aura: "光環", Curse: "詛咒", "Warcry Skills": "戰吼", "Link Skills": "連結技能", EnemyConditions: "敵人的狀態", EnemyMods: "對敵人的效果", "Party Member Stats": "輔助玩家的屬性", extraAura: "額外光環效果", otherEffects: "其他效果",
  },
  "ko-KR": {
    tab: "파티", title: "지원 빌드 가져오기", hint: "지원하는 플레이어의 빌드 코드나 링크를 붙여넣으세요. 상대가 지원 효과 내보내기를 켜고 내보낸 빌드여야 합니다.", placeholder: "빌드 코드 또는 링크", look: "확인",
    take: "가져오기", replace: "현재 내용 교체", append: "현재 내용에 추가", takeN: "{0}종류 가져오기", nothing: "이 종류의 효과 없음", noSupport: "이 빌드에는 지원 효과가 없습니다. 상대에게 Path of Building의 가져오기/내보내기 탭(또는 POBT의 이 페이지)에서 지원 효과 내보내기를 켜고 코드를 다시 복사해 달라고 하세요.",
    now: "파티가 이 빌드에 주는 효과", on: "이 빌드에 적용", clearAll: "모두 지우기", clear: "지우기", none: "아직 파티 효과가 없습니다", more: "자세히", less: "접기",
    own: "이 빌드로 다른 사람 지원", ownHint: "이 빌드의 오라, 저주, 함성, 적에 대한 효과를 코드에 담아 다른 사람이 여기서 가져올 수 있게 합니다.", missing: "이 버전의 Path of Building에는 파티 탭이 없습니다.",
    rules: "같은 오라가 여럿이면 Path of Building은 가장 강한 것만 계산하고, 내 저주가 파티의 저주보다 우선합니다.", unknown: "Path of Building이 모르는 사이트입니다", web: "브라우저에서는 다른 사이트의 링크를 읽을 수 없습니다. 빌드 코드를 붙여넣으세요.",
    Aura: "오라", Curse: "저주", "Warcry Skills": "함성", "Link Skills": "연결 스킬", EnemyConditions: "적의 상태", EnemyMods: "적에 대한 효과", "Party Member Stats": "지원 플레이어의 능력치", extraAura: "추가 오라 효과", otherEffects: "기타 효과",
  },
});

/** The page's name, for its tab and the palette. */
export const partyTab = () => w("tab");

const message = (e: unknown) => String((e as Error)?.message ?? e);

/** What was pasted, as POB reads it: the XML, or a build code (a link is fetched first, by POB's list of sites). */
async function source(input: string): Promise<{ xml?: string; code?: string }> {
  const text = input.trim();
  if (text.startsWith("<")) return { xml: text };
  if (isWeGameShare(text)) return { code: await codeOfWeGameShare(text) };
  if (!/^https?:\/\//i.test(text)) return { code: text };
  const url = await pob<string | null>("link", { url: text });
  if (!url) throw new Error(w("unknown"));
  const res = await fetch(url).catch((e) => {
    throw ON_WEB ? new Error(w("web")) : e;
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = (await res.text()).trim();
  return body.startsWith("<") ? { xml: body } : { code: body };
}

/** An entry's name: POB's two collections of effects have none of their own. */
const entryName = (name: string) => (name === "extraAura" || name === "otherEffects" ? w(name) : tr(name));

export function PartyPage() {
  const data = resource(
    // read while the page shows: POB recalculates on every change elsewhere too
    () => page() === "party" && build.open() && build.revision() + 1,
    () => pob<Party>("party.read"),
  );
  const busy = signal(false);
  const act = async (op: string, args?: Record<string, unknown>): Promise<boolean> => {
    if (busy()) return false;
    busy.set(true);
    try {
      await change(op, args);
      data.refetch();
      return true;
    } catch (e) {
      build.error.set(message(e));
      return false;
    } finally {
      busy.set(false);
    }
  };
  const held = () => (data()?.kinds ?? []).filter((k) => k.text.trim());
  return (
    <If when={build.open()} else={<Empty class="flex-1" title={t("noBuild")} />}>
      <If when={!data.error()} else={<ErrorState message={message(data.error())} onRetry={() => data.refetch()} />}>
        <If when={data()} else={<Skeleton class="m-4 h-48" />}>
          {(d) => (
            <If when={d().available} else={<Empty class="flex-1" title={w("missing")} />}>
              <Scroll class="flex-1" contentClass="gap-3 p-4" scrollbar>
                <Bring busy={busy()} has={held().length > 0} onTake={(args) => act("party.import", args)} />
                <Card
                  title={w("now")}
                  bodyClass=""
                  actions={
                    <If when={held().length}>
                      <Switch checked={d().applied} onChange={(on) => void act("party.apply", { on })} label={w("on")} disabled={busy()} />
                      <Button label={w("clearAll")} size="sm" variant="ghost" icon="trash" disabled={busy()} onPress={() => void act("party.clear")} />
                    </If>
                  }
                >
                  <If
                    when={held().length}
                    else={
                      <View class="flex-row items-center gap-2 p-4">
                        <Diamond />
                        <Text tone="muted">{w("none")}</Text>
                      </View>
                    }
                  >
                    <View class="gap-1 p-2" classList={{ "opacity-50": !d().applied }}>
                      <Each of={held()} key={(k) => k.id}>
                        {(k) => <Held kind={k()} busy={busy()} onClear={() => void act("party.clear", { kinds: [k().id] })} />}
                      </Each>
                    </View>
                  </If>
                  <Text variant="caption" tone="muted" class="border-t border-border px-4 py-2">
                    {w("rules")}
                  </Text>
                </Card>
                <Card title={w("own")} bodyClass="">
                  <View class="flex-row items-center gap-3 p-4">
                    <Text variant="caption" tone="muted" class="min-w-0 flex-1">
                      {w("ownHint")}
                    </Text>
                    <Switch hideLabel checked={d().exporting} onChange={(on) => void act("party.export", { on })} label={w("own")} disabled={busy()} />
                  </View>
                </Card>
              </Scroll>
            </If>
          )}
        </If>
      </If>
    </If>
  );
}

/** The effects a kind holds, each a small plate with its strength. */
function Entries(props: { kind: KindData }) {
  return (
    <View class="flex-row flex-wrap gap-1.5">
      <Each of={props.kind.entries}>
        {(e) => (
          <View class="flex-row items-center gap-1.5 border border-trim/60 bg-background/60 px-2 py-0.5">
            <Text variant="caption">{entryName(e().name)}</Text>
            <If when={e().effect}>
              {(n) => (
                <Text variant="caption" tone="muted" class="tabular-nums">
                  {`+${Math.round(n())}%`}
                </Text>
              )}
            </If>
          </View>
        )}
      </Each>
    </View>
  );
}

/** A kind on this build now, with POB's own text of it to read. */
function Held(props: { kind: KindData; busy: boolean; onClear: () => void }) {
  const open = signal(false);
  return (
    <View class="gap-2 px-2 py-2">
      <PartTitle title={w(props.kind.id)} count={String(props.kind.entries.length)}>
        <Button label={open() ? w("less") : w("more")} size="sm" variant="ghost" onPress={() => open.set(!open())} />
        <Button label={w("clear")} accessibilityLabel={`${w("clear")}: ${w(props.kind.id)}`} size="sm" variant="ghost" disabled={props.busy} onPress={props.onClear} />
      </PartTitle>
      <Entries kind={props.kind} />
      <If when={open()}>
        <Scroll class="border border-border bg-background" contentClass="p-2" style={{ maxHeight: 220 }} scrollbar>
          <Text class="select-text font-mono text-xs text-muted-foreground">{plain(props.kind.text)}</Text>
        </Scroll>
      </If>
    </View>
  );
}

/** The supporter's build pasted, looked into, and what to take of it chosen. */
function Bring(props: { busy: boolean; has: boolean; onTake: (args: Record<string, unknown>) => Promise<boolean> }) {
  const text = signal("");
  const looking = signal(false);
  const error = signal("");
  const found = signal<{ from: { xml?: string; code?: string }; offer: Offer } | null>(null);
  const chosen = signal<Kind[]>([]);
  const append = signal(false);
  const look = async () => {
    const asked = text();
    if (!asked.trim() || looking()) return;
    looking.set(true);
    error.set("");
    found.set(null);
    try {
      const from = await source(asked);
      const offer = await pob<Offer>("party.inspect", from);
      // another one pasted meanwhile
      if (text() !== asked) return;
      if (!offer.support) return error.set(w("noSupport"));
      found.set({ from, offer });
      chosen.set(offer.kinds.filter((k) => k.text.trim()).map((k) => k.id));
    } catch (e) {
      error.set(message(e));
    } finally {
      looking.set(false);
    }
  };
  const take = async () => {
    const f = found();
    if (!f || !chosen().length) return;
    if (await props.onTake({ ...f.from, kinds: chosen(), append: append() && props.has })) {
      found.set(null);
      text.set("");
    }
  };
  return (
    <Card title={w("title")} bodyClass="">
      <View class="gap-3 p-4">
        <Text variant="caption" tone="muted">
          {w("hint")}
        </Text>
        <View class="flex-row items-center gap-2">
          <Input
            value={text()}
            onChange={(v) => {
              text.set(v);
              found.set(null);
              error.set("");
            }}
            onSubmit={() => void look()}
            placeholder={w("placeholder")}
            invalid={!!error()}
            class="min-w-0 flex-1"
            testID="party-source"
          />
          <Button label={w("look")} icon="search" busy={looking()} disabled={!text().trim()} onPress={() => void look()} testID="party-look" />
        </View>
        <If when={error()}>
          <View class="flex-row items-start gap-2" role="alert">
            <Icon name="triangle-alert" size="sm" tone="warning" />
            <Text variant="caption" class="min-w-0 flex-1">
              {error()}
            </Text>
          </View>
        </If>
        <If when={found()}>
          {(f) => (
            <View class="gap-2 border-t border-border pt-3">
              <Each of={f().offer.kinds} key={(k) => k.id}>
                {(k) => {
                  const empty = () => !k().text.trim();
                  return (
                    <View class="flex-row items-start gap-3 py-1" classList={{ "opacity-50": empty() }}>
                      <Checkbox
                        hideLabel
                        checked={chosen().includes(k().id)}
                        disabled={empty()}
                        onChange={(on) => chosen.set(on ? [...chosen(), k().id] : chosen().filter((x) => x !== k().id))}
                        label={w(k().id)}
                      />
                      <View class="w-44 flex-row items-center gap-2">
                        <Text class="shrink">{w(k().id)}</Text>
                        <If when={k().entries.length}>{(n) => <Badge label={String(n())} tone="neutral" />}</If>
                      </View>
                      <View class="min-w-0 flex-1">
                        <If when={!empty()} else={<Text variant="caption" tone="muted">{w("nothing")}</Text>}>
                          <Entries kind={k()} />
                        </If>
                      </View>
                    </View>
                  );
                }}
              </Each>
              <View class="flex-row items-center justify-end gap-3">
                <If when={props.has}>
                  <Switch checked={append()} onChange={(on) => append.set(on)} label={append() ? w("append") : w("replace")} name={w("append")} />
                </If>
                <Button label={w("takeN", { 0: chosen().length })} variant="primary" busy={props.busy} disabled={!chosen().length} onPress={() => void take()} testID="party-take" />
              </View>
            </View>
          )}
        </If>
      </View>
    </Card>
  );
}
