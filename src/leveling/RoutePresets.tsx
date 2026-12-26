// The route presets, chosen in the page's header: the one used (its routes and its notes on areas), others added,
// named, taken away, copied as text to share, and read from a text pasted.
import { Clipboard, signal, Text, View } from "nsh";
import { t } from "nsh/i18n";
import { Button, confirm, Field, Input, Modal, Select, TextArea, toast } from "../ui";
import type { Campaign } from "./core/campaign";
import { NAME_MAX, type Preset, readPreset, writePreset } from "./core/presets";
import { addPreset, blankPreset, changePreset, presets, presetUsed, removePreset, usePreset } from "./presets";

/** A preset's name; one not named, by its place. */
const nameOf = (p: Preset, i: number) => p.name || t("leveling.preset.unnamed", { n: i + 1 });

export function RoutePresets(props: { campaign: Campaign }) {
  const open = signal(false);
  const text = signal("");
  const error = signal<string | undefined>(undefined);
  const game = () => props.campaign.game;
  const used = () => presetUsed(game());
  const copy = async () => {
    const p = presets()[game()];
    await Clipboard.writeText(writePreset(game(), { ...used(), name: nameOf(used(), p.used) }));
    toast(t("leveling.preset.copied"));
  };
  const read = () => {
    const p = readPreset(text(), props.campaign);
    if (typeof p === "string") {
      error.set(p === "game" ? t("leveling.preset.otherGame") : t("leveling.preset.notOne"));
      return;
    }
    addPreset(game(), p);
    text.set("");
    error.set(undefined);
    toast(t("leveling.preset.read", { n: Object.keys(p.notes).length }));
  };
  const remove = async () => {
    const p = presets()[game()];
    if (await confirm({ title: t("leveling.preset.removeAsk", { name: nameOf(used(), p.used) }), description: t("leveling.preset.removeHint"), action: t("leveling.preset.remove"), destructive: true })) removePreset(game());
  };
  return (
    <>
      <Button label={t("leveling.preset.title")} icon="share-2" size="sm" onPress={() => open.set(true)} />
      <Modal open={open()} onOpenChange={(o) => open.set(o)} title={t("leveling.preset.title")} description={t("leveling.preset.hint")}>
        <View class="gap-3" testID="leveling-presets">
          <Field label={t("leveling.preset.used")}>
            <View class="flex-row items-center gap-2">
              <View class="flex-1">
                <Select label={t("leveling.preset.used")} options={presets()[game()].list.map((p, i) => ({ value: String(i), title: nameOf(p, i) }))} value={String(presets()[game()].used)} onChange={(v) => usePreset(game(), Number(v))} />
              </View>
              <Button label={t("leveling.preset.add")} icon="plus" onPress={() => addPreset(game(), blankPreset())} />
            </View>
          </Field>
          <Field label={t("leveling.preset.name")} hint={t("leveling.preset.holds", { n: Object.keys(used().notes).length })}>
            <Input value={used().name} onChange={(v) => changePreset(game(), { name: v })} maxLength={NAME_MAX} placeholder={nameOf(used(), presets()[game()].used)} accessibilityLabel={t("leveling.preset.name")} />
          </Field>
          <View class="flex-row gap-2">
            <Button label={t("leveling.preset.copy")} icon="copy" onPress={() => void copy()} />
            <Button label={t("leveling.preset.remove")} icon="trash" variant="ghost" onPress={() => void remove()} />
          </View>
          <Field label={t("leveling.preset.paste")} error={error()}>
            <TextArea
              value={text()}
              onChange={(v) => {
                text.set(v);
                error.set(undefined);
              }}
              accessibilityLabel={t("leveling.preset.paste")}
              class="h-24"
            />
          </Field>
          <View class="flex-row">
            <Button label={t("leveling.preset.import")} icon="download" disabled={!text().trim()} onPress={read} />
          </View>
        </View>
      </Modal>
    </>
  );
}
