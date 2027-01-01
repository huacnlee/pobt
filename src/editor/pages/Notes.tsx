// The Notes page of POBT's build editor: the notes of Path of Building's notes tab (service/notes.lua), in POB's
// colours (`^7`, `^xRRGGBB`: all the formatting its notes have), and the same text to edit beside how it will look,
// written back to POB's notes as typing stops. The bar over it colours what is selected, or what is typed next.
import { cleanup, type InputRef, resource, Scroll, signal, View } from "nsh";
import { Button as BaseButton, Input as BaseInput } from "nsh/base";
import { Button, Empty, FIELD, Segmented, Text, TooltipBubble } from "../../ui";
import { PRESS } from "../../ui/motion";
import { ColoredText } from "../ColoredText";
import { page } from "../BuildEditor";
import { t, tr } from "../i18n";
import { beforeLeaving } from "../saving";
import { build, pob, reload } from "../session";
import { wordsOf } from "../words";

type Mode = "view" | "edit";

const w = wordsOf({
  en: {
    view: "View", edit: "Edit", mode: "Notes", placeholder: "Notes for this build. Select words and press a colour to colour them.", preview: "Preview",
    plain: "Plain", heading: "Heading", bullet: "Point", divider: "Divider", colour: "Colour: {0}", white: "White", grey: "Grey", unique: "Unique", rare: "Rare", magic: "Magic", currency: "Currency",
  },
  "zh-rCN": {
    view: "查看", edit: "编辑", mode: "备注", placeholder: "这个构筑的备注。选中文字再点颜色即可上色。", preview: "预览",
    plain: "默认颜色", heading: "标题", bullet: "要点", divider: "分隔线", colour: "颜色：{0}", white: "白色", grey: "灰色", unique: "传奇", rare: "稀有", magic: "魔法", currency: "通货",
  },
  "zh-rTW": {
    view: "檢視", edit: "編輯", mode: "備註", placeholder: "這個配置的備註。選取文字再點顏色即可上色。", preview: "預覽",
    plain: "預設顏色", heading: "標題", bullet: "要點", divider: "分隔線", colour: "顏色：{0}", white: "白色", grey: "灰色", unique: "傳奇", rare: "稀有", magic: "魔法", currency: "通貨",
  },
  "ko-KR": {
    view: "보기", edit: "편집", mode: "메모", placeholder: "이 빌드의 메모. 글자를 선택하고 색을 누르면 색이 바뀝니다.", preview: "미리보기",
    plain: "기본 색", heading: "제목", bullet: "항목", divider: "구분선", colour: "색: {0}", white: "흰색", grey: "회색", unique: "고유", rare: "희귀", magic: "마법", currency: "화폐",
  },
});

/** The colours offered: Path of Building's own for what a build's notes speak of. */
const COLOURS: { code: string; hex: string; name: () => string }[] = [
  { code: "^8", hex: "#B2B2B2", name: () => w("grey") },
  { code: "^x8888FF", hex: "#8888FF", name: () => w("magic") },
  { code: "^xFFFF77", hex: "#FFFF77", name: () => w("rare") },
  { code: "^xAF6025", hex: "#AF6025", name: () => w("unique") },
  { code: "^xAA9E82", hex: "#AA9E82", name: () => w("currency") },
  { code: "^x1AA29B", hex: "#1AA29B", name: () => tr("Gem") },
  { code: "^xB97123", hex: "#B97123", name: () => tr("Fire") },
  { code: "^x3F6DB3", hex: "#3F6DB3", name: () => tr("Cold") },
  { code: "^xADAA47", hex: "#ADAA47", name: () => tr("Lightning") },
  { code: "^xD02090", hex: "#D02090", name: () => tr("Chaos") },
  { code: "^xE05030", hex: "#E05030", name: () => tr("Strength") },
  { code: "^x70FF70", hex: "#70FF70", name: () => tr("Dexterity") },
  { code: "^x7070FF", hex: "#7070FF", name: () => tr("Intelligence") },
];
const HEADING = "^xDCC792";
/** POB's own colour, given back after what is coloured. */
const PLAIN = "^7";

