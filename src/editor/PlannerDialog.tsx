// PoE2's in-game build planner, from the editor's header (its tools' group): a dialog with
// the sync of the build open (planner.ts), the file it goes to and its folder (opened in Explorer), and a write now.
import { resource, signal, View } from "nsh";
import { Pob } from "pobt/native";
import { Button, Icon, Modal, Switch, Text } from "../ui";
import { type PlannerInfo, plannerLast, plannerSync, ps, writePlanner } from "./planner";
import { build, pob } from "./session";

/** The dialog (the header opens it). */
export function PlannerDialog(props: { onClose: () => void }) {
  const writing = signal(false);
  // where the build goes: asked of POB as the dialog opens, again for another build
  const target = resource(
    () => build.open() && `${build.sidebar()?.summary.name ?? ""}|${build.revision()}`,
    () => pob<PlannerInfo>("overview.planner", {}),
  );
  const status = () => {
    const l = plannerLast();
    if (!l) return "";
    if ("error" in l) return ps("failed", l.error);
    const at = new Date(l.at);
    const time = [at.getHours(), at.getMinutes(), at.getSeconds()].map((n) => String(n).padStart(2, "0")).join(":");
    return ps("written", `${l.path.split(/[\\/]/).pop() ?? l.path} · ${time}`);
  };
  const failed = () => {
    const l = plannerLast();
    return !!l && "error" in l;
  };
  return (
    <Modal
          open
          onOpenChange={(o) => !o && props.onClose()}
          title={ps("title")}
          description={ps("syncHint")}
          class="w-[560px]"
          footer={
            <View class="flex-row justify-end gap-2">
              <Button
                label={ps("writeNow")}
                icon="download"
                busy={writing()}
                onPress={async () => {
                  writing.set(true);
                  await writePlanner();
                  writing.set(false);
                }}
              />
              <Button label={ps("close")} variant="primary" onPress={props.onClose} />
            </View>
          }
        >
          <View class="gap-3">
            <Switch checked={plannerSync()} onChange={(on) => plannerSync.set(on)} label={ps("sync")} />
            <View class="gap-1">
              <Text variant="label" tone="muted">
                {ps("file")}
              </Text>
              <View class="flex-row items-center gap-2 rounded-sm border border-border bg-muted/40 px-2 py-1.5">
                <Icon name="file-text" size="sm" tone="muted" />
                <View selectable class="flex-1">
                  <Text variant="mono" class="truncate text-xs">
                    {target()?.path ?? "…"}
                  </Text>
                </View>
                {/* the game's BuildPlanner folder, in Explorer */}
                <Button
                  label={ps("openFolder")}
                  icon="folder-open"
                  size="sm"
                  disabled={!target()?.folder}
                  onPress={() => Pob.openDir(target()!.folder!)}
                />
              </View>
            </View>
            <If when={status()}>
              <Text variant="caption" tone={failed() ? "negative" : "positive"}>
                {status()}
              </Text>
            </If>
          </View>
        </Modal>
  );
}
