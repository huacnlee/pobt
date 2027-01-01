// "Put it in the game": a Path of Exile 2 guide written, on the player's press, where the game's own build planner reads
// its builds (core/planner-file.ts makes the file, ext/pobt-native/src/planner_files.rs writes it and touches no file but
// POBT's own). Nothing for a Path of Exile guide: that game has no planner.
import { signal, Text, View } from "nsh";
import { t } from "nsh/i18n";
import { Pob } from "pobt/native";
import { Button } from "../ui";
import { gameName, passiveName } from "./build-choice";
import { type Context, lang, plain } from "./build-parts";
import { type PlannerFile, type PlannerWords, filesOf } from "./core/planner-file";

/** What came of the last press. */
type Put = { folder: string; files: string[] } | { folder: string; error: string };

const wordsOf = (c: Context): PlannerWords => ({
  lang: lang().startsWith("zh") ? "zh-rCN" : "en",
  plain: (w) => plain(c, w),
  item: (name, unique) => gameName(c.build.game, name, unique ? "unique" : "base"),
  passive: passiveName,
});

/** The guide's files for the game, of the variant chosen. */
export const plannerFiles = (c: Context): PlannerFile[] => filesOf(c.build, c.data, c.variant, wordsOf(c));

/** Writes the guide in the game's folder. */
export async function putInGame(c: Context): Promise<Put> {
  try {
    return JSON.parse(await Pob.plannerPut(JSON.stringify(plannerFiles(c)))) as Put;
  } catch (e) {
    return { folder: "", error: String((e as Error).message ?? e) };
  }
}

/** The button, and under it where the file is or why there is none. */
export function PlannerButton(props: { c: Context }) {
  const last = signal<{ of: string; put: Put } | null>(null);
  const of = () => `${props.c.build.id}/${props.c.variant}`;
  const writing = signal(false);
  const press = async () => {
    const key = of();
    const c = props.c;
    writing.set(true);
    last.set({ of: key, put: await putInGame(c) });
    writing.set(false);
  };
  // another guide's or variant's is not said of this one
  const put = () => (last()?.of === of() ? last()!.put : null);
  const said = () => {
    const p = put()!;
    if ("files" in p) return t("leveling.build.planner.done", { file: p.files.join(", "), folder: p.folder });
    return p.error === "noGame" ? t("leveling.build.planner.noGame") : t("leveling.build.planner.failed", { why: p.error });
  };
  return (
    <If when={props.c.build.game === "poe2"}>
      <View class="gap-1.5" testID="planner">
        <View class="flex-row flex-wrap items-center gap-2">
          <Button label={t("leveling.build.planner.put")} icon="download" size="sm" testID="planner-put" busy={writing()} onPress={() => void press()} />
          <If when={put() && "files" in put()!}>
            <Button label={t("leveling.build.planner.open")} icon="folder-open" size="sm" testID="planner-open" onPress={() => Pob.openDir(put()!.folder)} />
          </If>
        </View>
        <Text class="text-xs text-muted-foreground" testID="planner-said">{put() ? said() : t("leveling.build.planner.hint")}</Text>
      </View>
    </If>
  );
}
