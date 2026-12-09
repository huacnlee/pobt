// The mod patch's page, opened from the price patch's: the game's mods (equipment's, Eldritch altars', maps'), each
// in the colour and with the mark the player chose, as the game will show them (on a tooltip's dark, magic mods'
// blue when they have no colour), and whether equipment's mods say their prefix or suffix and tier. Search finds a mod
// by its text, its English or its stats. The styles are the game's (Path of Exile, Path of Exile 2), kept as they are
// changed; Defaults puts the starting ones back. A mod equipment shares with maps or altars (one description of the
// game's for both) cannot be styled: it is listed with the maps' or altars', saying so. They are written when the price patch is applied with the mod patch
// ticked.
import { List, resource, signal, Text, View } from "nsh";
import { t } from "nsh/i18n";
import { Badge, Button, confirm, Empty, ErrorState, Input, Popover, Segmented, SkeletonList, Switch } from "../ui";
import { Page } from "../market/ui/Page";
import { type Game, MARKS, MOD_GROUPS, type ModConfig, type ModGroup, modId, type ModStyle, type ModUnit, PALETTE, searchUnits, tagOf, withStyle } from "./core";
import { listMods, loadModConfig, modConfigs, resetModConfig, saveModConfig } from "./store";

/** The colour of a magic mod in the game's tooltips, a mod's when the patch gives it none. */
const MAGIC = "#8888ff";
/** A tooltip's background. */
const TOOLTIP = "#0b0b0b";

/** A mod as the game will show it: its mark, its tag (with a sample tier, the best, when the patch tells its tiers),
 * its text, in its colour. */
function Preview(props: { unit: ModUnit; style?: ModStyle; config: ModConfig; game: Game }) {
  const tag = () => {
    const u = props.unit;
    if (!u.affix) return "";
    return u.tiers ? tagOf(u.affix, props.game === "poe2" ? u.tiers : 1, props.config) : tagOf(u.affix, 0, { ...props.config, tier: false });
  };
  return (
    <View class="self-start rounded-sm px-2 py-1" style={{ backgroundColor: TOOLTIP }}>
      <Text class="text-sm" style={{ color: props.style?.color ?? MAGIC }}>
        {`${props.style?.mark ? `${props.style.mark} ` : ""}${tag()}${props.unit.text}`}
      </Text>
    </View>
  );
}

/** The colours and marks to choose from for a mod, and clearing its style. */
function StyleChoice(props: { style?: ModStyle; onChange: (s: ModStyle | null) => void }) {
  return (
    <View class="gap-3">
      <Text class="text-xs font-medium text-muted-foreground">{t("patch.mods.color")}</Text>
      <View class="flex-row flex-wrap gap-2">
        <Each of={PALETTE}>
          {(p) => (
            <View
              role="button"
              accessibilityLabel={p().color}
              onPress={() => props.onChange({ ...props.style, color: p().color })}
              class={`h-7 w-7 rounded-sm border-2 ${props.style?.color === p().color ? "border-ring" : "border-border"}`}
              style={{ backgroundColor: p().color }}
              testID={`mod-color-${p().color.slice(1)}`}
            />
          )}
        </Each>
      </View>
      <Text class="text-xs font-medium text-muted-foreground">{t("patch.mods.mark")}</Text>
      <View class="flex-row flex-wrap gap-1.5">
        <Button label={t("patch.mods.noMark")} size="sm" selected={!props.style?.mark} onPress={() => props.onChange({ ...props.style, mark: undefined })} />
        <Each of={MARKS}>
          {(m) => <Button label={m()} size="sm" selected={props.style?.mark === m()} onPress={() => props.onChange({ ...props.style, mark: m() })} testID={`mod-mark-${m()}`} />}
        </Each>
      </View>
      <Button label={t("patch.mods.clear")} icon="x" size="sm" variant="ghost" onPress={() => props.onChange(null)} testID="mod-clear" />
    </View>
  );
}