export function NotesPage() {
  const mode = signal<Mode>("view");
  // what is typed here and not yet read back from POB; the notes shown are it, else POB's (another build opened, a
  // write read back)
  const typed = signal<string | null>(null);
  const draft = () => typed() ?? notes() ?? "";
  const failure = signal("");
  let timer: ReturnType<typeof setTimeout> | undefined;

  const notes = resource(
    // read while the page shows: POB recalculates on every change elsewhere too
    () => page() === "notes" && build.open() && build.revision() + 1,
    async () => (await pob<{ text: string }>("notes.read")).text,
  );

  const save = async () => {
    if (timer) clearTimeout(timer);
    timer = undefined;
    const text = draft();
    if (text === (notes() ?? "")) {
      typed.set(null);
      return;
    }
    try {
      failure.set("");
      await pob("notes.write", { text });
      notes.mutate(text);
      // written, and nothing typed since: POB's notes are the ones shown again
      if (!timer && typed() === text) typed.set(null);
      // the sidebar's summary says the build is now unsaved
      await reload();
    } catch (e) {
      failure.set(String((e as Error).message ?? e));
    }
  };
  const schedule = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void save(), 600);
  };

  // another build shown, a save, POBT quitting: what was typed goes to this build first
  const unregister = beforeLeaving(() => (timer ? save() : undefined));
  cleanup(() => {
    unregister();
    if (timer) void save();
  });

  let field: InputRef | undefined;
  let selection = { start: 0, end: 0 };
  /** Puts `before` and `after` around what is selected, as typed (undone as typing is). */
  const around = (before: string, after: string) => {
    const chosen = draft().slice(selection.start, selection.end);
    // colours already in it would end the new one early
    field?.insertText(before + chosen.replace(/\^(x[0-9A-Fa-f]{6}|[0-9])/g, "") + (chosen ? after : ""));
    field?.focus();
  };
  /** Puts `text` at the start of the selection's line. */
  const line = (text: string, end = "") => {
    const at = draft().lastIndexOf("\n", selection.start - 1) + 1;
    const alone = at === selection.start;
    field?.insertText(`${alone ? "" : "\n"}${text}${draft().slice(selection.start, selection.end)}${end}`);
    field?.focus();
  };

  return (
    <If when={build.open()} else={<Empty class="flex-1" title={t("noBuild")} />}>
      <View class="flex-1">
        <View class="min-h-12 flex-row flex-wrap items-center gap-3 border-b border-border px-4 py-2">
          <Segmented<Mode>
            items={[
              { value: "view", label: w("view") },
              { value: "edit", label: w("edit") },
            ]}
            value={mode()}
            onChange={(m) => {
              if (m === "view" && timer) void save();
              mode.set(m as Mode);
            }}
            label={w("mode")}
          />
          <If when={mode() === "edit"}>
            <View class="flex-row flex-wrap items-center gap-1">
              <Button label={w("heading")} size="sm" variant="ghost" onPress={() => around(HEADING, PLAIN)} />
              <Button label={w("bullet")} size="sm" variant="ghost" onPress={() => line("• ")} />
              <Button label={w("divider")} size="sm" variant="ghost" onPress={() => line("^8————————————————^7", "\n")} />
              <View class="mx-1 h-4 w-px bg-border" />
              <Button label={w("plain")} size="sm" variant="ghost" onPress={() => around(PLAIN, "")} />
              <Each of={COLOURS} key={(c) => c.code}>
                {(c) => (
                  <BaseButton
                    accessibilityLabel={w("colour", { 0: c().name() })}
                    tooltip={<TooltipBubble text={c().name()} />}
                    onPress={() => around(c().code, PLAIN)}
                    class={`size-6 items-center justify-center rounded-sm hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring ${PRESS}`}
                  >
                    <View class="size-3 rotate-45 border border-trim" style={{ backgroundColor: c().hex }} />
                  </BaseButton>
                )}
              </Each>
            </View>
          </If>
          <View class="flex-1" />
          <If when={failure()}>
            <ColoredText raw text={failure()} class="text-destructive" />
          </If>
        </View>
        <If
          when={mode() === "edit"}
          else={
            <If
              when={draft().trim()}
              else={
                <Empty class="flex-1" title={t("noNotes")} action={<Button label={w("edit")} onPress={() => mode.set("edit")} />} />
              }
            >
              <Scroll class="flex-1" contentClass="p-4">
                <Lines text={draft()} />
              </Scroll>
            </If>
          }
        >
          <View class="flex-1 flex-row gap-4 p-4">
            <BaseInput
              ref={(r) => (field = r)}
              multiline
              value={draft()}
              onChange={({ value }) => {
                typed.set(value);
                schedule();
              }}
              onSelectionChange={(e) => (selection = { start: Math.min(e.start, e.end), end: Math.max(e.start, e.end) })}
              placeholder={w("placeholder")}
              accessibilityLabel={w("mode")}
              autoFocus
              autoCapitalize="none"
              autoCorrect={false}
              class={`min-w-0 flex-1 px-3 py-2 font-mono text-sm text-foreground placeholder:text-muted-foreground ${FIELD} focus:border-ring`}
            />
            <View class="min-w-0 flex-1 border-l border-trim/40 pl-4">
              <Text variant="caption" tone="muted" class="pb-1">
                {w("preview")}
              </Text>
              <Scroll class="flex-1" scrollbar>
                <Lines text={draft()} />
              </Scroll>
            </View>
          </View>
        </If>
      </View>
    </If>
  );
}

/** The notes as POB draws them; a colour goes on over the lines after it, until another. */
function Lines(props: { text: string }) {
  const lines = () => {
    let colour = "";
    return props.text.split(/\r?\n/).map((line, i) => {
      const text = colour + line;
      colour = [...line.matchAll(/\^(?:x[0-9A-Fa-f]{6}|[0-9])/g)].at(-1)?.[0] ?? colour;
      return { i, text: line ? text : " " };
    });
  };
  return <Each of={lines()} key={(l) => l.i}>{(l) => <ColoredText raw text={l().text} class="select-text" />}</Each>;
}
