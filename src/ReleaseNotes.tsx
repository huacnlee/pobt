// The release notes, from the app menu: release-notes.md (release-notes.zh-CN.md in Chinese), shipped with the app
// and shown in a large dialog, its versions listed at the left, newest first. The files are what the repository keeps: "## <version> — <date>"
// sections of "### <area>" headings and "- " items (an item's lines after its first indented by two spaces).
import { Scroll, signal, Text, View } from "nsh";
import { language } from "./editor/i18n";
import { Button, Empty, Modal, Row } from "./ui";
import notesEn from "../release-notes.md?url";
import notesZh from "../release-notes.zh-CN.md?url";

type Area = { title: string; items: string[] };
type Release = { title: string; areas: Area[] };

const STRINGS: Record<string, { title: string; failed: string; close: string }> = {
  en: { title: "Release notes", failed: "The release notes could not be read", close: "Close" },
  "zh-rCN": { title: "更新说明", failed: "无法读取更新说明", close: "关闭" },
  "zh-rTW": { title: "更新說明", failed: "無法讀取更新說明", close: "關閉" },
  "ko-KR": { title: "업데이트 내역", failed: "업데이트 내역을 읽을 수 없습니다", close: "닫기" },
};
const strings = () => STRINGS[language() ?? "en"] ?? STRINGS.en!;

/** The file in the language in use: Chinese reads the Chinese notes, every other language the English. */
const fileOf = () => (language()?.startsWith("zh") ? notesZh : notesEn);

/** A notes file's versions: its sections, the text before the first left out (what the file is for). */
export function parseNotes(text: string): Release[] {
  const releases: Release[] = [];
  let item: string[] | null = null;
  const flush = () => {
    const area = releases.at(-1)?.areas.at(-1);
    if (item && area) area.items.push(item.join(" "));
    item = null;
  };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trimEnd();
    if (line.startsWith("## ")) {
      flush();
      releases.push({ title: line.slice(3).trim(), areas: [] });
    } else if (!releases.length) {
      continue;
    } else if (line.startsWith("### ")) {
      flush();
      releases.at(-1)!.areas.push({ title: line.slice(4).trim(), items: [] });
    } else if (line.startsWith("- ")) {
      flush();
      if (!releases.at(-1)!.areas.length) releases.at(-1)!.areas.push({ title: "", items: [] });
      item = [line.slice(2).trim()];
    } else if (line.trim() && item) {
      item.push(line.trim());
    } else if (!line.trim()) {
      flush();
    }
  }
  flush();
  return releases.filter((r) => r.areas.some((a) => a.items.length));
}

const shown = signal(false);
const notes = signal<Release[] | null>(null);
const failed = signal(false);
/** The version shown, by its title: the newest until another is chosen. */
const chosen = signal<string | null>(null);

/** Opens the release notes, read again in the language in use, on the newest version. */
export function openReleaseNotes() {
  shown.set(true);
  failed.set(false);
  notes.set(null);
  chosen.set(null);
  fetch(fileOf())
    .then((r) => r.text())
    .then((text) => notes.set(parseNotes(text)))
    .catch(() => failed.set(true));
}

export function ReleaseNotesHost() {
  const release = () => {
    const all = notes() ?? [];
    return all.find((r) => r.title === chosen()) ?? all[0] ?? null;
  };
  return (
    <Modal
      open={shown()}
      onOpenChange={(on) => (on ? openReleaseNotes() : shown.set(false))}
      class="w-[960px]"
      title={strings().title}
      footer={<Button variant="primary" label={strings().close} onPress={() => shown.set(false)} />}
    >
      <If when={!failed()} else={<Empty icon="triangle-alert" title={strings().failed} />}>
        <View class="h-[600px] min-h-0 shrink flex-row border-t border-border">
          {/* the versions */}
          <Scroll class="w-48 border-r border-border" contentClass="gap-0.5 py-2 pr-2" scrollbar>
            <Each of={notes() ?? []} key={(r) => r.title}>
              {(r) => (
                <Row selected={release()?.title === r().title} choose onPress={() => chosen.set(r().title)} label={r().title} testID="release-version">
                  <Text class={`truncate py-0.5 text-sm ${release()?.title === r().title ? "text-foreground" : "text-muted-foreground"}`}>{r().title}</Text>
                </Row>
              )}
            </Each>
          </Scroll>
          {/* the version chosen; its scrollbar at the dialog's edge */}
          <Scroll class="flex-1" style={{ marginRight: -16 }} contentClass="gap-4 py-3 pl-5 pr-5" scrollbar>
            <If when={release()}>
              {(r) => (
                <View class="gap-4" testID="release">
                  <Text role="header" class="font-display text-lg tracking-wide text-primary">
                    {r().title}
                  </Text>
                  <Each of={r().areas}>
                    {(a) => (
                      <View class="gap-1.5">
                        <If when={a().title}>
                          <Text role="header" class="text-sm font-semibold text-foreground">
                            {a().title}
                          </Text>
                        </If>
                        <Each of={a().items}>
                          {(item) => (
                            <View selectable class="flex-row gap-2 pl-1">
                              <Text class="text-sm text-muted-foreground">•</Text>
                              <Text class="flex-1 text-sm leading-relaxed text-muted-foreground">{item()}</Text>
                            </View>
                          )}
                        </Each>
                      </View>
                    )}
                  </Each>
                </View>
              )}
            </If>
          </Scroll>
        </View>
      </If>
    </Modal>
  );
}