/** A mod of the list: its look, its English, its affix and tiers, and the button choosing its style. */
function ModRow(props: { unit: ModUnit; config: ModConfig; game: Game; onStyle: (s: ModStyle | null) => void }) {
  const style = () => props.config.mods[modId(props.unit.group, props.unit.key)];
  return (
    <View class="flex-row items-center gap-3 border-b border-border py-2" testID={`mod-${props.unit.key}`}>
      <If when={!props.unit.shared} else={<View class="h-8 w-8 items-center justify-center rounded-sm border border-dashed border-border" testID={`mod-shared-${props.unit.key}`} />}>
      <Popover
        trigger={
          <View
            role="button"
            accessibilityLabel={t("patch.mods.style")}
            class="h-8 w-8 items-center justify-center rounded-sm border border-border"
            style={{ backgroundColor: style()?.color ?? "transparent" }}
            testID={`mod-style-${props.unit.key}`}
          >
            <Text class="text-sm" style={{ color: style()?.color ? TOOLTIP : undefined }}>
              {style()?.mark ?? (style()?.color ? "" : "+")}
            </Text>
          </View>
        }
        class="w-80 p-3"
      >
        <StyleChoice style={style()} onChange={props.onStyle} />
      </Popover>
      </If>
      <View class="flex-1 gap-1">
        <Preview unit={props.unit} style={style()} config={props.config} game={props.game} />
        <Text class="text-xs text-muted-foreground">{props.unit.en === props.unit.text ? props.unit.key : `${props.unit.en} · ${props.unit.key}`}</Text>
        <If when={props.unit.shared}>
          <Text class="text-xs text-muted-foreground">{t("patch.mods.shared")}</Text>
        </If>
      </View>
      <If when={props.unit.affix}>
        {(a) => {
          const affix = () => (a() === "P" ? t("patch.mods.prefix") : t("patch.mods.suffix"));
          return <Badge label={props.unit.tiers ? t("patch.mods.tiers", { affix: affix(), n: props.unit.tiers }) : affix()} />;
        }}
      </If>
    </View>
  );
}

export function ModsPage(props: { root: string; game: Game; language: string; title: string; onBack: () => void }) {
  void loadModConfig(props.game);
  const units = resource(
    () => [props.root, props.language] as const,
    ([root, language]) => listMods(root, language),
  );
  const group = signal<ModGroup>("equip");
  const query = signal("");
  const config = (): ModConfig | undefined => modConfigs()[props.game];
  const change = (c: ModConfig) => saveModConfig(props.game, c);
  const shown = () => {
    const c = config();
    return c && units() ? searchUnits(units()!, group(), query(), c) : [];
  };
  const count = (g: ModGroup) => (units() ?? []).filter((u) => u.group === g).length;
  const reset = async () => {
    if (await confirm({ title: t("patch.mods.resetTitle"), description: t("patch.mods.resetAsk"), action: t("patch.mods.reset") })) resetModConfig(props.game);
  };
  return (
    <Page
      title={t("patch.mods.title")}
      subtitle={props.title}
      onBack={props.onBack}
      scroll={false}
      testID="page-mods"
      actions={<Button label={t("patch.mods.reset")} icon="rotate-ccw" size="sm" onPress={reset} testID="mods-reset" />}
    >
      <If when={config()}>
        {(c) => (
          <View class="flex-1 gap-3 p-4">
            <Text class="text-sm text-muted-foreground">{t("patch.mods.intro")}</Text>
            <View class="flex-row flex-wrap items-center gap-4">
              <Segmented
                label={t("patch.mods.groups")}
                items={MOD_GROUPS.map((g) => ({ value: g, label: `${t(`patch.mods.group.${g}`)} ${units() ? count(g) : ""}`.trim(), testID: `mods-group-${g}` }))}
                value={group()}
                onChange={(g) => group.set(g)}
              />
              <Input value={query()} onChange={(v) => query.set(v)} placeholder={t("patch.mods.search")} icon="search" class="w-72" testID="mods-search" />
              <View class="flex-1" />
              <Switch label={t("patch.mods.affix")} checked={c().affix} onChange={(v) => change({ ...c(), affix: v })} />
              <Switch label={t("patch.mods.tier")} checked={c().tier} onChange={(v) => change({ ...c(), tier: v })} />
            </View>
            <If when={group() === "equip"}>
              <Text class="text-xs text-muted-foreground">{props.game === "poe2" ? t("patch.mods.tierHint2") : t("patch.mods.tierHint1")}</Text>
            </If>
            <If when={!units.error()} else={<ErrorState message={String(units.error())} onRetry={() => units.refetch()} />}>
              <If when={units()} else={<SkeletonList rows={6} rowClass="h-12" />}>
                <List
                  each={shown()}
                  keyExtractor={(u) => `${u.group}/${u.key}`}
                  class="flex-1"
                  empty={<Empty icon="search" title={t("patch.mods.none")} />}
                >
                  {(u) => <ModRow unit={u()} config={c()} game={props.game} onStyle={(s) => change(withStyle(c(), modId(u().group, u().key), s))} />}
                </List>
              </If>
            </If>
          </View>
        )}
      </If>
    </Page>
  );
}
