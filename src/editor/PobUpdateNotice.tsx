// Path of Building's update, said across the top of the editor once it is downloaded: until it goes in, items, gems and
// passives new in the game are missing from builds. It goes in by itself at POBT's next start
// (ext/pobt-native/src/install.rs `apply_waiting`), or now by its button.
import { signal, View } from "nsh";
import { Button, confirm, Icon, Text } from "../ui";
import { t } from "./i18n";
import { applyPobUpdate, build, openBuilds, pobUpdate } from "./session";

/** The version whose notice was put away, for this run. */
const later = signal<string | null>(null);

/** Applies the update downloaded; the open builds stay, but for one of POB's runtime ("basic"), which starts POBT again:
 * then asks first when a build has changes not saved. False when the user would not. */
export async function updatePob(): Promise<boolean> {
  const unsaved = openBuilds()
    .list.map((b) => b.summary)
    .concat(build.sidebar()?.summary ?? [])
    .filter((s) => s.unsaved)
    .map((s) => s.name);
  if (pobUpdate.state()?.available === "basic" && unsaved.length) {
    const go = await confirm({ title: t("pobUpdateUnsaved"), description: `${[...new Set(unsaved)].join("\n")}\n${t("closeUnsavedBody")}`, action: t("pobUpdateNow"), destructive: true });
    if (!go) return false;
  }
  await applyPobUpdate();
  return true;
}

export function PobUpdateNotice() {
  const ready = () => {
    const u = pobUpdate.state();
    return u?.available && later() !== (u.next ?? "") ? u : null;
  };
  return (
    <If when={ready()}>
      {(u) => (
        <View class="flex-row items-center gap-3 border-b border-primary/60 bg-primary/15 px-3 py-2">
          <Icon name="download" size="md" tone="primary" />
          <View class="min-w-0 flex-1">
            <Text tone="primary">{t("pobUpdateReady").replace("{from}", u().version).replace("{to}", u().next || "?")}</Text>
            <Text variant="caption" tone="muted">
              {t("pobUpdateWhy")}
            </Text>
          </View>
          <Button label={t("pobUpdateLater")} size="sm" variant="ghost" onPress={() => later.set(u().next ?? "")} />
          <Button label={t("pobUpdateNow")} size="sm" busy={pobUpdate.applying()} tooltip={t("pobUpdateHint")} onPress={() => void updatePob()} />
        </View>
      )}
    </If>
  );
}
