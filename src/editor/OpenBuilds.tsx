// The builds open in the editor, under the build's name in its header: the one shown, the others to switch to (each as
// it was left, unsaved changes and all: session.ts `switchTo`), closed one by one; and every build of the builds
// folder, recent or by folder and searched, in the same list the Compare picker shows (BuildPickerPanel): one picked
// is switched to when it is open, else opened beside them.
import { keymap, signal, View } from "nsh";
import { confirm, IconButton, Popover, Row, Separator, Text, TooltipBubble } from "../ui";
import { Button } from "nsh/base";
import { Icon } from "../ui/icon";
import { WASH } from "../ui/motion";
import { Diamond } from "../ui/ornament";
import { choosingBuild, KEYS } from "./Shortcuts";
import { t, tr } from "./i18n";
import { build, closeOpen, openBuilds, openFile, type OpenBuild, switchTo } from "./session";
import { BuildPickerPanel } from "./BuildPicker";
import type { BuildEntry } from "./session";

const who = (b: OpenBuild) => {
  const s = b.summary;
  const cls = s.ascendClassName && s.ascendClassName !== "None" ? s.ascendClassName : s.className;
  return `${tr(cls)} · ${t("level")} ${s.level}`;
};


/** The build's name as its header shows it, opening the open builds. `onOpenAnother`: to the builds, to open one. */
export function OpenBuilds(props: { name: string; onOpenAnother: () => void }) {
  const open = choosingBuild;
  const query = signal("");
  // the build shown: in the list, not picked again
  const current = () => openBuilds().list.find((b) => b.id === openBuilds().active)?.summary.path;
  const go = (id: number) => {
    open.set(false);
    void switchTo(id).catch((e) => build.error.set(String((e as Error).message ?? e)));
  };
  // a build of the folder: the open one switched to, another opened beside them
  const pick = (e: BuildEntry) => {
    query.set("");
    const already = openBuilds().list.find((b) => b.summary.path === e.path);
    if (already) return go(already.id);
    open.set(false);
    void openFile(e).catch((err) => build.error.set(`${t("openFailed")}: ${String((err as Error).message ?? err)}`));
  };
  const shut = async (b: OpenBuild) => {
    if (b.summary.unsaved && !(await confirm({ title: t("closeUnsaved"), description: `${b.summary.name}\n${t("closeUnsavedBody")}`, action: t("discard"), destructive: true }))) return;
    if (openBuilds().list.length <= 1) open.set(false);
    await closeOpen(b.id).catch((e) => build.error.set(String((e as Error).message ?? e)));
  };
  return (
    <Popover
      open={open()}
      onOpenChange={open.set}
      class="w-[460px] gap-2 p-2"
      trigger={
        <Button
          accessibilityLabel={t("openBuilds")}
          testID="open-builds"
          tooltip={open() ? undefined : <TooltipBubble text={`${t("openBuilds")} (${keymap.label(KEYS.open)})`} />}
          class={`h-8 min-w-0 shrink flex-row items-center gap-2 px-2 hover:bg-accent focus-visible:bg-accent active:bg-accent/80 ${WASH}`}
        >
          <Diamond size={8} jewel />
          <Text variant="heading" class="truncate">
            {props.name}
          </Text>
          {/* how many builds are open: the others are a press away */}
          <If when={openBuilds().list.length > 1}>
            <View class="min-w-5 items-center rounded-[3px] border border-trim px-1">
              <Text variant="caption" tone="primary">
                {String(openBuilds().list.length)}
              </Text>
            </View>
          </If>
          <Icon name="chevron-down" size="sm" tone="muted" />
        </Button>
      }
    >
      <BuildPickerPanel
        query={query()}
        onQuery={query.set}
        onPick={pick}
        exclude={current() ? [current()!] : []}
        top={() => (
          // the builds open, then the builds list's page: what the search below does not do
          <View class="gap-0.5">
            <Text variant="caption" tone="muted" class="px-2.5 pt-1 pb-0.5">
              {t("openBuilds")}
            </Text>
            <Each of={openBuilds().list}>
              {(b) => (
                <View class="flex-row items-center gap-1">
                  <Row class="min-w-0 flex-1" selected={b().id === openBuilds().active} label={b().summary.name} onPress={() => go(b().id)}>
                    <View class="min-w-0 flex-1">
                      <View class="flex-row items-center gap-1.5">
                        <Text class="truncate" tone={b().id === openBuilds().active ? "primary" : undefined}>
                          {b().summary.name}
                        </Text>
                        <If when={b().summary.unsaved}>
                          <View accessibilityLabel={t("unsavedMark")}>
                            <Diamond size={6} jewel />
                          </View>
                        </If>
                      </View>
                      <Text variant="caption" tone="muted" class="truncate">
                        {who(b())}
                      </Text>
                    </View>
                  </Row>
                  <IconButton icon="x" size="sm" label={`${t("closeBuild")} ${b().summary.name}`} onPress={() => void shut(b())} />
                </View>
              )}
            </Each>
            <Row
              label={t("openAnother")}
              onPress={() => {
                open.set(false);
                props.onOpenAnother();
              }}
            >
              <Icon name="folder-open" size="sm" tone="muted" />
              <Text>{t("openAnother")}</Text>
            </Row>
            <Separator class="my-1" />
          </View>
        )}
      />
    </Popover>
  );
}
